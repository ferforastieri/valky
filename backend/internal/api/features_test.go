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

func TestFeatureSettingsAuthorizationAndPersistence(t *testing.T) {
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

	memberPut := performJSON(t, handler, http.MethodPut, "/api/v1/settings/features", member.Token, features.Flags{Lights: true, TV: true, Camera: true, Location: true, Notifications: true, Alerts: true})
	if memberPut.Code != http.StatusForbidden {
		t.Fatalf("member PUT master flags returned %d: %s", memberPut.Code, memberPut.Body.String())
	}
	personalPut := performJSON(t, handler, http.MethodPut, "/api/v1/settings/features/personal", member.Token, features.Personal{Location: false, Notifications: true, Alerts: true})
	if personalPut.Code != http.StatusOK {
		t.Fatalf("member PUT personal preferences returned %d: %s", personalPut.Code, personalPut.Body.String())
	}

	adminPut := performJSON(t, handler, http.MethodPut, "/api/v1/settings/features", admin.Data.Token, features.Flags{Lights: false, TV: true, Camera: true, Location: true, Notifications: true, Alerts: false})
	if adminPut.Code != http.StatusOK {
		t.Fatalf("admin PUT features returned %d: %s", adminPut.Code, adminPut.Body.String())
	}

	value := read(member.Token)
	if value.Lights || value.Effective.Lights {
		t.Fatalf("member still sees lights with master flag off: %+v", value)
	}
	if value.Personal.Location || value.Effective.Location {
		t.Fatalf("personal location preference was not persisted: %+v", value)
	}
	if value.Effective.Alerts {
		t.Fatalf("master alerts flag should keep alerts off: %+v", value)
	}
	if !value.Effective.TV || !value.Effective.Camera || !value.Effective.Notifications {
		t.Fatalf("unexpected member effective flags: %+v", value)
	}

	adminValue := read(admin.Data.Token)
	if !adminValue.Effective.Lights || !adminValue.Effective.Location || !adminValue.Effective.Alerts {
		t.Fatalf("administrator lost access after flags were disabled: %+v", adminValue.Effective)
	}
	if adminValue.Lights || adminValue.Alerts {
		t.Fatalf("administrator switches must show the saved master values: %+v", adminValue)
	}
}
