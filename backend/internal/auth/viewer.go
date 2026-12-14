package auth

import (
	"context"
	"encoding/json"
	"fmt"
	appcrypto "github.com/ferforastieri/valky/backend/internal/crypto"
	"github.com/google/uuid"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"
)

func (m *Manager) issueBrowserForUser(ctx context.Context, userID string, admin bool) (PairResponse, error) {
	token, err := appcrypto.RandomToken(32)
	if err != nil {
		return PairResponse{}, err
	}
	now := time.Now().UTC()
	_, err = m.store.DB.ExecContext(ctx, `DELETE FROM viewer_sessions WHERE expires_at<?`, now.Format(time.RFC3339Nano))
	if err != nil {
		return PairResponse{}, err
	}
	id := uuid.NewString()
	_, err = m.store.DB.ExecContext(ctx, `INSERT INTO viewer_sessions(id,token_hash,expires_at,created_at,user_id) VALUES(?,?,?,?,?)`, id, appcrypto.Hash(token), now.Add(30*24*time.Hour).Format(time.RFC3339Nano), now.Format(time.RFC3339Nano), userID)
	return PairResponse{DeviceID: id, Token: token, ReadOnly: !admin, Admin: admin}, err
}

// authenticateViewer devolve a sessão, o dono e o papel na mesma consulta.
func (m *Manager) authenticateViewer(ctx context.Context, token string) (string, string, bool, error) {
	var id, userID, expiry string
	var admin int
	err := m.store.DB.QueryRowContext(ctx, `SELECT v.id,v.expires_at,u.id,u.is_admin FROM viewer_sessions v JOIN users u ON u.id=v.user_id WHERE v.token_hash=? AND u.enabled=1`, appcrypto.Hash(token)).Scan(&id, &expiry, &userID, &admin)
	if err != nil {
		return "", "", false, err
	}
	at, err := time.Parse(time.RFC3339Nano, expiry)
	if err != nil || !time.Now().Before(at) {
		return "", "", false, fmt.Errorf("viewer session expired")
	}
	return id, userID, admin == 1, nil
}

const ViewerCookie = "__Host-valky-viewer"

func SetViewerCookie(w http.ResponseWriter, token string) {
	http.SetCookie(w, &http.Cookie{Name: ViewerCookie, Value: token, Path: "/", Secure: true, HttpOnly: true, SameSite: http.SameSiteStrictMode, MaxAge: 30 * 24 * 60 * 60})
	w.Header().Set("Cache-Control", "no-store")
}

func ViewerRequestSafe(r *http.Request) bool {
	if r.Header.Get("X-Valky-Viewer") != "1" || r.Header.Get("Sec-Fetch-Site") == "cross-site" {
		return false
	}
	if origin := r.Header.Get("Origin"); origin != "" {
		parsed, err := url.Parse(origin)
		if err != nil || parsed.Scheme != "https" || parsed.Host != viewerRequestHost(r) {
			return false
		}
	}
	return true
}

// Caddy terminates public TLS before forwarding to the private HTTPS service.
// In that setup r.Host may be the upstream address, while X-Forwarded-Host
// retains the host that the browser actually used.
//
// Os cabeçalhos encaminhados só valem quando a conexão vem de um proxy da
// própria rede (loopback ou faixa privada). Um cliente que fale direto com o
// backend não pode escolher o host que a checagem de Origin vai comparar.
func viewerRequestHost(r *http.Request) string {
	if !requestFromPrivatePeer(r.RemoteAddr) {
		return r.Host
	}
	forwardedHost := strings.TrimSpace(strings.Split(r.Header.Get("X-Forwarded-Host"), ",")[0])
	forwardedProto := strings.TrimSpace(strings.Split(r.Header.Get("X-Forwarded-Proto"), ",")[0])
	if forwardedHost != "" && forwardedProto == "https" {
		return forwardedHost
	}
	return r.Host
}

func requestFromPrivatePeer(remoteAddr string) bool {
	host, _, err := net.SplitHostPort(remoteAddr)
	if err != nil {
		host = remoteAddr
	}
	ip := net.ParseIP(strings.Trim(host, "[]"))
	if ip == nil {
		return false
	}
	return ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast()
}

func (m *Manager) ViewerSession(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	permissions, err := m.Permissions(r.Context())
	if err != nil {
		writeUnauthorized(w)
		return
	}
	json.NewEncoder(w).Encode(map[string]any{"success": true, "data": permissions})
}

func (m *Manager) EndViewerSession(w http.ResponseWriter, r *http.Request) {
	_, err := m.store.DB.ExecContext(r.Context(), `DELETE FROM viewer_sessions WHERE id=?`, DeviceID(r.Context()))
	if err != nil {
		http.Error(w, "Unable to end session", http.StatusInternalServerError)
		return
	}
	http.SetCookie(w, &http.Cookie{Name: ViewerCookie, Value: "", Path: "/", Secure: true, HttpOnly: true, SameSite: http.SameSiteStrictMode, MaxAge: -1})
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusNoContent)
}

// O painel compartilha os endpoints do aplicativo. Não existe uma lista de
// métodos permitidos aqui: cada rota decide pela conta (administrador, regras e
// chaves de recursos), do mesmo jeito que a sessão de um celular pareado.
