package notify

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/ferforastieri/valky/backend/internal/camera"
	appcrypto "github.com/ferforastieri/valky/backend/internal/crypto"
	"github.com/ferforastieri/valky/backend/internal/event"
	"github.com/ferforastieri/valky/backend/internal/store"
	"github.com/google/uuid"
	"golang.org/x/oauth2"
	"golang.org/x/oauth2/google"
)

type Service struct {
	store           *store.Store
	vault           *appcrypto.Vault
	http            *http.Client
	Logger          *slog.Logger
	tokenSource     oauth2.TokenSource
	projectID       string
	fcmEndpoint     string
	credentialsFile string
	tokenMu         sync.Mutex
}
type Registration struct {
	Token  string `json:"token"`
	Secret string `json:"secret"`
}

type Configuration struct {
	Configured bool `json:"configured"`
}

const (
	firebaseServiceAccountKey = "firebase_service_account_enc"
	// Pending deliveries must survive long enough for a retry and for a phone
	// that is briefly offline. The FCM TTL matches this window.
	pushFreshnessWindow = 10 * time.Minute
	// fcmTTL is the Android message lifetime. FCM HTTP v1 expects a protobuf
	// duration string in seconds; "10m" is rejected with 400 INVALID_ARGUMENT.
	fcmTTL = "600s"
)

func NewService(s *store.Store, v *appcrypto.Vault, credentialsFile string) *Service {
	return &Service{store: s, vault: v, http: &http.Client{Timeout: 10 * time.Second}, credentialsFile: credentialsFile, fcmEndpoint: "https://fcm.googleapis.com"}
}

// Configure stores the service account encrypted in the existing private
// database. It is intentionally never written to logs, files, releases, or
// container environment variables.
func (s *Service) Configure(ctx context.Context, data []byte) error {
	if len(data) == 0 || len(data) > 256<<10 {
		return fmt.Errorf("Firebase service account must be between 1 and 256 KiB")
	}
	credentials, err := parseCredentials(data)
	if err != nil {
		return err
	}
	sealed, err := s.vault.EncryptString(string(data))
	if err != nil {
		return err
	}
	now := time.Now().UTC().Format(time.RFC3339Nano)
	if _, err = s.store.DB.ExecContext(ctx, `INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`, firebaseServiceAccountKey, sealed, now); err != nil {
		return err
	}
	s.tokenMu.Lock()
	s.projectID = credentials.ProjectID
	s.tokenSource = credentials.TokenSource
	s.tokenMu.Unlock()
	return nil
}

func (s *Service) Configuration(ctx context.Context) (Configuration, error) {
	var sealed []byte
	err := s.store.DB.QueryRowContext(ctx, `SELECT value FROM settings WHERE key=?`, firebaseServiceAccountKey).Scan(&sealed)
	if err == nil {
		if _, err = s.vault.DecryptString(sealed); err != nil {
			return Configuration{}, fmt.Errorf("read stored Firebase credentials: %w", err)
		}
		return Configuration{Configured: true}, nil
	}
	if err != sql.ErrNoRows {
		return Configuration{}, err
	}
	if s.credentialsFile == "" {
		return Configuration{}, nil
	}
	info, err := os.Stat(s.credentialsFile)
	if os.IsNotExist(err) {
		return Configuration{}, nil
	}
	if err != nil {
		return Configuration{}, err
	}
	return Configuration{Configured: !info.IsDir() && info.Size() > 0}, nil
}

