package api

import (
	"context"
	"crypto/subtle"
	"database/sql"
	_ "embed"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/ferforastieri/valky/backend/internal/auth"
	"github.com/ferforastieri/valky/backend/internal/camera"
	"github.com/ferforastieri/valky/backend/internal/detector"
	"github.com/ferforastieri/valky/backend/internal/event"
	"github.com/ferforastieri/valky/backend/internal/features"
	"github.com/ferforastieri/valky/backend/internal/light"
	"github.com/ferforastieri/valky/backend/internal/light/tuyaimport"
	"github.com/ferforastieri/valky/backend/internal/media"
	"github.com/ferforastieri/valky/backend/internal/notify"
	"github.com/ferforastieri/valky/backend/internal/preferences"
	"github.com/ferforastieri/valky/backend/internal/remote"
	"github.com/ferforastieri/valky/backend/internal/rules"
	"github.com/ferforastieri/valky/backend/internal/store"
	"github.com/ferforastieri/valky/backend/internal/tracking"
	"github.com/ferforastieri/valky/backend/internal/updater"
	"github.com/ferforastieri/valky/backend/internal/updates"
)

//go:embed openapi.yaml
var openAPI []byte

type DetectionSubmitter interface {
	Submit(context.Context, rules.Detection) ([]event.Event, error)
}
type Server struct {
	viewerDir  string
	setupToken string
	dataDir    string
	auth       *auth.Manager
	cameras    *camera.Repository
	onvif      *camera.ONVIFClient
	cameraScan func(context.Context, string, int, time.Duration) []string
	// Pontos de injeção da descoberta, trocados nos testes para não tocar a rede.
	cameraReachable  func(context.Context, string, int) bool
	cameraIdentity   func(context.Context, string, int, string, string) (string, string)
	cameraSpeaksRTSP func(context.Context, string) bool
	media            *media.Manager
	rules            *rules.Service
	events           *event.Service
	notify           *notify.Service
	hub              *Hub
	logger           *slog.Logger
	operationsMu     sync.RWMutex
	operations       map[string]CameraOperation
	updates          *updates.Service
	preferences      *preferences.Service
	features         *features.Service
	tracking         *tracking.Service
	lights           *light.Service
	lightImport      lightImporter
	updater          *updater.Client
	remotes          *remote.Service
}

type CameraOperation struct {
	ID        string         `json:"id"`
	Status    string         `json:"status"`
	Message   string         `json:"message"`
	Camera    *camera.Camera `json:"camera,omitempty"`
	CreatedAt time.Time      `json:"createdAt"`
	UpdatedAt time.Time      `json:"updatedAt"`
}

type changePasswordInput struct {
	CurrentPassword string `json:"currentPassword"`
	NewPassword     string `json:"newPassword"`
}

func NewServer(a *auth.Manager, c *camera.Repository, o *camera.ONVIFClient, m *media.Manager, r *rules.Service, e *event.Service, n *notify.Service, h *Hub, logger *slog.Logger) *Server {
	internalErrorLogger = logger
	return &Server{auth: a, cameras: c, onvif: o, media: m, rules: r, events: e, notify: n, hub: h, logger: logger, operations: make(map[string]CameraOperation), cameraScan: camera.ScanPort}
}
func (s *Server) SetUpdates(service *updates.Service)         { s.updates = service }
func (s *Server) SetUpdater(client *updater.Client)           { s.updater = client }
func (s *Server) SetPreferences(service *preferences.Service) { s.preferences = service }
func (s *Server) SetFeatures(service *features.Service)       { s.features = service }
func (s *Server) SetTracking(service *tracking.Service)       { s.tracking = service }
func (s *Server) SetLights(service *light.Service) {
	s.lights = service
	if service == nil {
		s.lightImport = nil
		return
	}
	s.lightImport = tuyaimport.NewManager(service)
}
func (s *Server) SetRemotes(service *remote.Service) { s.remotes = service }

// SetSetupToken enables the installation code that the installer prints. With a
// token configured, the first administrator can only be created by whoever has
// physical access to the installer output — an exposed instance stops being a
// race to whoever reaches it first.
func (s *Server) SetSetupToken(token string) { s.setupToken = strings.TrimSpace(token) }

// SetDataDir bounds the files the API is allowed to serve from disk.
func (s *Server) SetDataDir(dir string) { s.dataDir = dir }

