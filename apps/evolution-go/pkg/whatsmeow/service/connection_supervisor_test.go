package whatsmeow_service

import (
	"database/sql"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"

	instance_model "github.com/EvolutionAPI/evolution-go/pkg/instance/model"
	instance_repository "github.com/EvolutionAPI/evolution-go/pkg/instance/repository"
	waBinary "go.mau.fi/whatsmeow/binary"
	"go.mau.fi/whatsmeow/types/events"
	_ "modernc.org/sqlite"
)

type pairedRepository struct {
	instance_repository.InstanceRepository
	instance *instance_model.Instance
	events   []string
}

func (r *pairedRepository) GetInstanceByID(string) (*instance_model.Instance, error) {
	return r.instance, nil
}

func (r *pairedRepository) RecordConnectionEvent(_ string, event string, reason string) error {
	r.events = append(r.events, strings.TrimSpace(event+" "+reason))
	return nil
}

func newPairedService(t *testing.T, jid string, devices ...string) (whatsmeowService, *pairedRepository) {
	t.Helper()
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	db.SetMaxOpenConns(1)
	t.Cleanup(func() { _ = db.Close() })
	if _, err := db.Exec("CREATE TABLE whatsmeow_device (jid TEXT)"); err != nil {
		t.Fatal(err)
	}
	for _, device := range devices {
		if _, err := db.Exec("INSERT INTO whatsmeow_device (jid) VALUES ($1)", device); err != nil {
			t.Fatal(err)
		}
	}
	repo := &pairedRepository{instance: &instance_model.Instance{Id: startTestInstanceId, Jid: jid}}
	svc := newStartTestService(t)
	svc.instanceRepository = repo
	svc.authDB = db
	svc.reconnecting = &sync.Map{}
	svc.bannedUntil = &sync.Map{}
	return svc, repo
}

// Reconnecting was one single attempt: when it failed, the number stayed down.
func TestConnectionWatchKeepsTryingWithGrowingPauses(t *testing.T) {
	start := time.Date(2026, 12, 27, 19, 0, 0, 0, time.UTC)
	watch := &connectionWatch{}
	var attempts []time.Duration
	for offset := time.Duration(0); offset <= 20*time.Minute; offset += superviseInterval {
		if watch.due(false, start.Add(offset)) {
			attempts = append(attempts, offset)
		}
	}
	if len(attempts) < 6 {
		t.Fatalf("expected it to keep trying, got attempts at %v", attempts)
	}
	if attempts[0] < disconnectGrace {
		t.Fatalf("first attempt at %v is inside the grace period", attempts[0])
	}
	for i := 1; i < len(attempts); i++ {
		if pause := attempts[i] - attempts[i-1]; pause > 5*time.Minute+superviseInterval {
			t.Fatalf("pause of %v between attempts is too long", pause)
		}
	}
	if watch.due(true, start.Add(21*time.Minute)); watch.down || watch.attempts != 0 {
		t.Fatal("a healthy connection must reset the watch")
	}
}

func TestOnlyAPairedNumberIsResumed(t *testing.T) {
	const jid = "5511999999999:13@s.whatsapp.net"
	for name, tt := range map[string]struct {
		jid     string
		devices []string
		want    bool
	}{
		"linked device":              {jid, []string{jid}, true},
		"unlinked by the owner":      {jid, nil, false},
		"never paired":               {"", nil, false},
		"another device of the same": {jid, []string{"5511999999999:14@s.whatsapp.net"}, false},
	} {
		t.Run(name, func(t *testing.T) {
			svc, _ := newPairedService(t, tt.jid, tt.devices...)
			got, err := svc.isPaired(startTestInstanceId)
			if err != nil || got != tt.want {
				t.Fatalf("isPaired() = %v, %v; want %v", got, err, tt.want)
			}
		})
	}
}

// A status poll of an unlinked number used to start a pairing in the background.
func TestUnlinkedNumberProducesNoQRCodeByItself(t *testing.T) {
	svc, _ := newPairedService(t, "5511999999999:13@s.whatsapp.net")
	if err := svc.ResumeInstance(startTestInstanceId); !errors.Is(err, ErrNotPaired) {
		t.Fatalf("ResumeInstance() = %v, want ErrNotPaired", err)
	}
	if err := svc.ReconnectClient(startTestInstanceId); !errors.Is(err, ErrNotPaired) {
		t.Fatalf("ReconnectClient() = %v, want ErrNotPaired", err)
	}
	if svc.clientPointer.Get(startTestInstanceId) != nil {
		t.Fatal("a client was started for an unlinked number")
	}
}

func TestSupervisorDoesNotInterruptAPairing(t *testing.T) {
	const jid = "5511999999999:13@s.whatsapp.net"
	svc, _ := newPairedService(t, jid)
	watch := &connectionWatch{}
	now := time.Now()
	for range 40 {
		now = now.Add(superviseInterval)
		if svc.reconnectIsDue(startTestInstanceId, watch, false, now) {
			t.Fatal("an unlinked number must not be reconnected")
		}
	}
	if _, err := svc.authDB.Exec("INSERT INTO whatsmeow_device (jid) VALUES ($1)", jid); err != nil {
		t.Fatal(err)
	}
	now = now.Add(superviseInterval)
	if svc.reconnectIsDue(startTestInstanceId, watch, false, now) {
		t.Fatal("a number that was just linked must get the grace period")
	}
	if !svc.reconnectIsDue(startTestInstanceId, watch, false, now.Add(disconnectGrace)) {
		t.Fatal("a linked number that stays down must be reconnected")
	}
}

func TestReconnectRunsOnceAtATime(t *testing.T) {
	svc, _ := newPairedService(t, "")
	svc.reconnecting.Store(startTestInstanceId, struct{}{})
	if err := svc.ReconnectClient(startTestInstanceId); err != nil {
		t.Fatalf("a second reconnect must step aside, got %v", err)
	}
}

func TestConnectionHistoryKeepsWhyItDropped(t *testing.T) {
	svc, repo := newPairedService(t, "")
	mycli := &MyClient{userID: startTestInstanceId, instanceRepository: repo, bannedUntil: svc.bannedUntil, loggerWrapper: svc.loggerWrapper}
	mycli.recordConnectionEvent(&events.LoggedOut{Reason: events.ConnectFailureLoggedOut})
	mycli.recordConnectionEvent(&events.StreamError{Raw: &waBinary.Node{Tag: "stream:error"}})
	mycli.recordConnectionEvent(&events.Message{})
	mycli.recordConnectionEvent(&events.TemporaryBan{Expire: time.Hour})

	if len(repo.events) != 3 || !strings.HasPrefix(repo.events[0], "LoggedOut 401") || !strings.Contains(repo.events[1], "stream:error") {
		t.Fatalf("unexpected history: %q", repo.events)
	}
	if !svc.isBanned(startTestInstanceId, time.Now()) || svc.isBanned(startTestInstanceId, time.Now().Add(2*time.Hour)) {
		t.Fatal("a temporary ban must pause reconnecting only until it expires")
	}
}