func (s *Service) Register(ctx context.Context, deviceID string, r Registration) error {
	if r.Token == "" || r.Secret == "" {
		return fmt.Errorf("FCM token and secret are required")
	}
	if _, err := s.accessToken(ctx); err != nil {
		return err
	}
	endpoint, err := s.vault.EncryptString(r.Token)
	if err != nil {
		return err
	}
	secret, err := s.vault.EncryptString(r.Secret)
	if err != nil {
		return err
	}
	_, err = s.store.DB.ExecContext(ctx, `UPDATE devices SET push_endpoint_enc=?,push_secret_enc=? WHERE id=?`, endpoint, secret, deviceID)
	return err
}
func (s *Service) Enqueue(ctx context.Context, e event.Event) error {
	// Each family member decides what they want: camera events honour
	// notify_camera and tracking (location/battery) events honour notify_location.
	column := "notify_camera"
	if e.Source == "tracking" {
		column = "notify_location"
	}
	query := `SELECT id FROM devices WHERE enabled=1 AND push_endpoint_enc IS NOT NULL`
	var args []any
	query += ` AND EXISTS(SELECT 1 FROM users u WHERE u.id=devices.user_id AND u.enabled=1 AND COALESCE((SELECT f.notifications FROM feature_preferences f WHERE f.user_id=u.id),1)=1 AND u.` + column + `=1)`
	if e.RuleID != nil && *e.RuleID != "" {
		// Uma regra pode limitar quem recebe; sem lista definida, é a família inteira.
		query += ` AND COALESCE((SELECT CASE WHEN json_extract(actions_json,'$.recipientUserIds') IS NULL THEN 1 ELSE EXISTS(SELECT 1 FROM json_each(json_extract(actions_json,'$.recipientUserIds')) recipient WHERE recipient.value=devices.user_id) END FROM rules WHERE id=?),1)=1`
		args = append(args, *e.RuleID)
	}
	if e.Source == "tracking" && e.SubjectID != "" {
		// The tracking subject is a family user: skip that user's own devices.
		query += ` AND COALESCE(user_id,'')<>?`
		args = append(args, e.SubjectID)
	}
	tx, err := s.store.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	rows, err := tx.QueryContext(ctx, query, args...)
	if err != nil {
		return err
	}
	now := time.Now().UTC().Format(time.RFC3339Nano)
	var devices []string
	for rows.Next() {
		var device string
		if err = rows.Scan(&device); err != nil {
			rows.Close()
			return err
		}
		devices = append(devices, device)
	}
	if err = rows.Err(); err != nil {
		rows.Close()
		return err
	}
	if err = rows.Close(); err != nil {
		return err
	}
	s.logger().Info("push enqueue", "event", e.ID, "type", e.Type, "source", e.Source, "devices", len(devices))
	for _, device := range devices {
		_, err = tx.ExecContext(ctx, `INSERT INTO push_deliveries(id,event_id,device_id,next_attempt_at,created_at)VALUES(?,?,?,?,?)`, uuid.NewString(), e.ID, device, now, now)
		if err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (s *Service) logger() *slog.Logger {
	if s.Logger != nil {
		return s.Logger
	}
	return slog.Default()
}

func (s *Service) Run(ctx context.Context) {
	ticker := time.NewTicker(5 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			s.deliverBatch(ctx)
		}
	}
}
func (s *Service) deliverBatch(ctx context.Context) {
	now := time.Now().UTC()
	stamp := now.Format(time.RFC3339Nano)
	cutoff := now.Add(-pushFreshnessWindow).Format(time.RFC3339Nano)
	rows, err := s.store.DB.QueryContext(ctx, `SELECT p.id,p.attempts,d.push_endpoint_enc,d.push_secret_enc,e.id,COALESCE(e.camera_id,''),e.type,e.confidence,e.occurred_at,e.metadata_json,CASE WHEN e.source='tracking' THEN COALESCE((SELECT value FROM settings WHERE key='location_alerts'),'{}') ELSE COALESCE((SELECT json_extract(actions_json,'$.alerts') FROM rules WHERE id=e.rule_id),'{}') END,COALESCE((SELECT name FROM cameras WHERE id=e.camera_id),'') FROM push_deliveries p JOIN devices d ON d.id=p.device_id JOIN events e ON e.id=p.event_id WHERE d.enabled=1 AND EXISTS(SELECT 1 FROM users nu WHERE nu.id=d.user_id AND nu.enabled=1 AND COALESCE((SELECT f.notifications FROM feature_preferences f WHERE f.user_id=nu.id),1)=1 AND (CASE WHEN e.source='tracking' THEN nu.notify_location ELSE nu.notify_camera END)=1) AND NOT (e.source='tracking' AND e.subject_id<>'' AND (COALESCE(d.user_id,'')=e.subject_id)) AND (e.rule_id IS NULL OR COALESCE((SELECT CASE WHEN json_extract(r.actions_json,'$.recipientUserIds') IS NULL THEN 1 ELSE EXISTS(SELECT 1 FROM json_each(json_extract(r.actions_json,'$.recipientUserIds')) recipient WHERE recipient.value=d.user_id) END FROM rules r WHERE r.id=e.rule_id),1)=1) AND p.delivered_at IS NULL AND p.next_attempt_at<=? AND p.attempts<10 AND julianday(p.created_at)>julianday(?) AND julianday(e.occurred_at)>julianday(?) ORDER BY p.created_at LIMIT 20`, stamp, cutoff, cutoff)
	if err != nil {
		return
	}
	type item struct {
		id                                     string
		attempts                               int
		endpoint, secret                       []byte
		eventID, cameraID, eventType, occurred string
		metadata, alerts, cameraName           string
		confidence                             float64
	}
	var items []item
	for rows.Next() {
		var i item
		if rows.Scan(&i.id, &i.attempts, &i.endpoint, &i.secret, &i.eventID, &i.cameraID, &i.eventType, &i.confidence, &i.occurred, &i.metadata, &i.alerts, &i.cameraName) == nil {
			items = append(items, i)
		}
	}
	_ = rows.Close()
	for _, i := range items {
		var metadata map[string]any
		_ = json.Unmarshal([]byte(i.metadata), &metadata)
		alerts := camera.DefaultAlertPresentation()
		_ = json.Unmarshal([]byte(i.alerts), &alerts)
		s.deliver(ctx, i.id, i.attempts, i.endpoint, i.secret, map[string]any{"alerts": alerts, "cameraName": i.cameraName, "eventId": i.eventID, "cameraId": i.cameraID, "type": i.eventType, "confidence": i.confidence, "occurredAt": i.occurred, "alarm": metadata["alarm"], "target": notificationTarget(i.eventType), "personName": metadata["personName"], "placeName": metadata["placeName"], "battery": metadata["battery"]})
	}
}

func notificationTarget(eventType string) string {
	if eventType == "motion" || eventType == "person" || eventType == "tamper" {
		return "camera"
	}
	return "event"
}
func (s *Service) deliver(ctx context.Context, id string, attempts int, endpointEnc, secretEnc []byte, payload any) {
	deviceToken, err := s.vault.DecryptString(endpointEnc)
	if err != nil {
		s.fail(ctx, id, attempts, err)
		return
	}
	secret, err := s.vault.DecryptString(secretEnc)
	if err != nil {
		s.fail(ctx, id, attempts, err)
		return
	}
	plain, _ := json.Marshal(payload)
	sealed, err := seal([]byte(secret), plain)
	if err != nil {
		s.fail(ctx, id, attempts, err)
		return
	}
	accessToken, err := s.accessToken(ctx)
	if err != nil {
		s.fail(ctx, id, attempts, err)
		return
	}
	body, _ := json.Marshal(map[string]any{"message": map[string]any{
		"token": deviceToken,
		"data":  map[string]string{"ciphertext": base64.RawURLEncoding.EncodeToString(sealed)},
		// FCM HTTP v1 requires a duration string in seconds ("600s"). A value
		// like "10m" is rejected with 400 INVALID_ARGUMENT, so keep this format.
		"android": map[string]any{"priority": "high", "ttl": fcmTTL},
	}})
	endpoint := strings.TrimRight(s.fcmEndpoint, "/") + "/v1/projects/" + s.projectID + "/messages:send"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(body))
	if err != nil {
		s.fail(ctx, id, attempts, err)
		return
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+accessToken)
	// O lote pode ter sido cancelado enquanto aguardava o token FCM.
	var pending bool
	if err := s.store.DB.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM push_deliveries WHERE id=? AND delivered_at IS NULL)`, id).Scan(&pending); err != nil || !pending {
		return
	}
	resp, err := s.http.Do(req)
	if err != nil {
		s.fail(ctx, id, attempts, err)
		return
	}
	defer resp.Body.Close()
	responseBody, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
	if resp.StatusCode/100 != 2 {
		// Persist only structured codes, never tokens or the raw response body.
		var failure struct {
			Error struct {
				Status  string `json:"status"`
				Details []struct {
					ErrorCode string `json:"errorCode"`
				} `json:"details"`
			} `json:"error"`
		}
		_ = json.Unmarshal(responseBody, &failure)
		code := failure.Error.Status
		for _, detail := range failure.Error.Details {
			if detail.ErrorCode != "" {
				code = detail.ErrorCode
				break
			}
		}
		s.fail(ctx, id, attempts, fmt.Errorf("FCM returned %s (%s)", resp.Status, code))
		return
	}
	_, _ = s.store.DB.ExecContext(ctx, `UPDATE push_deliveries SET delivered_at=?,attempts=attempts+1,last_error=NULL WHERE id=?`, time.Now().UTC().Format(time.RFC3339Nano), id)
}

func (s *Service) accessToken(ctx context.Context) (string, error) {
	s.tokenMu.Lock()
	defer s.tokenMu.Unlock()
	if s.tokenSource == nil {
		data, err := s.credentialsData(ctx)
		if err != nil {
			return "", err
		}
		credentials, err := parseCredentials(data)
		if err != nil {
			return "", err
		}
		s.projectID = credentials.ProjectID
		s.tokenSource = credentials.TokenSource
	}
	token, err := s.tokenSource.Token()
	if err != nil {
		return "", fmt.Errorf("authorize Firebase messaging: %w", err)
	}
	return token.AccessToken, nil
}

func (s *Service) credentialsData(ctx context.Context) ([]byte, error) {
	var sealed []byte
	err := s.store.DB.QueryRowContext(ctx, `SELECT value FROM settings WHERE key=?`, firebaseServiceAccountKey).Scan(&sealed)
	if err == nil {
		plain, decryptErr := s.vault.DecryptString(sealed)
		if decryptErr != nil {
			return nil, fmt.Errorf("read stored Firebase credentials: %w", decryptErr)
		}
		return []byte(plain), nil
	}
	if err != sql.ErrNoRows {
		return nil, err
	}
	if s.credentialsFile == "" {
		return nil, fmt.Errorf("FCM is not configured")
	}
	data, err := os.ReadFile(s.credentialsFile)
	if err != nil {
		return nil, fmt.Errorf("read Firebase credentials: %w", err)
	}
	return data, nil
}

func parseCredentials(data []byte) (*google.Credentials, error) {
	credentials, err := google.CredentialsFromJSON(context.Background(), data, "https://www.googleapis.com/auth/firebase.messaging")
	if err != nil {
		return nil, fmt.Errorf("parse Firebase credentials: %w", err)
	}
	if credentials.ProjectID == "" {
		return nil, fmt.Errorf("Firebase credentials do not contain project_id")
	}
	return credentials, nil
}
func (s *Service) fail(ctx context.Context, id string, attempts int, err error) {
	delay := time.Duration(1<<min(attempts, 8)) * time.Minute
	s.logger().Warn("push delivery failed", "delivery", id, "attempts", attempts, "error", err)
	_, _ = s.store.DB.ExecContext(ctx, `UPDATE push_deliveries SET attempts=attempts+1,next_attempt_at=?,last_error=? WHERE id=?`, time.Now().UTC().Add(delay).Format(time.RFC3339Nano), err.Error(), id)
}
func seal(secret, plain []byte) ([]byte, error) {
	key := sha256.Sum256(secret)
	block, err := aes.NewCipher(key[:])
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	nonce := make([]byte, aead.NonceSize())
	if _, err = rand.Read(nonce); err != nil {
		return nil, err
	}
	return aead.Seal(nonce, nonce, plain, nil), nil
}
func min(a, b int) int {
	if a < b {
		return a
	}
	return b
}

var _ = sql.ErrNoRows
