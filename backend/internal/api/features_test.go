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
)

func TestFeatureSettingsArePerUserAndAdminKeepsAccess(t *testing.T) {
	db, err := store.Open(filepath.Join(t.TempDir(), "features-api.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	manager := auth.NewManager(db, 10*time.Minute)
	server := NewServer(manager, nil, nil, nil, nil, nil, nil, NewHub(), slog.New(slog.NewTextHandler(io.Discard, nil)))
	server.SetFeatures(features.New(db))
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

	usersResponse := performJSON(t, handler, http.MethodGet, "/api/v1/admin/users", admin.Data.Token, nil)
	if usersResponse.Code != http.StatusOK {
		t.Fatalf("GET users returned %d: %s", usersResponse.Code, usersResponse.Body.String())
	}
	var usersEnvelope struct {
		Data []auth.ManagedUser `json:"data"`
	}
	if err = json.NewDecoder(usersResponse.Body).Decode(&usersEnvelope); err != nil {
		t.Fatal(err)
	}
	var memberID string
	var adminID string
	for _, user := range usersEnvelope.Data {
		if user.Name == "Member" {
			memberID = user.ID
		}
		if user.Admin {
			adminID = user.ID
		}
	}
	if memberID == "" || adminID == "" {
		t.Fatal("profiles not found")
	}

	adminPut := performJSON(t, handler, http.MethodPut, "/api/v1/admin/users/"+memberID, admin.Data.Token, map[string]any{
		"name": "Member", "enabled": true, "admin": false, "viewRules": false, "editRules": false,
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

	usersResponse = performJSON(t, handler, http.MethodGet, "/api/v1/admin/users", admin.Data.Token, nil)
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
	adminPut = performJSON(t, handler, http.MethodPut, "/api/v1/admin/users/"+adminID, admin.Data.Token, map[string]any{
		"name": "Admin", "enabled": true, "admin": true,
		"lights": false, "tv": false, "camera": false, "location": false, "notifications": false, "alerts": false,
	})
	if adminPut.Code != http.StatusOK {
		t.Fatalf("admin PUT self returned %d: %s", adminPut.Code, adminPut.Body.String())
	}
	adminValue := read(admin.Data.Token)
	if !adminValue.Effective.Lights || !adminValue.Effective.TV || !adminValue.Effective.Camera || !adminValue.Effective.Location || !adminValue.Effective.Notifications || !adminValue.Effective.Alerts {
		t.Fatalf("administrator lost access after a flag was disabled: %+v", adminValue.Effective)
	}

	var stored int
	if err = db.DB.QueryRow(`SELECT notifications FROM feature_preferences WHERE user_id=?`, memberID).Scan(&stored); err != nil || stored != 0 {
		t.Fatalf("notification flag was not stored: value=%d err=%v", stored, err)
	}
}
