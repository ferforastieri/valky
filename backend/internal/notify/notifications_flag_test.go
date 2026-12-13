package notify

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/ferforastieri/valky/backend/internal/auth"
	appcrypto "github.com/ferforastieri/valky/backend/internal/crypto"
	"github.com/ferforastieri/valky/backend/internal/event"
	"github.com/ferforastieri/valky/backend/internal/features"
	"github.com/ferforastieri/valky/backend/internal/store"
	"github.com/ferforastieri/valky/backend/internal/tracking"
	"golang.org/x/oauth2"
)

// Desligar Notificações naquele perfil corta o push de câmera e de localização,
// inclusive uma entrega que já estava na fila.
func TestNotificationMasterFlagStopsPush(t *testing.T) {
	var sends atomic.Int32
	service := notificationTestService(t, &sends)
	db := service.store
	now := time.Now().UTC().Format(time.RFC3339Nano)
	if _, err := db.DB.Exec(`INSERT INTO users(id,name,created_at,updated_at) VALUES('ana','Ana',?,?)`, now, now); err != nil {
		t.Fatal(err)
	}
	if _, err := db.DB.Exec(`INSERT INTO feature_preferences(user_id,notifications,updated_at) VALUES('ana',1,?)`, now); err != nil {
		t.Fatal(err)
	}
	if _, err := db.DB.Exec(`INSERT INTO devices(id,user_id,name,token_hash,created_at) VALUES('phone','ana','Pixel',x'01',?)`, now); err != nil {
		t.Fatal(err)
	}
	if err := service.Register(context.Background(), "phone", Registration{Token: "fcm-token", Secret: "secret"}); err != nil {
		t.Fatal(err)
	}
	created, err := event.NewService(db).Create(context.Background(), event.Event{Type: "motion", Confidence: .9})
	if err != nil {
		t.Fatal(err)
	}

	if _, err = db.DB.Exec(`UPDATE feature_preferences SET notifications=0 WHERE user_id='ana'`); err != nil {
		t.Fatal(err)
	}
	if err = service.Enqueue(context.Background(), created); err != nil {
		t.Fatal(err)
	}
	var queued int
	if err = db.DB.QueryRow(`SELECT count(*) FROM push_deliveries`).Scan(&queued); err != nil {
		t.Fatal(err)
	}
	if queued != 0 {
		t.Fatalf("notifications off still queued %d deliveries", queued)
	}

	if _, err = db.DB.Exec(`UPDATE feature_preferences SET notifications=1 WHERE user_id='ana'`); err != nil {
		t.Fatal(err)
	}
	if err = service.Enqueue(context.Background(), created); err != nil {
		t.Fatal(err)
	}
	if err = db.DB.QueryRow(`SELECT count(*) FROM push_deliveries`).Scan(&queued); err != nil {
		t.Fatal(err)
	}
	if queued != 1 {
		t.Fatalf("expected one queued delivery, got %d", queued)
	}
	// A entrega já na fila também respeita o desligamento.
	if _, err = db.DB.Exec(`UPDATE feature_preferences SET notifications=0 WHERE user_id='ana'`); err != nil {
		t.Fatal(err)
	}
	service.deliverBatch(context.Background())
	if sends.Load() != 0 {
		t.Fatalf("a queued push was sent after Notifications was disabled")
	}
	var delivered int
	if err = db.DB.QueryRow(`SELECT count(*) FROM push_deliveries WHERE delivered_at IS NOT NULL`).Scan(&delivered); err != nil || delivered != 0 {
		t.Fatalf("queued delivery was marked as delivered: %d %v", delivered, err)
	}
}

