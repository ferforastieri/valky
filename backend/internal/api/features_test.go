package api

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"path/filepath"
	"testing"
	"time"

	"github.com/ferforastieri/valky/backend/internal/auth"
	"github.com/ferforastieri/valky/backend/internal/features"
	"github.com/ferforastieri/valky/backend/internal/store"
	"github.com/ferforastieri/valky/backend/internal/tracking"
)

func featureClients(t *testing.T) (*store.Store, http.Handler, auth.PairResponse, auth.PairResponse) {
	t.Helper()
	db, err := store.Open(filepath.Join(t.TempDir(), "features-api.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	manager := auth.NewManager(db, 10*time.Minute)
	server := NewServer(manager, nil, nil, nil, nil, nil, nil, NewHub(), slog.New(slog.NewTextHandler(io.Discard, nil)))
	server.SetFeatures(features.New(db))
	server.SetTracking(tracking.New(db))
	handler := server.Handler()

	adminResponse := performJSON(t, handler, http.MethodPost, "/api/v1/admin/bootstrap", "", auth.LoginRequest{Username: "admin", Password: "a secure home password", DeviceName: "Pixel", Locale: "pt-BR"})
	if adminResponse.Code != http.StatusCreated {
		t.Fatalf("bootstrap returned %d: %s", adminResponse.Code, adminResponse.Body.String())
	}
	var admin struct {
		Data auth.PairResponse `json:"data"`
	}
	if err = json.NewDecoder(adminResponse.Body).Decode(&admin); err != nil {
		t.Fatal(err)
	}
	session, err := manager.CreatePairing(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	member, err := manager.Pair(context.Background(), auth.PairRequest{Username: "member", Password: "member password 123", Code: session.Code, DeviceName: "Member"})
	if err != nil {
		t.Fatal(err)
	}
	if member.Admin {
		t.Fatal("paired member unexpectedly became administrator")
	}

	return db, handler, admin.Data, member
}

func TestFeatureSettingsArePerUserAndAdminKeepsAccess(t *testing.T) {
	db, handler, admin, member := featureClients(t)
	var err error
	read := func(token string) features.Settings {
		t.Helper()
		response := performJSON(t, handler, http.MethodGet, "/api/v1/settings/features", token, nil)
		if response.Code != http.StatusOK {
			t.Fatalf("GET features returned %d: %s", response.Code, response.Body.String())
		}
		var envelope struct {
			Data features.Settings `json:"data"`
		}
		if err = json.NewDecoder(response.Body).Decode(&envelope); err != nil {
			t.Fatal(err)
		}
		return envelope.Data
	}
	if value := read(member.Token); !value.Effective.Lights || !value.Effective.Location || !value.Personal.Location {
		t.Fatalf("unexpected member defaults: %+v", value)
	}

	personalPut := performJSON(t, handler, http.MethodPut, "/api/v1/settings/features/personal", member.Token, features.Personal{Location: false, Notifications: true, Alerts: false})
	if personalPut.Code != http.StatusOK {
		t.Fatalf("member PUT personal preferences returned %d: %s", personalPut.Code, personalPut.Body.String())
	}
	value := read(member.Token)
	if value.Location || !value.Lights || value.Alerts {
		t.Fatalf("personal preferences were not persisted: %+v", value.Flags)
	}

	usersResponse := performJSON(t, handler, http.MethodGet, "/api/v1/admin/users", admin.Token, nil)
	if usersResponse.Code != http.StatusOK {
		t.Fatalf("GET users returned %d: %s", usersResponse.Code, usersResponse.Body.String())
	}
	var usersEnvelope struct {
		Data []auth.ManagedUser `json:"data"`
	}
	if err = json.NewDecoder(usersResponse.Body).Decode(&usersEnvelope); err != nil {
		t.Fatal(err)
	}
	var revision int64
	var memberID string
	var adminID string
	for _, user := range usersEnvelope.Data {
		if user.Name == "Member" {
			memberID = user.ID
			revision = user.NotificationRevision
		}
		if user.Admin {
			adminID = user.ID
		}
	}
	if memberID == "" || adminID == "" {
		t.Fatal("profiles not found")
	}

	adminPut := performJSON(t, handler, http.MethodPut, "/api/v1/admin/users/"+memberID, admin.Token, map[string]any{
		"notificationRevision": revision, "name": "Member", "enabled": true, "admin": false, "viewRules": false, "editRules": false,
		"notifyCamera": true, "notifyLocation": true,
		"lights": false, "tv": true, "camera": false, "location": true, "notifications": false, "alerts": true,
	})
	if adminPut.Code != http.StatusOK {
		t.Fatalf("admin PUT user returned %d: %s", adminPut.Code, adminPut.Body.String())
	}

	value = read(member.Token)
	if value.Lights || value.TV == false || value.Camera || !value.Location || value.Notifications || !value.Alerts {
		t.Fatalf("admin changes were not persisted: %+v", value.Flags)
	}
	if value.Personal.Notifications || value.Personal.Location == false || value.Personal.Alerts == false {
		t.Fatalf("personal view must mirror the three personal flags: %+v", value.Personal)
	}

	usersResponse = performJSON(t, handler, http.MethodGet, "/api/v1/admin/users", admin.Token, nil)
	if err = json.NewDecoder(usersResponse.Body).Decode(&usersEnvelope); err != nil {
		t.Fatal(err)
	}
	for _, user := range usersEnvelope.Data {
		if user.ID != memberID {
			continue
		}
		if user.Lights || !user.TV || user.Camera || !user.Location || user.Notifications || !user.Alerts {
			t.Fatalf("GET /admin/users returned the wrong flags: %+v", user)
		}
		if user.NotifyCamera || user.NotifyLocation {
			t.Fatalf("notifications off must turn both sub-options off: %+v", user)
		}
	}

	// O administrador pode gravar chaves no próprio perfil, mas elas nunca
	// restringem o app dele.
	adminPut = performJSON(t, handler, http.MethodPut, "/api/v1/admin/users/"+adminID, admin.Token, map[string]any{
		"name": "Admin", "enabled": true, "admin": true,
		"lights": false, "tv": false, "camera": false, "location": false, "notifications": false, "alerts": false,
	})
	if adminPut.Code != http.StatusOK {
		t.Fatalf("admin PUT self returned %d: %s", adminPut.Code, adminPut.Body.String())
	}
	adminValue := read(admin.Token)
	if !adminValue.Effective.Lights || !adminValue.Effective.TV || !adminValue.Effective.Camera || !adminValue.Effective.Location || !adminValue.Effective.Notifications || !adminValue.Effective.Alerts {
		t.Fatalf("administrator lost access after a flag was disabled: %+v", adminValue.Effective)
	}

	var stored int
	if err = db.DB.QueryRow(`SELECT notifications FROM feature_preferences WHERE user_id=?`, memberID).Scan(&stored); err != nil || stored != 0 {
		t.Fatalf("notification flag was not stored: value=%d err=%v", stored, err)
	}
}

func TestConcurrentMemberControls(t *testing.T) {
	_, h, admin, member := featureClients(t)
	const base = "/api/v1/"
	panel := func() auth.ManagedUser {
		t.Helper()
		for _, u := range decodeEnvelope[[]auth.ManagedUser](t, performJSON(t, h, "GET", base+"admin/users", admin.Token, nil)) {
			if !u.Admin {
				return u
			}
		}
		t.Fatal("missing member")
		return auth.ManagedUser{}
	}
	save := func(u auth.ManagedUser, want int) {
		t.Helper()
		res := performJSON(t, h, "PUT", base+"admin/users/"+u.ID, admin.Token, u)
		if res.Code != want {
			t.Fatalf("panel got %d, want %d: %s", res.Code, want, res.Body)
		}
	}
	me := func() tracking.User {
		return decodeEnvelope[tracking.User](t, performJSON(t, h, "GET", base+"me", member.Token, nil))
	}
	t.Run("location then alerts", func(t *testing.T) {
		const path = base + "settings/features"
		open := decodeEnvelope[features.Settings](t, performJSON(t, h, "GET", path, member.Token, nil))
		if !open.Location || !open.Alerts {
			t.Fatal("expected both enabled")
		}
		u := panel()
		u.Location = false
		save(u, 200)
		stale := panel()
		open.Personal.Alerts = false
		if old := performJSON(t, h, "PUT", path+"/personal", member.Token, open.Personal); old.Code != 409 {
			t.Fatalf("stale full form got %d", old.Code)
		}
		res := performJSON(t, h, "PUT", path+"/personal", member.Token, map[string]bool{"alerts": false})
		got := decodeEnvelope[features.Settings](t, res)
		if res.Code != 200 || got.Effective.Location || got.Effective.Alerts || !got.Notifications {
			t.Fatalf("unexpected settings: %s", res.Body)
		}
		stale.Camera = false
		save(stale, 409)
		if current := panel(); current.Location || current.Alerts || !current.Camera {
			t.Fatal("stale panel overwrote controls")
		}
	})
	t.Run("camera between read and write", func(t *testing.T) {
		old := me()
		if !old.NotifyCamera || !old.NotifyLocation {
			t.Fatal("expected both options enabled")
		}
		u := panel()
		u.NotifyCamera = false
		save(u, 200)
		stale := panel()
		old.NotifyLocation = false
		if res := performJSON(t, h, "PUT", base+"me", member.Token, old); res.Code != 409 {
			t.Fatalf("expected conflict: %d %s", res.Code, res.Body)
		}
		fresh := me()
		if fresh.NotifyCamera || !fresh.NotifyLocation {
			t.Fatal("conflict changed options")
		}
		fresh.NotifyLocation = false
		if res := performJSON(t, h, "PUT", base+"me", member.Token, fresh); res.Code != 200 {
			t.Fatalf("retry failed: %s", res.Body)
		}
		stale.NotifyCamera = true
		save(stale, 409)
		if got := me(); got.NotifyCamera || got.NotifyLocation {
			t.Fatal("stale alert restored")
		}
	})
}