// ResumeCameraSetups continues cameras that were persisted before an interrupted
// background probe. Failed cameras remain untouched so their diagnosis is kept.
func (s *Server) ResumeCameraSetups(ctx context.Context) {
	cameras, err := s.cameras.List(ctx)
	if err != nil {
		s.logger.Warn("list camera setups to resume", "error", err)
		return
	}
	for _, cam := range cameras {
		if cam.SetupStatus != "pending" {
			continue
		}
		_, credentials, getErr := s.cameras.Get(ctx, cam.ID)
		if getErr != nil {
			s.failCameraOperation(cam.ID, camera.CreateInput{}, getErr)
			continue
		}
		operation := operationFromCamera(cam)
		s.operationsMu.Lock()
		s.operations[cam.ID] = operation
		s.operationsMu.Unlock()
		input := camera.CreateInput{Name: cam.Name, Host: cam.Host, Port: cam.Port, Username: credentials.Username, Password: credentials.Password, RTSPURI: credentials.RTSPURI}
		go s.completeCameraCreation(cam.ID, input)
	}
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /{$}", s.health)
	mux.HandleFunc("GET /health", s.health)
	mux.HandleFunc("GET /openapi.yaml", s.openapi)
	mux.HandleFunc("GET /api/v1/auth/status", s.authStatus)
	mux.HandleFunc("POST /api/v1/admin/bootstrap", s.bootstrapAdmin)
	mux.HandleFunc("POST /api/v1/login", s.login)
	mux.HandleFunc("POST /api/v1/pair", s.pair)
	mux.Handle("GET /app/", s.viewerHandler())
	mux.HandleFunc("GET /app", func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, "/app/", http.StatusTemporaryRedirect)
	})
	protected := http.NewServeMux()
	protected.Handle("GET /admin/users", s.auth.RequireAdmin(http.HandlerFunc(s.adminUsers)))
	protected.Handle("PUT /admin/users/{id}", s.auth.RequireAdmin(http.HandlerFunc(s.adminUpdateUser)))
	protected.Handle("DELETE /admin/users/{id}", s.auth.RequireAdmin(http.HandlerFunc(s.adminDeleteUser)))
	protected.HandleFunc("GET /viewer-session", s.auth.ViewerSession)
	protected.HandleFunc("DELETE /viewer-session", s.auth.EndViewerSession)
	protected.Handle("POST /pairing-sessions", s.auth.RequireAdmin(http.HandlerFunc(s.pairingSession)))
	protected.HandleFunc("GET /cameras", s.listCameras)
	protected.Handle("POST /cameras", s.auth.RequireAdmin(http.HandlerFunc(s.createCamera)))
	protected.Handle("PUT /cameras/{id}", s.auth.RequireAdmin(http.HandlerFunc(s.updateCamera)))
	protected.Handle("POST /cameras/{id}/discovery", s.auth.RequireAdmin(http.HandlerFunc(s.discoverCamera)))
	protected.Handle("DELETE /cameras/{id}", s.auth.RequireAdmin(http.HandlerFunc(s.deleteCamera)))
	protected.HandleFunc("POST /cameras/{id}/ptz", s.ptz)
	protected.HandleFunc("GET /cameras/{id}/ptz/presets", s.listPTZPresets)
	protected.HandleFunc("POST /cameras/{id}/ptz/presets", s.createPTZPreset)
	protected.HandleFunc("POST /cameras/{id}/ptz/presets/{token}/goto", s.gotoPTZPreset)
	protected.HandleFunc("GET /cameras/{id}/stats", s.cameraStats)
	protected.HandleFunc("PUT /favorites/{type}/{id}", s.setFavorite)
	protected.HandleFunc("DELETE /cameras/{id}/ptz/presets/{token}", s.deletePTZPreset)
	protected.HandleFunc("PUT /cameras/{id}/ptz/startup", s.setStartupPreset)
	protected.HandleFunc("GET /lights", s.listLights)
	protected.Handle("POST /lights", s.auth.RequireAdmin(http.HandlerFunc(s.registerLight)))
	protected.Handle("POST /lights/discovery", s.auth.RequireAdmin(http.HandlerFunc(s.discoverLights)))
	protected.Handle("POST /lights/import/tuya", s.auth.RequireAdmin(http.HandlerFunc(s.startLightImport)))
	protected.Handle("GET /lights/import/tuya/{session}", s.auth.RequireAdmin(http.HandlerFunc(s.lightImportStatus)))
	protected.Handle("POST /lights/import/tuya/{session}/apply", s.auth.RequireAdmin(http.HandlerFunc(s.applyLightImport)))
	protected.Handle("DELETE /lights/import/tuya/{session}", s.auth.RequireAdmin(http.HandlerFunc(s.cancelLightImport)))
	protected.HandleFunc("GET /lights/{id}", s.getLight)
	protected.Handle("GET /lights/{id}/ble", s.auth.RequireAdmin(http.HandlerFunc(s.lightBLE)))
	protected.Handle("PUT /lights/{id}", s.auth.RequireAdmin(http.HandlerFunc(s.updateLight)))
	protected.Handle("DELETE /lights/{id}", s.auth.RequireAdmin(http.HandlerFunc(s.deleteLight)))
	protected.HandleFunc("PUT /lights/{id}/state", s.controlLight)
	protected.HandleFunc("GET /remotes", s.listRemotes)
	protected.Handle("POST /remotes", s.auth.RequireAdmin(http.HandlerFunc(s.createRemote)))
	protected.HandleFunc("GET /remotes/{id}", s.getRemote)
	protected.Handle("PUT /remotes/{id}", s.auth.RequireAdmin(http.HandlerFunc(s.updateRemote)))
	protected.Handle("DELETE /remotes/{id}", s.auth.RequireAdmin(http.HandlerFunc(s.deleteRemote)))
	protected.Handle("POST /remotes/{id}/pair", s.auth.RequireAdmin(http.HandlerFunc(s.pairRemote)))
	protected.HandleFunc("POST /remotes/{id}/keys", s.sendRemoteKey)
	protected.HandleFunc("POST /remotes/{id}/text", s.sendRemoteText)
	protected.HandleFunc("POST /remotes/{id}/wake", s.wakeRemote)
	protected.HandleFunc("POST /remotes/{id}/power", s.powerRemote)
	protected.HandleFunc("GET /cameras/{id}/snapshot", s.snapshot)
	protected.HandleFunc("GET /cameras/{id}/recording", s.recentRecording)
	protected.HandleFunc("POST /cameras/{id}/live/webrtc/whep", s.liveWebRTC)
	protected.HandleFunc("PATCH /cameras/{id}/live/webrtc/whep/{session}", s.liveWebRTC)
	protected.HandleFunc("DELETE /cameras/{id}/live/webrtc/whep/{session}", s.liveWebRTC)
	protected.HandleFunc("GET /detectors", s.detectors)
	protected.Handle("GET /rules", s.auth.RequireRules(false, http.HandlerFunc(s.listRules)))
	protected.Handle("POST /rules", s.auth.RequireRules(true, http.HandlerFunc(s.createRule)))
	protected.Handle("PUT /rules/{id}", s.auth.RequireRules(true, http.HandlerFunc(s.updateRule)))
	protected.Handle("DELETE /rules/{id}", s.auth.RequireRules(true, http.HandlerFunc(s.deleteRule)))
	protected.Handle("PUT /rules/{id}/recipients", s.auth.RequireRules(true, http.HandlerFunc(s.updateRuleRecipients)))
	protected.HandleFunc("GET /users", s.listUsers)
	protected.Handle("PUT /users/{id}", s.auth.RequireAdmin(http.HandlerFunc(s.updateUser)))
	protected.HandleFunc("GET /users/{id}/history", s.userHistory)
	protected.HandleFunc("GET /me", s.currentUser)
	protected.HandleFunc("PUT /me", s.updateCurrentUser)
	protected.HandleFunc("POST /me/password", s.changeCurrentPassword)
	protected.HandleFunc("POST /me/credentials", s.changeCurrentPassword)
	protected.HandleFunc("POST /me/location", s.reportMyLocation)
	protected.HandleFunc("GET /places", s.listPlaces)
	// Areas belong to the shared family map. Any authenticated family phone can
	// manage them, so selecting a point on the mobile map never fails on role.
	protected.HandleFunc("POST /places", s.createPlace)
	protected.HandleFunc("PUT /places/{id}", s.updatePlace)
	protected.HandleFunc("DELETE /places/{id}", s.deletePlace)
	protected.HandleFunc("GET /events", s.listEvents)
	protected.HandleFunc("GET /events/activity", s.eventActivity)
	protected.HandleFunc("GET /events/interval", s.eventInterval)
	protected.HandleFunc("POST /events/acknowledge-all", s.ackAllEvents)
	protected.HandleFunc("GET /events/{id}", s.getEvent)
	protected.HandleFunc("POST /events/{id}/acknowledge", s.ackEvent)
	protected.HandleFunc("GET /events/{id}/clip", s.eventClip)
	protected.HandleFunc("POST /devices/push", s.push)
	protected.HandleFunc("GET /settings/push", s.getPushConfiguration)
	protected.Handle("PUT /settings/push", s.auth.RequireAdmin(http.HandlerFunc(s.setPushConfiguration)))
	protected.HandleFunc("GET /settings/retention", s.getRetention)
	protected.Handle("PUT /settings/retention", s.auth.RequireAdmin(http.HandlerFunc(s.setRetention)))
	protected.HandleFunc("GET /settings/location-alerts", s.getLocationAlerts)
	protected.Handle("PUT /settings/location-alerts", s.auth.RequireAdmin(http.HandlerFunc(s.setLocationAlerts)))
	protected.HandleFunc("GET /settings/features", s.getFeatureSettings)
	protected.HandleFunc("PUT /settings/features/personal", s.setPersonalFeatureSettings)
	protected.HandleFunc("GET /system/update", s.systemUpdate)
	protected.Handle("POST /system/update", s.auth.RequireAdmin(http.HandlerFunc(s.startSystemUpdate)))
	protected.Handle("/realtime", s.hub)
	mux.Handle("/api/v1/", http.StripPrefix("/api/v1", s.auth.Middleware(protected)))
	return requestLog(s.logger, securityHeaders(newRequestLimits().wrap(localizedResponses(outcomeHeaders(mux)))))
}
func (s *Server) health(w http.ResponseWriter, r *http.Request) {
	writeSuccess(w, http.StatusOK, "Valky is healthy", map[string]any{"status": "ok", "service": "valky", "time": time.Now().UTC()})
}
func (s *Server) openapi(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/yaml")
	setOutcomeHeaders(w, http.StatusOK, "OpenAPI contract loaded")
	_, _ = w.Write(openAPI)
}
func (s *Server) authStatus(w http.ResponseWriter, r *http.Request) {
	initialized, err := s.auth.AdminInitialized(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, err)
		return
	}
	writeSuccess(w, http.StatusOK, "Authentication status loaded", map[string]bool{"initialized": initialized})
}
func (s *Server) bootstrapAdmin(w http.ResponseWriter, r *http.Request) {
	initialized, err := s.auth.AdminInitialized(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, err)
		return
	}
	if initialized {
		writeError(w, http.StatusConflict, fmt.Errorf("administrator is already configured"))
		return
	}
	var in auth.LoginRequest
	if !decode(w, r, &in) {
		return
	}
	if !s.setupTokenMatches(r, in.SetupToken) {
		writeError(w, http.StatusForbidden, fmt.Errorf("informe o código de instalação exibido pelo instalador do Valky"))
		return
	}
	out, err := s.auth.BootstrapAdmin(r.Context(), in)
	if err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	writeSuccess(w, http.StatusCreated, "Administrator created successfully", out)
}

