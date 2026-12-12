package features

import (
	"context"
	"path/filepath"
	"testing"

	"github.com/ferforastieri/valky/backend/internal/store"
)

func openService(t *testing.T) (*Service, *store.Store) {
	t.Helper()
	db, err := store.Open(filepath.Join(t.TempDir(), "features.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	return New(db), db
}

func createUser(t *testing.T, db *store.Store, id string) {
	t.Helper()
	if _, err := db.DB.Exec(`INSERT INTO users(id,name,created_at,updated_at) VALUES(?,?,?,?)`, id, id, "2026-01-01T00:00:00Z", "2026-01-01T00:00:00Z"); err != nil {
		t.Fatal(err)
	}
}

func TestFlagsDefaultToEverythingEnabled(t *testing.T) {
	service, db := openService(t)
	createUser(t, db, "member")

	value, err := service.Get(context.Background(), "member", false)
	if err != nil {
		t.Fatal(err)
	}
	if !value.Lights || !value.TV || !value.Camera || !value.Location || !value.Notifications || !value.Alerts {
		t.Fatalf("expected every flag on by default: %+v", value)
	}
	if !value.Personal.Location || !value.Personal.Notifications || !value.Personal.Alerts {
		t.Fatalf("expected personal preferences on by default: %+v", value.Personal)
	}
	if !value.Effective.Lights || !value.Effective.Location {
		t.Fatalf("expected everything effective by default: %+v", value.Effective)
	}
}

func TestMasterFlagsPersistAndAdminKeepsAccess(t *testing.T) {
	service, _ := openService(t)

	saved, err := service.SetFlags(context.Background(), Flags{Lights: false, TV: false, Camera: false, Location: false, Notifications: false, Alerts: false})
	if err != nil {
		t.Fatal(err)
	}
	if saved.Lights || saved.Alerts {
		t.Fatalf("unexpected saved flags: %+v", saved)
	}
	admin, err := service.Get(context.Background(), "", true)
	if err != nil {
		t.Fatal(err)
	}
	if !admin.Effective.Lights || !admin.Effective.TV || !admin.Effective.Camera || !admin.Effective.Location || !admin.Effective.Notifications || !admin.Effective.Alerts {
		t.Fatalf("administrator lost access with master flags off: %+v", admin.Effective)
	}
	if !admin.Personal.Location || !admin.Personal.Notifications || !admin.Personal.Alerts {
		t.Fatalf("administrator personal preferences must stay on: %+v", admin.Personal)
	}
}

func TestPersonalPreferencesPersistPerUserAndCombineWithMaster(t *testing.T) {
	service, db := openService(t)
	createUser(t, db, "ana")
	createUser(t, db, "bruno")

	if _, err := service.SetPersonal(context.Background(), "ana", Personal{Location: false, Notifications: true, Alerts: false}); err != nil {
		t.Fatal(err)
	}
	ana, err := service.Get(context.Background(), "ana", false)
	if err != nil {
		t.Fatal(err)
	}
	if ana.Personal.Location || !ana.Personal.Notifications || ana.Personal.Alerts {
		t.Fatalf("unexpected personal preferences: %+v", ana.Personal)
	}
	if ana.Effective.Location || ana.Effective.Alerts || !ana.Effective.Notifications {
		t.Fatalf("effective flags ignored personal preferences: %+v", ana.Effective)
	}
	bruno, err := service.Get(context.Background(), "bruno", false)
	if err != nil {
		t.Fatal(err)
	}
	if !bruno.Personal.Location || !bruno.Personal.Notifications || !bruno.Personal.Alerts {
		t.Fatalf("another member inherited the preferences: %+v", bruno.Personal)
	}

	if _, err = service.SetFlags(context.Background(), Flags{Lights: true, TV: true, Camera: true, Location: false, Notifications: true, Alerts: true}); err != nil {
		t.Fatal(err)
	}
	ana, err = service.Get(context.Background(), "ana", false)
	if err != nil {
		t.Fatal(err)
	}
	if ana.Effective.Location {
		t.Fatal("master location flag must keep the module off even when personal is on")
	}
	if !ana.Effective.Notifications || ana.Effective.Alerts {
		t.Fatalf("unexpected effective flags after master change: %+v", ana.Effective)
	}
}
