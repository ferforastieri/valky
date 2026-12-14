package auth

import (
	"context"
	"github.com/ferforastieri/valky/backend/internal/store"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestViewerLoginIsIsolatedAndUsesAppOperations(t *testing.T) {
	db, err := store.Open(t.TempDir() + "/viewer.db")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	m := NewManager(db, time.Minute)
	ctx := context.Background()
	mobile, err := m.BootstrapAdmin(ctx, LoginRequest{Username: "admin", Password: "password 12345", DeviceName: "Phone"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.DB.Exec(`UPDATE users SET is_admin=0`); err != nil {
		t.Fatal(err)
	}
	if _, err = m.Login(ctx, LoginRequest{Username: "admin", Password: "wrong", DeviceName: "Browser", ReadOnly: true}); err == nil {
		t.Fatal("wrong password accepted")
	}
	viewer, err := m.Login(ctx, LoginRequest{Username: "admin", Password: "password 12345", DeviceName: "Browser", ReadOnly: true})
	if err != nil {
		t.Fatal(err)
	}
	if !viewer.ReadOnly || viewer.Admin {
		t.Fatal("unexpected viewer permissions")
	}
	for _, table := range []string{"users", "devices"} {
		var n int
		if err := db.DB.QueryRow("SELECT COUNT(*) FROM " + table).Scan(&n); err != nil || n != 1 {
			t.Fatalf("viewer created %s: %d %v", table, n, err)
		}
	}
	if _, err = m.Authenticate(ctx, mobile.Token); err != nil {
		t.Fatal("viewer invalidated mobile token")
	}
	h := m.Middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if IsAdmin(r.Context()) {
			t.Error("viewer is admin")
		}
		w.WriteHeader(204)
	}))
	// A sessão do painel atravessa os mesmos endpoints do aplicativo. As rotas
	// administrativas e de regras continuam barrando pela conta, logo depois
	// deste middleware.
	for _, tc := range []struct {
		method, path string
	}{
		{"GET", "/cameras"}, {"GET", "/users"}, {"GET", "/events"},
		{"POST", "/cameras"}, {"PUT", "/cameras/a"}, {"DELETE", "/cameras/a"},
		{"POST", "/cameras/a/discovery"}, {"POST", "/cameras/a/ptz"}, {"PUT", "/cameras/a/ptz/startup"},
		{"POST", "/cameras/a/live/webrtc/whep"}, {"PATCH", "/cameras/a/live/webrtc/whep/session"}, {"DELETE", "/cameras/a/live/webrtc/whep/session"},
		{"POST", "/lights"}, {"POST", "/lights/discovery"}, {"POST", "/lights/import/tuya"}, {"PUT", "/lights/a"}, {"DELETE", "/lights/a"}, {"PUT", "/lights/a/state"},
		{"POST", "/remotes"}, {"PUT", "/remotes/a"}, {"DELETE", "/remotes/a"}, {"POST", "/remotes/a/pair"}, {"POST", "/remotes/a/keys"},
		{"POST", "/events/a/acknowledge"}, {"POST", "/events/acknowledge-all"},
		{"POST", "/places"}, {"PUT", "/places/a"}, {"DELETE", "/places/a"}, {"PUT", "/me"}, {"POST", "/me/location"}, {"POST", "/me/password"},
		{"PUT", "/rules/a"}, {"PUT", "/rules/a/recipients"}, {"POST", "/rules"},
		{"PUT", "/admin/users/a"}, {"DELETE", "/admin/users/a"}, {"POST", "/pairing-sessions"},
		{"PUT", "/settings/retention"}, {"PUT", "/settings/push"}, {"PUT", "/settings/features/personal"}, {"POST", "/system/update"},
		{"PUT", "/favorites/light/a"},
	} {
		r := httptest.NewRequest(tc.method, tc.path, nil)
		r.Header.Set("Authorization", "Bearer "+viewer.Token)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != 204 {
			t.Errorf("%s %s: %d", tc.method, tc.path, w.Code)
		}
	}
	// O cookie continua protegido contra CSRF mesmo com a autorização ampliada.
	cookieRequest := func(header, site, origin string) *httptest.ResponseRecorder {
		r := httptest.NewRequest("PUT", "https://home.test/cameras/a", nil)
		r.AddCookie(&http.Cookie{Name: ViewerCookie, Value: viewer.Token})
		r.Header.Set("X-Valky-Viewer", header)
		r.Header.Set("Sec-Fetch-Site", site)
		if origin != "" {
			r.Header.Set("Origin", origin)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	if w := cookieRequest("", "same-origin", ""); w.Code != 403 {
		t.Fatal("cookie without CSRF header accepted")
	}
	if w := cookieRequest("1", "cross-site", ""); w.Code != 403 {
		t.Fatal("cross-site cookie accepted")
	}
	if w := cookieRequest("1", "same-origin", "https://evil.test"); w.Code != 403 {
		t.Fatal("foreign origin cookie accepted")
	}
	if w := cookieRequest("1", "same-origin", "https://home.test"); w.Code != 204 {
		t.Fatal("same-origin cookie rejected")
	}
	// Admin e regras continuam decididos pela conta, não pelo cookie.
	memberAdmin := m.Middleware(m.RequireAdmin(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) })))
	memberRules := m.Middleware(m.RequireRules(true, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) })))
	for name, handler := range map[string]http.Handler{"admin": memberAdmin, "rules": memberRules} {
		r := httptest.NewRequest("PUT", "/admin/users/a", nil)
		r.AddCookie(&http.Cookie{Name: ViewerCookie, Value: viewer.Token})
		r.Header.Set("X-Valky-Viewer", "1")
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code != 403 {
			t.Fatalf("member viewer passed %s middleware: %d", name, w.Code)
		}
	}
	adminViewer, err := testBrowser(t, m, true)
	if err != nil {
		t.Fatal(err)
	}
	adminHandler := m.Middleware(m.RequireAdmin(m.RequireRules(true, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) }))))
	r := httptest.NewRequest("PUT", "/admin/users/a", nil)
	r.AddCookie(&http.Cookie{Name: ViewerCookie, Value: adminViewer.Token})
	r.Header.Set("X-Valky-Viewer", "1")
	w := httptest.NewRecorder()
	adminHandler.ServeHTTP(w, r)
	if w.Code != 204 {
		t.Fatal("admin viewer was blocked")
	}
	r = httptest.NewRequest("DELETE", "/viewer-session", nil)
	r.Header.Set("Authorization", "Bearer "+viewer.Token)
	w = httptest.NewRecorder()
	m.Middleware(http.HandlerFunc(m.EndViewerSession)).ServeHTTP(w, r)
	if w.Code != 204 {
		t.Fatal(w.Code)
	}
	if _, _, _, err = m.authenticateViewer(ctx, viewer.Token); err == nil {
		t.Fatal("logged out token accepted")
	}
	viewer, err = testBrowser(t, m, false)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.DB.Exec(`UPDATE viewer_sessions SET expires_at=?`, time.Now().Add(-time.Second).Format(time.RFC3339Nano)); err != nil {
		t.Fatal(err)
	}
	if _, _, _, err = m.authenticateViewer(ctx, viewer.Token); err == nil {
		t.Fatal("expired viewer accepted")
	}
}