// setupTokenMatches accepts the installation code either as a header or in the
// body, and only enforces it when the installer configured one. The comparison
// is constant time so a wrong code cannot be discovered byte by byte.
func (s *Server) setupTokenMatches(r *http.Request, fromBody string) bool {
	if s.setupToken == "" {
		return true
	}
	candidate := fromBody
	if candidate == "" {
		candidate = r.Header.Get("X-Valky-Setup-Token")
	}
	return subtle.ConstantTimeCompare([]byte(candidate), []byte(s.setupToken)) == 1
}

func (s *Server) login(w http.ResponseWriter, r *http.Request) {
	var in auth.LoginRequest
	if !decode(w, r, &in) {
		return
	}
	if (in.ReadOnly || in.BrowserAdmin) && !auth.ViewerRequestSafe(r) {
		writeError(w, 403, fmt.Errorf("invalid browser request"))
		return
	}
	out, err := s.auth.Login(r.Context(), in)
	if err != nil {
		writeError(w, http.StatusUnauthorized, err)
		return
	}
	if in.ReadOnly || in.BrowserAdmin {
		auth.SetViewerCookie(w, out.Token)
		out.Token = ""
	}
	w.Header().Set("Cache-Control", "no-store")
	writeSuccess(w, http.StatusCreated, "Login completed successfully", out)
}
func (s *Server) pair(w http.ResponseWriter, r *http.Request) {
	var in auth.PairRequest
	if !decode(w, r, &in) {
		return
	}
	out, err := s.auth.Pair(r.Context(), in)
	if err != nil {
		writeError(w, 401, err)
		return
	}
	writeSuccess(w, http.StatusCreated, "Device paired successfully", out)
}
func (s *Server) pairingSession(w http.ResponseWriter, r *http.Request) {
	session, err := s.auth.CreatePairing(r.Context())
	if err != nil {
		writeError(w, 500, err)
		return
	}
	writeSuccess(w, http.StatusCreated, "Temporary invitation created successfully", session)
}
func (s *Server) listCameras(w http.ResponseWriter, r *http.Request) {
	out, err := s.cameras.List(r.Context())
	respondWithMessage(w, out, err, "Cameras loaded successfully")
}
func (s *Server) createCamera(w http.ResponseWriter, r *http.Request) {
	var in camera.CreateInput
	if !decode(w, r, &in) {
		return
	}
	cam, err := s.cameras.CreatePending(r.Context(), in)
	if err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	now := time.Now().UTC()
	operation := CameraOperation{
		ID:        cam.ID,
		Status:    "pending",
		Message:   "Camera saved; ONVIF validation will continue in the background",
		Camera:    &cam,
		CreatedAt: now,
		UpdatedAt: now,
	}
	s.operationsMu.Lock()
	s.operations[operation.ID] = operation
	for id, candidate := range s.operations {
		if now.Sub(candidate.UpdatedAt) > 15*time.Minute {
			delete(s.operations, id)
		}
	}
	s.operationsMu.Unlock()
	go s.completeCameraCreation(operation.ID, in)
	writeSuccess(w, http.StatusAccepted, operation.Message, operation)
}

func (s *Server) updateCamera(w http.ResponseWriter, r *http.Request) {
	var in camera.UpdateInput
	if !decode(w, r, &in) {
		return
	}
	id := r.PathValue("id")
	cam, reconnect, err := s.cameras.Update(r.Context(), id, in)
	if err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	if reconnect {
		if mediaErr := s.media.RemoveCamera(r.Context(), id); mediaErr != nil {
			s.logger.Warn("remove previous camera stream", "camera", id, "error", mediaErr)
		}
		now := time.Now().UTC()
		s.operationsMu.Lock()
		s.operations[id] = CameraOperation{ID: id, Status: "pending", Message: "Camera updated; ONVIF validation will continue in the background", Camera: &cam, CreatedAt: now, UpdatedAt: now}
		s.operationsMu.Unlock()
		_, credentials, getErr := s.cameras.Get(r.Context(), id)
		if getErr != nil {
			writeError(w, http.StatusInternalServerError, getErr)
			return
		}
		go s.completeCameraCreation(id, camera.CreateInput{Name: cam.Name, Icon: cam.Icon, Host: cam.Host, Port: cam.Port, Username: credentials.Username, Password: credentials.Password, RTSPURI: credentials.RTSPURI})
	}
	if s.hub != nil {
		s.hub.Broadcast(map[string]any{"type": "camera.updated", "cameraId": id})
	}
	writeSuccess(w, http.StatusOK, "Camera updated successfully", cam)
}

// discoverCamera procura a câmera na faixa do último endereço conhecido, no
// mesmo espírito da descoberta das lâmpadas e das TVs: quando o roteador troca
// o IP depois de uma queda de energia, a câmera volta sozinha em vez de exigir
// que alguém edite o cadastro à mão. Só grava o endereço novo quando a
// identidade (MAC ou série) confere, para nunca apontar o cadastro para outra
// câmera da mesma faixa.
func (s *Server) discoverCamera(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cam, cred, err := s.cameras.Get(r.Context(), id)
	if err != nil {
		respond(w, nil, err)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 90*time.Second)
	defer cancel()
	found, err := s.recoverCameraAddress(ctx, cam, cred)
	if err != nil {
		writeError(w, http.StatusBadGateway, err)
		return
	}
	if !found {
		writeError(w, http.StatusNotFound, fmt.Errorf("camera was not found in the local network"))
		return
	}
	updated, _, getErr := s.cameras.Get(r.Context(), id)
	if getErr != nil {
		respond(w, nil, getErr)
		return
	}
	if s.hub != nil {
		s.hub.Broadcast(map[string]any{"type": "camera.updated", "cameraId": id})
	}
	writeSuccess(w, http.StatusOK, "Camera found again on the local network", updated)
}

// recoverCameraAddress é a ronda em si. A sonda de rede roda em segundo plano
// para que o app consiga seguir o progresso pelo mesmo canal das operações.
// recoverCameraAddress procura a câmera e adota o endereço novo. Aproveita a
// ronda para guardar o MAC e a série quando o cadastro ainda não os tem: sem
// identidade a próxima troca de IP não teria como ser corrigida sozinha, e uma
// câmera cadastrada antes desta versão nunca os ganharia.
func (s *Server) recoverCameraAddress(ctx context.Context, cam camera.Camera, cred camera.Credentials) (bool, error) {
	scan := s.cameraScan
	if scan == nil {
		scan = camera.ScanPort
	}
	result := s.onvif.Discover(ctx, cam, cred, scan)
	s.logger.Info("camera discovery finished", "camera", cam.ID, "host", cam.Host, "found", result.Found,
		"match", result.Match, "candidates", result.Scanned)
	s.captureCameraIdentity(ctx, cam, cred, result)
	if !result.Found {
		return false, nil
	}
	if result.Host == cam.Host {
		return true, nil
	}
	if _, _, err := s.cameras.SetHost(ctx, cam.ID, result.Host, cam.Port); err != nil {
		return false, err
	}
	s.reconfigureCameraStream(context.WithoutCancel(ctx), cam, cred)
	return true, nil
}

// captureCameraIdentity guarda o MAC e a série da câmera quando ela ainda não
// tem. Roda em segundo plano e só grava se esses campos estiverem vazios, para
// não competir com o recover que acabou de gravar o endereço novo.
func (s *Server) captureCameraIdentity(ctx context.Context, cam camera.Camera, cred camera.Credentials, result camera.Discovery) {
	if camera.Identity(cam.MAC, cam.Serial) {
		return
	}
	host := result.Host
	if host == "" {
		host = cam.Host
	}
	idCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 20*time.Second)
	defer cancel()
	serial, mac := s.identify(idCtx, host, defaultPort(cam.Port), cred.Username, cred.Password)
	if !camera.Identity(mac, serial) {
		s.logger.Warn("camera identity unavailable", "camera", cam.ID, "host", host)
		return
	}
	if err := s.cameras.SetIdentity(idCtx, cam.ID, mac, serial); err != nil {
		s.logger.Warn("store camera identity", "camera", cam.ID, "error", err)
		return
	}
	s.logger.Info("camera identity stored", "camera", cam.ID, "host", host, "mac", mac, "serial", serial)
}

