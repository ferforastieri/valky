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

func TestPersonalPreferencesPersistPerUser(t *testing.T) {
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
	if ana.Location || !ana.Notifications || ana.Alerts {
		t.Fatalf("unexpected stored flags: %+v", ana.Flags)
	}
	if ana.Effective.Lights != true || ana.Effective.Location || !ana.Effective.Notifications || ana.Effective.Alerts {
		t.Fatalf("effective flags ignored the profile state: %+v", ana.Effective)
	}
	bruno, err := service.Get(context.Background(), "bruno", false)
	if err != nil {
		t.Fatal(err)
	}
	if !bruno.Location || !bruno.Notifications || !bruno.Alerts {
		t.Fatalf("another member inherited the preferences: %+v", bruno.Flags)
	}
}

func TestAdminAlwaysGetsEverythingEffective(t *testing.T) {
	service, db := openService(t)
	createUser(t, db, "admin")
	if _, err := db.DB.Exec(`INSERT INTO feature_preferences(user_id,lights,tv,camera,location,notifications,alerts,updated_at) VALUES('admin',0,0,0,0,0,0,'2026-01-01T00:00:00Z')`); err != nil {
		t.Fatal(err)
	}

	admin, err := service.Get(context.Background(), "admin", true)
	if err != nil {
		t.Fatal(err)
	}
	if !admin.Effective.Lights || !admin.Effective.TV || !admin.Effective.Camera || !admin.Effective.Location || !admin.Effective.Notifications || !admin.Effective.Alerts {
		t.Fatalf("administrator lost access with profile flags off: %+v", admin.Effective)
	}
}

func TestNotificationResetRollsBackOnFailure(t *testing.T) {
	service, db := openService(t)
	createUser(t, db, "ana")
	if _, err := db.DB.Exec(`CREATE TRIGGER reject_reset BEFORE UPDATE OF notify_camera ON users BEGIN SELECT RAISE(ABORT,'reset failed'); END`); err != nil {
		t.Fatal(err)
	}
	if _, err := service.SetPersonal(context.Background(), "ana", Personal{}); err == nil {
		t.Fatal("expected reset to fail")
	}
	got, err := service.Get(context.Background(), "ana", false)
	if err != nil || got.Flags != DefaultFlags() {
		t.Fatalf("partial update after rollback: %+v %v", got, err)
	}
}