func TestViewerCookieRenewalCSRFAndLogout(t *testing.T) {
	db, err := store.Open(t.TempDir() + "/cookies.db")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	m := NewManager(db, time.Minute)
	v, err := testBrowser(t, m, false)
	if err != nil {
		t.Fatal(err)
	}
	_, err = db.DB.Exec(`UPDATE viewer_sessions SET expires_at=? WHERE id=?`, time.Now().Add(time.Hour).Format(time.RFC3339Nano), v.DeviceID)
	if err != nil {
		t.Fatal(err)
	}
	h := m.Middleware(http.HandlerFunc(m.ViewerSession))
	request := func(header, site string) *httptest.ResponseRecorder {
		r := httptest.NewRequest("GET", "/viewer-session", nil)
		r.AddCookie(&http.Cookie{Name: ViewerCookie, Value: v.Token})
		r.Header.Set("X-Valky-Viewer", header)
		r.Header.Set("Sec-Fetch-Site", site)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	if w := request("", ""); w.Code != 403 {
		t.Fatal("missing CSRF header accepted")
	}
	if w := request("1", "cross-site"); w.Code != 403 {
		t.Fatal("cross-site accepted")
	}
	w := request("1", "same-origin")
	if w.Code != 200 {
		t.Fatal(w.Code)
	}
	cookies := w.Result().Cookies()
	if len(cookies) != 1 {
		t.Fatal("not renewed")
	}
	c := cookies[0]
	if !c.HttpOnly || !c.Secure || c.SameSite != http.SameSiteStrictMode || c.Path != "/" || c.MaxAge != 30*24*60*60 {
		t.Fatalf("insecure cookie: %+v", c)
	}
	if len(request("1", "same-origin").Result().Cookies()) != 0 {
		t.Fatal("renewed on every poll")
	}
	r := httptest.NewRequest("DELETE", "/viewer-session", nil)
	r.AddCookie(c)
	r.Header.Set("X-Valky-Viewer", "1")
	w = httptest.NewRecorder()
	m.Middleware(http.HandlerFunc(m.EndViewerSession)).ServeHTTP(w, r)
	if w.Code != 204 || w.Result().Cookies()[0].MaxAge != -1 {
		t.Fatal("logout did not clear cookie")
	}
	if w := request("1", "same-origin"); w.Code != 401 {
		t.Fatal("revoked token accepted")
	}
}

func TestViewerRequestSafeBehindTLSProxy(t *testing.T) {
	request := func(origin, forwardedHost, forwardedProto, site string) *http.Request {
		r := httptest.NewRequest(http.MethodPost, "https://192.0.2.23:8443/login", nil)
		// O proxy da casa fala com o backend por um endereço privado; só nesse
		// caso os cabeçalhos encaminhados são considerados.
		r.RemoteAddr = "10.11.12.13:41234"
		r.Host = "192.0.2.23:8443"
		r.Header.Set("X-Valky-Viewer", "1")
		r.Header.Set("Origin", origin)
		r.Header.Set("Sec-Fetch-Site", site)
		r.Header.Set("X-Forwarded-Host", forwardedHost)
		r.Header.Set("X-Forwarded-Proto", forwardedProto)
		return r
	}
	if !ViewerRequestSafe(request("https://valky.example.com", "valky.example.com", "https", "same-origin")) {
		t.Fatal("same-origin browser request through TLS proxy was rejected")
	}
	if ViewerRequestSafe(request("https://evil.example", "valky.example.com", "https", "cross-site")) {
		t.Fatal("cross-site browser request through proxy was accepted")
	}
	if ViewerRequestSafe(request("https://valky.example.com", "valky.example.com", "http", "same-origin")) {
		t.Fatal("insecure forwarded request was accepted")
	}
	if ViewerRequestSafe(request("https://valky.example.com", "other.example", "https", "same-origin")) {
		t.Fatal("mismatched forwarded host was accepted")
	}
}

// Um cliente que fala direto com o backend não escolhe o host comparado com o
// Origin: sem proxy confiável na frente, os cabeçalhos encaminhados são ignorados.
func TestViewerRequestSafeIgnoresForwardedHeadersFromPublicPeer(t *testing.T) {
	r := httptest.NewRequest(http.MethodPost, "https://192.0.2.23:8443/login", nil)
	r.RemoteAddr = "203.0.113.9:51000"
	r.Host = "192.0.2.23:8443"
	r.Header.Set("X-Valky-Viewer", "1")
	r.Header.Set("Sec-Fetch-Site", "same-origin")
	r.Header.Set("Origin", "https://evil.example")
	r.Header.Set("X-Forwarded-Host", "evil.example")
	r.Header.Set("X-Forwarded-Proto", "https")
	if ViewerRequestSafe(r) {
		t.Fatal("forwarded host from a public peer was trusted")
	}
}