// reachable e identify respeitam os pontos de injeção dos testes.
func (s *Server) reachable(ctx context.Context, host string, port int) bool {
	if s.cameraReachable != nil {
		return s.cameraReachable(ctx, host, port)
	}
	return s.onvif.Reachable(ctx, host, port)
}

func (s *Server) identify(ctx context.Context, host string, port int, username, password string) (serial, mac string) {
	if s.cameraIdentity != nil {
		return s.cameraIdentity(ctx, host, port, username, password)
	}
	return s.onvif.Identity(ctx, host, port, username, password)
}

// reconfigureCameraStream refaz o caminho do MediaMTX com a URI RTSP nova. Sem
// isso o banco aponta para o endereço certo e o vídeo continua no antigo.
func (s *Server) reconfigureCameraStream(ctx context.Context, cam camera.Camera, cred camera.Credentials) {
	if s.media == nil {
		return
	}
	updated, newCredentials, err := s.cameras.Get(ctx, cam.ID)
	if err != nil {
		s.logger.Warn("reload camera after discovery", "camera", cam.ID, "error", err)
		return
	}
	if newCredentials.RTSPURI == "" {
		newCredentials = cred
	}
	if err = s.media.RemoveCamera(ctx, updated.ID); err != nil {
		s.logger.Warn("remove previous camera stream", "camera", updated.ID, "error", err)
	}
	if err = s.media.ConfigureCamera(ctx, updated.ID, newCredentials.RTSPURI); err != nil {
		s.logger.Warn("reconfigure camera stream", "camera", updated.ID, "error", err)
	}
}

// RunCameraDiscovery reencontra sozinha as câmeras que sumiram da rede. A ronda
// é espaçada porque cada varredura toca 254 endereços; só entra a câmera que
// deixou de responder e que tem identidade guardada para provar que o endereço
// novo é dela.
func (s *Server) RunCameraDiscovery(ctx context.Context, interval time.Duration) {
	if interval <= 0 {
		interval = 5 * time.Minute
	}
	// A primeira ronda é logo na subida: esperar cinco minutos só adia a
	// correção de uma câmera que já está sem imagem desde o boot.
	s.discoverMissingCameras(ctx)
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			s.discoverMissingCameras(ctx)
		}
	}
}

func (s *Server) discoverMissingCameras(ctx context.Context) {
	cameras, err := s.cameras.List(ctx)
	if err != nil {
		s.logger.Warn("list cameras for discovery", "error", err)
		return
	}
	for _, cam := range cameras {
		if !cam.Enabled {
			continue
		}
		// Câmera sem identidade não tem como ser reconhecida em outro IP, mas
		// não pode ser ignorada para sempre: uma ronda aproveita o endereço que
		// ainda responde para guardar o MAC e a série, e daí em diante ela passa
		// a se corrigir sozinha.
		if !camera.Identity(cam.MAC, cam.Serial) {
			s.captureMissingIdentity(ctx, cam)
			continue
		}
		if s.reachable(ctx, cam.Host, defaultPort(cam.Port)) {
			continue
		}
		cam, cred, err := s.cameras.Get(ctx, cam.ID)
		if err != nil {
			continue
		}
		roundCtx, cancel := context.WithTimeout(ctx, 90*time.Second)
		found, err := s.recoverCameraAddress(roundCtx, cam, cred)
		cancel()
		if err != nil || !found {
			continue
		}
		if s.hub != nil {
			s.hub.Broadcast(map[string]any{"type": "camera.updated", "cameraId": cam.ID})
		}
	}
}

// captureMissingIdentity busca a identidade da câmera que ainda não tem MAC nem
// série. É a ponte para o cadastro antigo: a partir da primeira captura a ronda
// automática passa a valer para ela.
func (s *Server) captureMissingIdentity(ctx context.Context, cam camera.Camera) {
	credCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	_, cred, err := s.cameras.Get(credCtx, cam.ID)
	if err != nil {
		return
	}
	if !s.reachable(credCtx, cam.Host, defaultPort(cam.Port)) {
		return
	}
	s.captureCameraIdentity(ctx, cam, cred, camera.Discovery{Host: cam.Host})
}

func (s *Server) completeCameraCreation(operationID string, in camera.CreateInput) {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	s.updateCameraOperation(ctx, operationID, "pending", "probing", "Connecting to the ONVIF service", "")
	caps, profile, services, err := s.onvif.Probe(ctx, in.Host, defaultPort(in.Port), in.Username, in.Password)
	if err != nil {
		s.failCameraOperation(operationID, in, err)
		return
	}
	// Guarda a identidade na primeira conexão boa: é ela que permite reencontrar
	// a câmera quando o DHCP troca o endereço dela depois de uma queda de luz.
	serial, mac := s.onvif.Identity(ctx, in.Host, defaultPort(in.Port), in.Username, in.Password)
	if serial != "" || mac != "" {
		if err := s.cameras.SetIdentity(ctx, operationID, mac, serial); err != nil {
			s.logger.Warn("persist camera identity", "camera", operationID, "error", err)
		}
	}
	s.updateCameraOperation(ctx, operationID, "pending", "stream", "ONVIF connected; preparing the video stream", "")
	_, credentials, err := s.cameras.Get(ctx, operationID)
	if err != nil {
		s.failCameraOperation(operationID, in, err)
		return
	}
	if err = s.media.ConfigureCamera(ctx, operationID, credentials.RTSPURI); err != nil {
		s.failCameraOperation(operationID, in, err)
		return
	}
	if err = s.cameras.CompleteSetup(ctx, operationID, caps, profile, services); err != nil {
		s.failCameraOperation(operationID, in, err)
		return
	}
	cam, _, err := s.cameras.Get(ctx, operationID)
	if err != nil {
		s.failCameraOperation(operationID, in, err)
		return
	}
	s.applyStartupPreset(ctx, cam, credentials)
	s.finishCameraOperation(operationID, CameraOperation{Status: "completed", Message: "Camera is ready and its ONVIF capabilities were discovered", Camera: &cam})
}

func (s *Server) updateCameraOperation(ctx context.Context, id, status, step, message, setupError string) {
	if err := s.cameras.UpdateSetup(ctx, id, status, step, setupError); err != nil {
		s.logger.Warn("persist camera setup state", "camera", id, "error", err)
	}
	cam, _, _ := s.cameras.Get(ctx, id)
	s.finishCameraOperation(id, CameraOperation{Status: status, Message: message, Camera: &cam})
}

func (s *Server) failCameraOperation(id string, in camera.CreateInput, cause error) {
	message := "Camera setup failed: " + safeCameraError(cause, in)
	s.updateCameraOperation(context.Background(), id, "failed", "failed", message, message)
}

func safeCameraError(err error, in camera.CreateInput) string {
	message := err.Error()
	for _, secret := range []string{in.Password, in.Username, in.RTSPURI} {
		if secret != "" {
			message = strings.ReplaceAll(message, secret, "[redacted]")
		}
	}
	return message
}

func operationFromCamera(cam camera.Camera) CameraOperation {
	status := cam.SetupStatus
	message := "Camera setup is in progress"
	if status == "ready" {
		status, message = "completed", "Camera is ready"
	}
	if status == "failed" {
		message = cam.SetupError
	}
	return CameraOperation{ID: cam.ID, Status: status, Message: message, Camera: &cam, CreatedAt: cam.CreatedAt, UpdatedAt: cam.SetupUpdatedAt}
}

