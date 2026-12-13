package notify

import (
	"context"
	"io"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	appcrypto "github.com/ferforastieri/valky/backend/internal/crypto"
	"github.com/ferforastieri/valky/backend/internal/event"
	"github.com/ferforastieri/valky/backend/internal/store"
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