func TestTrackingPushAlsoHonoursNotificationMasterFlag(t *testing.T) {
	service := notificationTestService(t, new(atomic.Int32))
	db := service.store
	now := time.Now().UTC().Format(time.RFC3339Nano)
	for _, id := range []string{"subject", "recipient"} {
		if _, err := db.DB.Exec(`INSERT INTO users(id,name,created_at,updated_at) VALUES(?,?,?,?)`, id, id, now, now); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := db.DB.Exec(`INSERT INTO devices(id,user_id,name,token_hash,created_at) VALUES('phone','recipient','Pixel',x'01',?)`, now); err != nil {
		t.Fatal(err)
	}
	arrival, err := event.NewService(db).Create(context.Background(), event.Event{Source: "tracking", SubjectID: "subject", Type: "place_entered", Confidence: 1})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.DB.Exec(`INSERT INTO feature_preferences(user_id,notifications,updated_at) VALUES('recipient',0,?)`, now); err != nil {
		t.Fatal(err)
	}
	if err = service.Enqueue(context.Background(), arrival); err != nil {
		t.Fatal(err)
	}
	var queued int
	if err = db.DB.QueryRow(`SELECT count(*) FROM push_deliveries`).Scan(&queued); err != nil || queued != 0 {
		t.Fatalf("tracking push ignored the master flag: %d %v", queued, err)
	}
}

func notificationTestService(t *testing.T, sends *atomic.Int32) *Service {
	t.Helper()
	db, err := store.Open(t.TempDir() + "/notifications-flag.db")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	vault, err := appcrypto.LoadOrCreate(t.TempDir() + "/master.key")
	if err != nil {
		t.Fatal(err)
	}
	service := NewService(db, vault, "")
	service.projectID = "valky-test"
	service.tokenSource = oauth2.StaticTokenSource(&oauth2.Token{AccessToken: "test-access-token"})
	service.http = &http.Client{Transport: alertTestTransport(func(r *http.Request) (*http.Response, error) {
		sends.Add(1)
		_, _ = io.Copy(io.Discard, r.Body)
		return &http.Response{StatusCode: http.StatusAccepted, Status: http.StatusText(http.StatusAccepted), Header: make(http.Header), Body: io.NopCloser(strings.NewReader("{}"))}, nil
	})}
	return service
}

func TestNotificationResetSurvivesReopen(t *testing.T) {
	for _, editor := range []string{"personal", "admin"} {
		t.Run(editor, func(t *testing.T) {
			ctx := context.Background()
			var sends atomic.Int32
			s := notificationTestService(t, &sends)
			path := t.TempDir() + "/family.db"
			open := func() *store.Store {
				db, err := store.Open(path)
				if err != nil {
					t.Fatal(err)
				}
				t.Cleanup(func() { db.Close() })
				return db
			}
			s.store = open()
			now := time.Now().UTC().Format(time.RFC3339Nano)
			for _, id := range []string{"admin", "ana", "bia"} {
				if _, err := s.store.DB.Exec(`INSERT INTO users(id,name,is_admin,created_at,updated_at) VALUES(?,?,?,?,?)`, id, id, id == "admin", now, now); err != nil {
					t.Fatal(err)
				}
				if id == "admin" {
					continue
				}
				if _, err := s.store.DB.Exec(`INSERT INTO devices(id,user_id,name,token_hash,created_at) VALUES(?,?,?,?,?)`, id, id, id, []byte(id), now); err != nil {
					t.Fatal(err)
				}
				if err := s.Register(ctx, id, Registration{Token: "token-" + id, Secret: "secret"}); err != nil {
					t.Fatal(err)
				}
			}
			profile := func() auth.ManagedUser {
				users, err := auth.NewManager(s.store, time.Hour).Users(ctx)
				if err != nil {
					t.Fatal(err)
				}
				for _, u := range users {
					if u.ID == "ana" {
						return u
					}
				}
				t.Fatal("missing profile")
				return auth.ManagedUser{}
			}
			stale := profile()
			old, err := tracking.New(s.store).CurrentUser(ctx, "ana")
			if err != nil {
				t.Fatal(err)
			}
			e, err := event.NewService(s.store).Create(ctx, event.Event{Type: "motion", Confidence: .9})
			if err != nil {
				t.Fatal(err)
			}
			if err = s.Enqueue(ctx, e); err != nil {
				t.Fatal(err)
			}
			queue := func(want string) {
				var got string
				if err := s.store.DB.QueryRow(`SELECT coalesce(group_concat(device_id), '') FROM (SELECT device_id FROM push_deliveries WHERE delivered_at IS NULL ORDER BY device_id)`).Scan(&got); err != nil || got != want {
					t.Fatalf("queue %q want %q: %v", got, want, err)
				}
			}
			queue("ana,bia")
			save := func(on bool) {
				if editor == "personal" {
					_, err = features.New(s.store).SetPersonal(ctx, "ana", features.Personal{Notifications: on})
				} else {
					u := profile()
					u.Notifications = on
					err = auth.NewManager(s.store, time.Hour).ManageUser(ctx, u.ID, u, false)
				}
				if err != nil {
					t.Fatal(err)
				}
			}
			save(false)
			if err = s.store.Close(); err != nil {
				t.Fatal(err)
			}
			s.store = open()
			queue("bia")
			check := func(on bool) {
				u := profile()
				if u.Notifications != on || u.NotifyCamera || u.NotifyLocation {
					t.Fatalf("unexpected notification state %v/%v/%v", u.Notifications, u.NotifyCamera, u.NotifyLocation)
				}
			}
			check(false)
			tr := tracking.New(s.store)
			fresh, err := tr.CurrentUser(ctx, "ana")
			if err != nil {
				t.Fatal(err)
			}
			fresh.NotifyCamera, fresh.NotifyLocation = true, true
			if _, err = tr.UpdateUser(ctx, "ana", fresh); err != nil {
				t.Fatal(err)
			}
			check(false)
			save(true)
			if _, err = tr.UpdateUser(ctx, "ana", old); !errors.Is(err, store.ErrPreferencesChanged) {
				t.Fatal(err)
			}
			if err = auth.NewManager(s.store, time.Hour).ManageUser(ctx, "ana", stale, false); err == nil {
				t.Fatal("accepted stale administrator form")
			}
			check(true)
			fresh, err = tr.CurrentUser(ctx, "ana")
			if err != nil {
				t.Fatal(err)
			}
			fresh.NotifyCamera, fresh.NotifyLocation = true, true
			if _, err = tr.UpdateUser(ctx, "ana", fresh); err != nil {
				t.Fatal(err)
			}
			if u := profile(); !u.NotifyCamera || !u.NotifyLocation {
				t.Fatal("explicit opt-in failed")
			}
			s.deliverBatch(ctx)
			if sends.Load() != 1 {
				t.Fatalf("expected only bia's delivery, got %d", sends.Load())
			}
			queue("")
		})
	}
}