func (s *Server) finishCameraOperation(id string, result CameraOperation) {
	s.operationsMu.Lock()
	defer s.operationsMu.Unlock()
	operation, ok := s.operations[id]
	if !ok {
		return
	}
	operation.Status = result.Status
	operation.Message = result.Message
	operation.Camera = result.Camera
	operation.UpdatedAt = time.Now().UTC()
	s.operations[id] = operation
	if s.hub != nil {
		s.hub.Broadcast(map[string]any{"type": "camera.setup", "cameraId": id, "status": operation.Status, "message": operation.Message})
	}
}
func (s *Server) deleteCamera(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	err := s.cameras.Delete(r.Context(), id)
	if err == nil {
		if mediaErr := s.media.RemoveCamera(r.Context(), id); mediaErr != nil {
			s.logger.Warn("remove camera from media service", "camera", id, "error", mediaErr)
		}
		s.operationsMu.Lock()
		delete(s.operations, id)
		s.operationsMu.Unlock()
		if s.hub != nil {
			s.hub.Broadcast(map[string]any{"type": "camera.deleted", "cameraId": id})
		}
		writeSuccess(w, http.StatusOK, "Camera removed successfully", nil)
		return
	}
	respond(w, nil, err)
}
func (s *Server) ptz(w http.ResponseWriter, r *http.Request) {
	cam, cred, err := s.cameras.Get(r.Context(), r.PathValue("id"))
	if err != nil {
		respond(w, nil, err)
		return
	}
	if !cam.Capabilities.PTZ {
		writeError(w, 409, fmt.Errorf("camera does not advertise PTZ"))
		return
	}
	var command camera.PTZCommand
	if !decode(w, r, &command) {
		return
	}
	if command.Zoom != 0 && !cam.Capabilities.Zoom {
		writeError(w, http.StatusConflict, fmt.Errorf("camera does not advertise PTZ zoom"))
		return
	}
	if err = s.onvif.PTZ(r.Context(), cam, cred, command); err != nil {
		writeError(w, 502, err)
		return
	}
	writeSuccess(w, http.StatusOK, "PTZ command accepted", nil)
}

func (s *Server) listPTZPresets(w http.ResponseWriter, r *http.Request) {
	cam, cred, err := s.cameras.Get(r.Context(), r.PathValue("id"))
	if err != nil {
		respond(w, nil, err)
		return
	}
	if !cam.Capabilities.PTZ {
		writeError(w, http.StatusConflict, fmt.Errorf("camera does not advertise PTZ"))
		return
	}
	presets, err := s.onvif.PTZPresets(r.Context(), cam, cred)
	if err != nil {
		writeError(w, 502, err)
		return
	}
	writeSuccess(w, http.StatusOK, "PTZ presets listed", presets)
}

func (s *Server) createPTZPreset(w http.ResponseWriter, r *http.Request) {
	cam, cred, err := s.cameras.Get(r.Context(), r.PathValue("id"))
	if err != nil {
		respond(w, nil, err)
		return
	}
	if !cam.Capabilities.PTZ {
		writeError(w, http.StatusConflict, fmt.Errorf("camera does not advertise PTZ"))
		return
	}
	var in camera.PresetInput
	if !decode(w, r, &in) {
		return
	}
	name := strings.TrimSpace(in.Name)
	if name == "" {
		name = "Posição"
	}
	if runes := []rune(name); len(runes) > 60 {
		name = string(runes[:60])
	}
	preset, err := s.onvif.SetPTZPreset(r.Context(), cam, cred, name)
	if err != nil {
		writeError(w, 502, err)
		return
	}
	writeSuccess(w, http.StatusCreated, "PTZ preset saved", preset)
}

func (s *Server) gotoPTZPreset(w http.ResponseWriter, r *http.Request) {
	cam, cred, err := s.cameras.Get(r.Context(), r.PathValue("id"))
	if err != nil {
		respond(w, nil, err)
		return
	}
	if !cam.Capabilities.PTZ {
		writeError(w, http.StatusConflict, fmt.Errorf("camera does not advertise PTZ"))
		return
	}
	if err = s.onvif.GotoPTZPreset(r.Context(), cam, cred, r.PathValue("token")); err != nil {
		writeError(w, 502, err)
		return
	}
	writeSuccess(w, http.StatusOK, "PTZ preset applied", nil)
}

func (s *Server) deletePTZPreset(w http.ResponseWriter, r *http.Request) {
	cam, cred, err := s.cameras.Get(r.Context(), r.PathValue("id"))
	if err != nil {
		respond(w, nil, err)
		return
	}
	if !cam.Capabilities.PTZ {
		writeError(w, http.StatusConflict, fmt.Errorf("camera does not advertise PTZ"))
		return
	}
	token := r.PathValue("token")
	if err = s.onvif.RemovePTZPreset(r.Context(), cam, cred, token); err != nil {
		writeError(w, 502, err)
		return
	}
	if cam.StartupPreset == token {
		_ = s.cameras.SetStartupPreset(r.Context(), cam.ID, "")
	}
	writeSuccess(w, http.StatusOK, "PTZ preset removed", map[string]string{"token": token})
}

func (s *Server) setStartupPreset(w http.ResponseWriter, r *http.Request) {
	cam, _, err := s.cameras.Get(r.Context(), r.PathValue("id"))
	if err != nil {
		respond(w, nil, err)
		return
	}
	var in camera.StartupPresetInput
	if !decode(w, r, &in) {
		return
	}
	if err = s.cameras.SetStartupPreset(r.Context(), cam.ID, strings.TrimSpace(in.Token)); err != nil {
		respond(w, nil, err)
		return
	}
	updated, _, err := s.cameras.Get(r.Context(), cam.ID)
	if err != nil {
		respond(w, nil, err)
		return
	}
	writeSuccess(w, http.StatusOK, "Startup position updated", updated)
}

// applyStartupPreset moves a PTZ camera to the position the user pinned for
// restarts. It is best effort: a camera that is not ready yet simply logs.
func (s *Server) applyStartupPreset(ctx context.Context, cam camera.Camera, cred camera.Credentials) {
	if cam.StartupPreset == "" || !cam.Capabilities.PTZ {
		return
	}
	if err := s.onvif.GotoPTZPreset(ctx, cam, cred, cam.StartupPreset); err != nil {
		s.logger.Warn("apply startup preset", "camera", cam.ID, "error", err)
	}
}

// ApplyStartupPresets re-applies every pinned position once, used when the
// backend starts and restores its cameras.
func (s *Server) ApplyStartupPresets(ctx context.Context) {
	cameras, err := s.cameras.List(ctx)
	if err != nil {
		s.logger.Warn("list cameras for startup presets", "error", err)
		return
	}
	for _, cam := range cameras {
		if cam.SetupStatus != "ready" || cam.StartupPreset == "" || !cam.Capabilities.PTZ {
			continue
		}
		_, cred, getErr := s.cameras.Get(ctx, cam.ID)
		if getErr != nil {
			continue
		}
		poll, cancel := context.WithTimeout(ctx, 15*time.Second)
		s.applyStartupPreset(poll, cam, cred)
		cancel()
	}
}

func (s *Server) snapshot(w http.ResponseWriter, r *http.Request) {
	cam, _, err := s.cameras.Get(r.Context(), r.PathValue("id"))
	if err != nil {
		respond(w, nil, err)
		return
	}
	// Prefer the already-open local stream. It avoids a fresh HTTP authentication
	// round trip to the camera on every list refresh and retains the main stream
	// resolution selected during the ONVIF probe.
	streamContext, cancelStream := context.WithTimeout(r.Context(), 10*time.Second)
	frame, streamErr := s.media.PreviewFrame(streamContext, cam.ID)
	cancelStream()
	if streamErr != nil {
		writeError(w, http.StatusBadGateway, fmt.Errorf("camera preview unavailable: %w", streamErr))
		return
	}
	w.Header().Set("Content-Type", "image/jpeg")
	w.Header().Set("Cache-Control", "private, max-age=2")
	setOutcomeHeaders(w, http.StatusOK, "Camera snapshot loaded from live stream")
	_, _ = w.Write(frame)
}

func (s *Server) recentRecording(w http.ResponseWriter, r *http.Request) {
	cam, _, err := s.cameras.Get(r.Context(), r.PathValue("id"))
	if err != nil {
		respond(w, nil, err)
		return
	}
	if cam.SetupStatus != "ready" {
		writeError(w, http.StatusConflict, fmt.Errorf("camera stream is not ready"))
		return
	}

	temporary, err := os.CreateTemp("", "valky-recent-*.mp4")
	if err != nil {
		writeError(w, http.StatusInternalServerError, fmt.Errorf("create temporary recording: %w", err))
		return
	}
	path := temporary.Name()
	if err = temporary.Close(); err != nil {
		_ = os.Remove(path)
		writeError(w, http.StatusInternalServerError, fmt.Errorf("prepare temporary recording: %w", err))
		return
	}
	defer os.Remove(path)

	clipContext, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	if err = s.media.MaterializeRecentClip(clipContext, cam.ID, 30*time.Second, path); err != nil {
		writeError(w, http.StatusBadGateway, fmt.Errorf("recent recording unavailable: %w", err))
		return
	}
	file, err := os.Open(path)
	if err != nil {
		writeError(w, http.StatusInternalServerError, fmt.Errorf("open recent recording: %w", err))
		return
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		writeError(w, http.StatusInternalServerError, fmt.Errorf("inspect recent recording: %w", err))
		return
	}

	w.Header().Set("Content-Type", "video/mp4")
	w.Header().Set("Content-Disposition", `attachment; filename="valky-recording.mp4"`)
	w.Header().Set("Cache-Control", "no-store")
	setOutcomeHeaders(w, http.StatusOK, "Recent camera recording loaded")
	http.ServeContent(w, r, "valky-recording.mp4", info.ModTime(), file)
}

// liveWebRTC proxies only WHEP signalling. Once ICE connects, RTP/DTLS media
// travels directly between MediaMTX and the authenticated phone.
func (s *Server) liveWebRTC(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cam, _, err := s.cameras.Get(r.Context(), id)
	if err != nil {
		respond(w, nil, err)
		return
	}
	if cam.SetupStatus != "ready" {
		writeError(w, http.StatusConflict, fmt.Errorf("camera stream is not ready"))
		return
	}
	session := r.PathValue("session")
	if session != "" && !safeWHEPSession(session) {
		writeError(w, http.StatusBadRequest, fmt.Errorf("invalid WebRTC session"))
		return
	}
	target, err := url.Parse(s.media.WebRTCBase())
	if err != nil || target.Scheme == "" || target.Host == "" {
		writeError(w, http.StatusServiceUnavailable, fmt.Errorf("WebRTC media service is unavailable"))
		return
	}
	profile := r.URL.Query().Get("profile")
	if profile != "" && profile != "browser" {
		writeError(w, http.StatusBadRequest, fmt.Errorf("invalid WebRTC profile"))
		return
	}
	mediaName := "camera-" + id
	if profile == "browser" {
		if r.Method == http.MethodPost {
			if err := s.media.ConfigureBrowserLive(r.Context(), id); err != nil {
				s.logger.Warn("configure browser stream", "camera", id, "error", err)
				writeError(w, http.StatusBadGateway, fmt.Errorf("browser stream is unavailable"))
				return
			}
		}
		mediaName += "-browser"
	}
	mediaPath := "/" + mediaName + "/whep"
	if session != "" {
		mediaPath += "/" + session
	}
	externalPath := "/api/v1/cameras/" + id + "/live/webrtc/whep"
	r.Body = http.MaxBytesReader(w, r.Body, 128<<10)
	proxy := httputil.NewSingleHostReverseProxy(target)
	proxy.Director = func(req *http.Request) {
		req.URL.Scheme = target.Scheme
		req.URL.Host = target.Host
		req.URL.Path = mediaPath
		req.URL.RawPath = ""
		req.URL.RawQuery = ""
		req.Host = target.Host
		req.Header.Del("Authorization")
		req.Header.Del("Cookie")
		req.Header.Del("X-Valky-Viewer")
	}
	proxy.ModifyResponse = func(response *http.Response) error {
		location := response.Header.Get("Location")
		if location == "" {
			return nil
		}
		parsed, parseErr := url.Parse(location)
		if parseErr != nil {
			return parseErr
		}
		last := path.Base(parsed.Path)
		if !safeWHEPSession(last) {
			return fmt.Errorf("MediaMTX returned an invalid WebRTC session location")
		}
		location = externalPath + "/" + last
		if profile == "browser" {
			location += "?profile=browser"
		}
		response.Header.Set("Location", location)
		return nil
	}
	proxy.ErrorHandler = func(writer http.ResponseWriter, _ *http.Request, proxyErr error) {
		s.logger.Warn("proxy WebRTC signalling", "camera", id, "error", proxyErr)
		writeError(writer, http.StatusBadGateway, fmt.Errorf("WebRTC media service is unavailable"))
	}
	proxy.ServeHTTP(w, r)
}

func safeWHEPSession(value string) bool {
	if value == "" || len(value) > 128 {
		return false
	}
	for _, character := range value {
		if !(character >= 'a' && character <= 'z' || character >= 'A' && character <= 'Z' || character >= '0' && character <= '9' || character == '-' || character == '_') {
			return false
		}
	}
	return true
}
func (s *Server) detectors(w http.ResponseWriter, r *http.Request) {
	writeSuccess(w, http.StatusOK, "Detector catalog loaded successfully", detector.Catalog)
}
func (s *Server) listRules(w http.ResponseWriter, r *http.Request) {
	out, err := s.rules.List(r.Context(), r.URL.Query().Get("cameraId"))
	respondWithMessage(w, out, err, "Rules loaded successfully")
}
func (s *Server) createRule(w http.ResponseWriter, r *http.Request) {
	var in rules.Rule
	if !decode(w, r, &in) {
		return
	}
	out, err := s.rules.Create(r.Context(), in)
	if err != nil {
		writeError(w, 400, err)
		return
	}
	writeSuccess(w, http.StatusCreated, "Rule created successfully", out)
}
func (s *Server) updateRule(w http.ResponseWriter, r *http.Request) {
	var in rules.Rule
	if !decode(w, r, &in) {
		return
	}
	out, err := s.rules.Update(r.Context(), r.PathValue("id"), in)
	if err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	writeSuccess(w, http.StatusOK, "Rule updated successfully", out)
}

type recipientsInput struct {
	RecipientUserIDs *[]string `json:"recipientUserIds"`
}

// updateRuleRecipients atende o editor do painel: valida que cada destinatário é
// uma pessoa cadastrada e grava só esse recorte da regra.
func (s *Server) updateRuleRecipients(w http.ResponseWriter, r *http.Request) {
	if s.rules == nil {
		writeError(w, http.StatusServiceUnavailable, fmt.Errorf("rules service is not configured"))
		return
	}
	var in recipientsInput
	if !decode(w, r, &in) {
		return
	}
	ids := []string{}
	if in.RecipientUserIDs != nil {
		people, err := s.auth.Users(r.Context())
		if err != nil {
			respond(w, nil, err)
			return
		}
		valid := make(map[string]bool, len(people))
		for _, person := range people {
			valid[person.ID] = true
		}
		seen := make(map[string]bool, len(*in.RecipientUserIDs))
		for _, id := range *in.RecipientUserIDs {
			id = strings.TrimSpace(id)
			if id == "" || !valid[id] {
				writeError(w, http.StatusBadRequest, fmt.Errorf("invalid recipient"))
				return
			}
			if seen[id] {
				continue
			}
			seen[id] = true
			ids = append(ids, id)
		}
	}
	out, err := s.rules.UpdateRecipients(r.Context(), r.PathValue("id"), ids)
	if err != nil {
		respond(w, nil, err)
		return
	}
	writeSuccess(w, http.StatusOK, "Rule recipients saved successfully", out)
}

func (s *Server) deleteRule(w http.ResponseWriter, r *http.Request) {
	err := s.rules.Delete(r.Context(), r.PathValue("id"))
	if err != nil {
		respond(w, nil, err)
		return
	}
	writeSuccess(w, http.StatusOK, "Rule removed successfully", nil)
}

func (s *Server) trackingUnavailable(w http.ResponseWriter) bool {
	if s.tracking != nil {
		return false
	}
	writeError(w, http.StatusServiceUnavailable, fmt.Errorf("people tracking is not configured"))
	return true
}
func (s *Server) listUsers(w http.ResponseWriter, r *http.Request) {
	if s.trackingUnavailable(w) {
		return
	}
	out, err := s.tracking.ListUsers(r.Context())
	respondWithMessage(w, out, err, "Family users loaded successfully")
}
func (s *Server) currentUser(w http.ResponseWriter, r *http.Request) {
	if s.trackingUnavailable(w) {
		return
	}
	out, err := s.tracking.CurrentUser(r.Context(), auth.DeviceID(r.Context()))
	respondWithMessage(w, out, err, "Current family user loaded successfully")
}
func (s *Server) updateCurrentUser(w http.ResponseWriter, r *http.Request) {
	if s.trackingUnavailable(w) {
		return
	}
	var in tracking.User
	if !decode(w, r, &in) {
		return
	}
	out, err := s.tracking.UpdateCurrentUser(r.Context(), auth.DeviceID(r.Context()), in)
	respondWithMessage(w, out, err, "Family user updated successfully")
}
func (s *Server) changeCurrentPassword(w http.ResponseWriter, r *http.Request) {
	var in auth.CredentialsRequest
	if !decode(w, r, &in) {
		return
	}
	if err := s.auth.SaveCredentials(r.Context(), in); err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	writeSuccess(w, http.StatusOK, "Account credentials updated successfully", map[string]bool{"changed": true})
}
func (s *Server) updateUser(w http.ResponseWriter, r *http.Request) {
	if s.trackingUnavailable(w) {
		return
	}
	var in tracking.User
	if !decode(w, r, &in) {
		return
	}
	out, err := s.tracking.UpdateUser(r.Context(), r.PathValue("id"), in)
	respondWithMessage(w, out, err, "Family user updated successfully")
}
func (s *Server) userHistory(w http.ResponseWriter, r *http.Request) {
	if s.trackingUnavailable(w) {
		return
	}
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	offset := 0
	var err error
	if r.URL.Query().Has("offset") {
		offset, err = strconv.Atoi(r.URL.Query().Get("offset"))
	}
	if err != nil || offset < 0 {
		writeError(w, http.StatusBadRequest, fmt.Errorf("invalid history offset"))
		return
	}
	var until time.Time
	if value := r.URL.Query().Get("until"); value != "" {
		until, err = time.Parse(time.RFC3339Nano, value)
		if err != nil {
			writeError(w, http.StatusBadRequest, fmt.Errorf("invalid history timestamp"))
			return
		}
	}
	out, err := s.tracking.UserHistoryBefore(r.Context(), r.PathValue("id"), limit, offset, until)
	respondWithMessage(w, out, err, "User location history loaded successfully")
}
func (s *Server) reportMyLocation(w http.ResponseWriter, r *http.Request) {
	if s.trackingUnavailable(w) {
		return
	}
	var in tracking.UserLocation
	if !decode(w, r, &in) {
		return
	}
	transitions, err := s.tracking.ReportMyLocation(r.Context(), auth.DeviceID(r.Context()), in)
	if err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	for _, transition := range transitions {
		typeName, action := "place_exited", "left"
		if transition.Entered {
			typeName, action = "place_entered", "entered"
		}
		e, createErr := s.events.Create(r.Context(), event.Event{Source: "tracking", SubjectID: transition.User.ID, Type: typeName, Confidence: 1, OccurredAt: transition.At, Metadata: map[string]any{"personName": transition.User.Name, "placeName": transition.Place.Name, "action": action, "latitude": in.Latitude, "longitude": in.Longitude}})
		if createErr != nil {
			s.logger.Error("create tracking event", "error", createErr)
			continue
		}
		s.hub.Broadcast(map[string]any{"type": "event.created", "event": e})
		if s.notify != nil {
			if enqueueErr := s.notify.Enqueue(r.Context(), e); enqueueErr != nil {
				s.logger.Error("enqueue tracking notification", "event", e.ID, "error", enqueueErr)
			}
		}
	}
	if in.Battery >= 0 && in.Battery <= 20 {
		if user, userErr := s.tracking.CurrentUser(r.Context(), auth.DeviceID(r.Context())); userErr == nil && s.tracking.BatteryNotificationDue(r.Context(), user.ID, 6*time.Hour) {
			e, createErr := s.events.Create(r.Context(), event.Event{Source: "tracking", SubjectID: user.ID, Type: "battery_low", Confidence: 1, OccurredAt: time.Now().UTC(), Metadata: map[string]any{"personName": user.Name, "battery": in.Battery}})
			if createErr != nil {
				s.logger.Error("create low battery event", "error", createErr)
			} else {
				s.hub.Broadcast(map[string]any{"type": "event.created", "event": e})
				if s.notify != nil {
					if enqueueErr := s.notify.Enqueue(r.Context(), e); enqueueErr != nil {
						s.logger.Error("enqueue low battery notification", "event", e.ID, "error", enqueueErr)
					}
				}
			}
		}
	}
	pending, pendingErr := s.tracking.PendingConfirmations(r.Context(), auth.DeviceID(r.Context()))
	if pendingErr != nil {
		s.logger.Error("read geofence confirmations", "error", pendingErr)
	}
	writeSuccess(w, http.StatusOK, "Location recorded successfully", map[string]int{"transitions": len(transitions), "pendingConfirmations": pending})
}
func (s *Server) listPlaces(w http.ResponseWriter, r *http.Request) {
	if s.trackingUnavailable(w) {
		return
	}
	out, err := s.tracking.ListPlaces(r.Context())
	respondWithMessage(w, out, err, "Places loaded successfully")
}
func (s *Server) createPlace(w http.ResponseWriter, r *http.Request) {
	if s.trackingUnavailable(w) {
		return
	}
	var in tracking.Place
	if !decode(w, r, &in) {
		return
	}
	out, err := s.tracking.CreatePlace(r.Context(), in)
	if err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	writeSuccess(w, http.StatusCreated, "Place created successfully", out)
}
func (s *Server) updatePlace(w http.ResponseWriter, r *http.Request) {
	if s.trackingUnavailable(w) {
		return
	}
	var in tracking.Place
	if !decode(w, r, &in) {
		return
	}
	out, err := s.tracking.UpdatePlace(r.Context(), r.PathValue("id"), in)
	if err != nil {
		respond(w, nil, err)
		return
	}
	writeSuccess(w, http.StatusOK, "Place updated successfully", out)
}
func (s *Server) deletePlace(w http.ResponseWriter, r *http.Request) {
	if s.trackingUnavailable(w) {
		return
	}
	respondWithMessage(w, nil, s.tracking.DeletePlace(r.Context(), r.PathValue("id")), "Place removed successfully")
}
func (s *Server) listEvents(w http.ResponseWriter, r *http.Request) {
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	out, err := s.events.List(r.Context(), r.URL.Query().Get("cameraId"), limit)
	respondWithMessage(w, out, err, "Events loaded successfully")
}
func (s *Server) getEvent(w http.ResponseWriter, r *http.Request) {
	out, err := s.events.Get(r.Context(), r.PathValue("id"))
	respondWithMessage(w, out, err, "Event loaded successfully")
}
func (s *Server) ackEvent(w http.ResponseWriter, r *http.Request) {
	err := s.events.Acknowledge(r.Context(), r.PathValue("id"), auth.DeviceID(r.Context()))
	if err != nil {
		respond(w, nil, err)
		return
	}
	s.hub.Broadcast(map[string]any{"type": "event.acknowledged", "eventId": r.PathValue("id")})
	writeSuccess(w, http.StatusOK, "Event acknowledged successfully", nil)
}
func (s *Server) ackAllEvents(w http.ResponseWriter, r *http.Request) {
	count, err := s.events.AcknowledgeAll(r.Context(), auth.DeviceID(r.Context()))
	if err != nil {
		respond(w, nil, err)
		return
	}
	s.hub.Broadcast(map[string]any{"type": "events.acknowledged_all", "count": count})
	writeSuccess(w, http.StatusOK, "Events acknowledged successfully", map[string]int64{"acknowledged": count})
}

func (s *Server) eventClip(w http.ResponseWriter, r *http.Request) {
	e, err := s.events.Get(r.Context(), r.PathValue("id"))
	if err != nil {
		respond(w, nil, err)
		return
	}
	if e.ClipPath == "" {
		writeError(w, 404, fmt.Errorf("clip is not ready"))
		return
	}
	// O caminho vem do banco: só serve arquivos que continuam dentro do
	// diretório de dados, mesmo que a linha tenha sido alterada por fora.
	clip := filepath.Clean(e.ClipPath)
	if s.dataDir != "" {
		rel, relErr := filepath.Rel(filepath.Clean(s.dataDir), clip)
		if relErr != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
			writeError(w, http.StatusNotFound, fmt.Errorf("clip is not ready"))
			return
		}
	}
	if _, err = os.Stat(clip); err != nil {
		writeError(w, http.StatusNotFound, fmt.Errorf("clip is not ready"))
		return
	}
	w.Header().Set("Content-Type", "video/mp4")
	w.Header().Set("Cache-Control", "private, max-age=3600")
	setOutcomeHeaders(w, http.StatusOK, "Event clip loaded")
	http.ServeFile(w, r, clip)
}
func (s *Server) push(w http.ResponseWriter, r *http.Request) {
	var in notify.Registration
	if !decode(w, r, &in) {
		return
	}
	if err := s.notify.Register(r.Context(), auth.DeviceID(r.Context()), in); err != nil {
		writeError(w, http.StatusServiceUnavailable, err)
		return
	}
	writeSuccess(w, http.StatusOK, "Push device registered successfully", nil)
}
func (s *Server) getPushConfiguration(w http.ResponseWriter, r *http.Request) {
	if s.notify == nil {
		writeError(w, http.StatusServiceUnavailable, fmt.Errorf("push service is not configured"))
		return
	}
	status, err := s.notify.Configuration(r.Context())
	respondWithMessage(w, status, err, "Push configuration loaded")
}
func (s *Server) setPushConfiguration(w http.ResponseWriter, r *http.Request) {
	if s.notify == nil {
		writeError(w, http.StatusServiceUnavailable, fmt.Errorf("push service is not configured"))
		return
	}
	var in struct {
		ServiceAccountBase64 string `json:"serviceAccountBase64"`
	}
	if !decode(w, r, &in) {
		return
	}
	data, err := base64.StdEncoding.DecodeString(in.ServiceAccountBase64)
	if err != nil {
		writeError(w, http.StatusBadRequest, fmt.Errorf("serviceAccountBase64 must be valid base64"))
		return
	}
	if err = s.notify.Configure(r.Context(), data); err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	writeSuccess(w, http.StatusOK, "Firebase service account saved", notify.Configuration{Configured: true})
}
func (s *Server) getRetention(w http.ResponseWriter, r *http.Request) {
	if s.preferences == nil {
		writeError(w, http.StatusServiceUnavailable, fmt.Errorf("settings service is not configured"))
		return
	}
	value, err := s.preferences.Retention(r.Context())
	respondWithMessage(w, value, err, "Media retention settings loaded successfully")
}
func (s *Server) setRetention(w http.ResponseWriter, r *http.Request) {
	if s.preferences == nil {
		writeError(w, http.StatusServiceUnavailable, fmt.Errorf("settings service is not configured"))
		return
	}
	var value preferences.Retention
	if !decode(w, r, &value) {
		return
	}
	result, err := s.preferences.SetRetention(r.Context(), value)
	if err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	writeSuccess(w, http.StatusOK, "Media retention settings saved successfully", result)
}
func (s *Server) getLocationAlerts(w http.ResponseWriter, r *http.Request) {
	if s.preferences == nil {
		writeError(w, http.StatusServiceUnavailable, fmt.Errorf("settings service is not configured"))
		return
	}
	value, err := s.preferences.LocationAlerts(r.Context())
	respondWithMessage(w, value, err, "Location alert settings loaded successfully")
}
func (s *Server) setLocationAlerts(w http.ResponseWriter, r *http.Request) {
	if s.preferences == nil {
		writeError(w, http.StatusServiceUnavailable, fmt.Errorf("settings service is not configured"))
		return
	}
	var value camera.AlertPresentation
	if !decode(w, r, &value) {
		return
	}
	result, err := s.preferences.SetLocationAlerts(r.Context(), value)
	if err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	writeSuccess(w, http.StatusOK, "Location alert settings saved successfully", result)
}

func (s *Server) systemUpdate(w http.ResponseWriter, r *http.Request) {
	if s.updates == nil {
		writeError(w, http.StatusServiceUnavailable, fmt.Errorf("release checking is not configured"))
		return
	}
	info, err := s.updates.Check(r.Context(), r.URL.Query().Get("clientVersion"))
	respondWithMessage(w, info, err, info.Message)
}

func decode(w http.ResponseWriter, r *http.Request, out any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(out); err != nil {
		writeError(w, 400, fmt.Errorf("invalid request: %w", err))
		return false
	}
	return true
}
func respond(w http.ResponseWriter, value any, err error) {
	respondWithMessage(w, value, err, "Request completed successfully")
}
func respondWithMessage(w http.ResponseWriter, value any, err error, message string) {
	if err == nil {
		writeSuccess(w, http.StatusOK, message, value)
		return
	}
	if errors.Is(err, store.ErrPreferencesChanged) {
		writeError(w, http.StatusConflict, err)
		return
	}
	if errors.Is(err, sql.ErrNoRows) {
		writeError(w, 404, fmt.Errorf("resource not found"))
		return
	}
	writeError(w, 500, err)
}
func writeSuccess(w http.ResponseWriter, status int, message string, value any) {
	w.Header().Set("Content-Type", "application/json")
	setOutcomeHeaders(w, status, message)
	w.WriteHeader(status)
	if value == nil {
		value = map[string]any{}
	}
	_ = json.NewEncoder(w).Encode(map[string]any{"success": true, "message": message, "data": value})
}

// internalErrorLogger keeps the detail of a failure in the server log while the
// client receives only a generic message: file paths, SQL text and decryption
// errors must not travel back in a response.
var internalErrorLogger *slog.Logger

func writeError(w http.ResponseWriter, status int, err error) {
	message := err.Error()
	if status >= http.StatusInternalServerError {
		if internalErrorLogger != nil {
			internalErrorLogger.Error("request failed", "status", status, "error", err)
		}
		message = "internal error"
	}
	w.Header().Set("Content-Type", "application/json")
	setOutcomeHeaders(w, status, message)
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]any{"success": false, "message": message, "error": message})
}

const messageHeader = "X-Valky-Message"
const successHeader = "X-Valky-Success"

func setOutcomeHeaders(w http.ResponseWriter, status int, message string) {
	w.Header().Set(messageHeader, message)
	w.Header().Set(successHeader, strconv.FormatBool(status < http.StatusBadRequest))
}

func defaultSuccessMessage(status int) string {
	if status == http.StatusCreated {
		return "Resource created successfully"
	}
	return "Request completed successfully"
}

type outcomeWriter struct {
	http.ResponseWriter
}

func (w *outcomeWriter) Unwrap() http.ResponseWriter { return w.ResponseWriter }
func (w *outcomeWriter) WriteHeader(status int) {
	if w.Header().Get(messageHeader) == "" {
		message := http.StatusText(status)
		if message == "" {
			message = "Request completed"
		}
		setOutcomeHeaders(w, status, message)
	}
	w.ResponseWriter.WriteHeader(status)
}
func (w *outcomeWriter) Write(body []byte) (int, error) {
	if w.Header().Get(messageHeader) == "" {
		w.WriteHeader(http.StatusOK)
	}
	return w.ResponseWriter.Write(body)
}

func outcomeHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		next.ServeHTTP(&outcomeWriter{ResponseWriter: w}, r)
	})
}
func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "no-referrer")
		// O backend fala HTTPS direto (e o proxy opcional herda o cabeçalho);
		// sem HSTS o primeiro acesso continuaria aceitando rebaixamento.
		w.Header().Set("Strict-Transport-Security", "max-age=31536000")
		next.ServeHTTP(w, r)
	})
}
func requestLog(logger *slog.Logger, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Arquivos do painel e imagens são muitos e baratos: só a API e a saúde
		// entram no log, para o registro continuar útil sem ruído.
		if !strings.HasPrefix(r.URL.Path, "/api/v1/") && r.URL.Path != "/health" {
			next.ServeHTTP(w, r)
			return
		}
		start := time.Now()
		next.ServeHTTP(w, r)
		logger.Info("request", "method", r.Method, "path", r.URL.Path, "duration", time.Since(start))
	})
}
func defaultPort(v int) int {
	if v == 0 {
		return 2020
	}
	return v
}
