package whatsmeow_service

import (
	"sync"
	"sync/atomic"
	"testing"

	"github.com/EvolutionAPI/evolution-go/pkg/config"
	instance_model "github.com/EvolutionAPI/evolution-go/pkg/instance/model"
	logger_wrapper "github.com/EvolutionAPI/evolution-go/pkg/logger"
	"github.com/EvolutionAPI/evolution-go/pkg/registry"
	"github.com/patrickmn/go-cache"
	"go.mau.fi/whatsmeow"
)

const startTestInstanceId = "22222222-2222-4222-8222-222222222222"

func newStartTestService(t *testing.T) whatsmeowService {
	t.Helper()
	testConfig := &config.Config{LogDirectory: t.TempDir(), LogMaxSize: 1, LogMaxBackups: 1, LogMaxAge: 1}
	loggerWrapper := logger_wrapper.NewLoggerManager(testConfig)
	// Runs before the TempDir removal: an open log file blocks it on Windows.
	t.Cleanup(func() {
		if err := loggerWrapper.GetLogger(startTestInstanceId).Close(); err != nil {
			t.Errorf("logger Close() error = %v", err)
		}
	})
	return whatsmeowService{
		config:          testConfig,
		killChannel:     registry.New[chan bool](),
		clientPointer:   registry.New[*whatsmeow.Client](),
		myClientPointer: registry.New[*MyClient](),
		startingClients: &sync.Map{},
		loggerWrapper:   loggerWrapper,
	}
}

// 2026-12-25: connecting a number started two clients for the same instance.
// The phone paired with one and the status came from the other, so the QR code
// was reported as expired right after a successful scan.
func TestStartClientIgnoresDuplicateStart(t *testing.T) {
	svc := newStartTestService(t)
	release, claimed := svc.claimStart(startTestInstanceId)
	if !claimed {
		t.Fatal("first start must win the claim")
	}
	defer release()

	// Without the claim this would open a device store and dial WhatsApp.
	svc.StartClient(&ClientData{Instance: &instance_model.Instance{Id: startTestInstanceId}})

	if client := svc.clientPointer.Get(startTestInstanceId); client != nil {
		t.Fatal("a duplicate start created a second client for the same instance")
	}
	if _, starting := svc.startingClients.Load(startTestInstanceId); !starting {
		t.Fatal("a duplicate start released the claim held by the first one")
	}
}

func TestClaimStartAllowsOneStartAtATime(t *testing.T) {
	svc := newStartTestService(t)
	var winners atomic.Int32
	var releaseWinner func()
	var wg sync.WaitGroup
	for range 50 {
		wg.Go(func() {
			if release, claimed := svc.claimStart(startTestInstanceId); claimed {
				winners.Add(1)
				releaseWinner = release
			}
		})
	}
	wg.Wait()
	if got := winners.Load(); got != 1 {
		t.Fatalf("claimStart winners = %d, want 1", got)
	}
	if _, claimed := svc.claimStart("another-instance"); !claimed {
		t.Fatal("a start of one instance must not block another")
	}

	releaseWinner()
	release, claimed := svc.claimStart(startTestInstanceId)
	if !claimed {
		t.Fatal("after the release the instance must be able to start again")
	}
	// A late second release from the first start must not free the new claim.
	releaseWinner()
	if _, claimed := svc.claimStart(startTestInstanceId); claimed {
		t.Fatal("a stale release freed a claim it did not own")
	}
	release()
}

// 2026-12-30: two numbers connecting at the same time wrote to the same map and
// Go aborted the whole service, dropping every number for a moment. Several
// instances start, are read and are cleared here at once, and two requests to
// clear the same instance must not close its kill channel twice.
func TestInstancesConnectAndClearAtTheSameTime(t *testing.T) {
	svc := newStartTestService(t)
	svc.userInfoCache = cache.New(cache.NoExpiration, cache.NoExpiration)
	ids := []string{"a", "b", "c", "d", "e", "f", "g", "h"}
	t.Cleanup(func() {
		for _, id := range ids {
			if err := svc.loggerWrapper.GetLogger(id).Close(); err != nil {
				t.Errorf("logger Close() error = %v", err)
			}
		}
	})

	var wg sync.WaitGroup
	for _, id := range ids {
		for range 2 {
			wg.Add(1)
			go func() {
				defer wg.Done()
				for range 50 {
					svc.killChannel.Set(id, make(chan bool))
					svc.clientPointer.Set(id, &whatsmeow.Client{})
					svc.myClientPointer.Set(id, &MyClient{})
					svc.clientPointer.Get(ids[0])
					if err := svc.ClearInstanceCache(id, "token-"+id); err != nil {
						t.Errorf("ClearInstanceCache() error = %v", err)
					}
				}
			}()
		}
	}
	wg.Wait()

	for _, id := range ids {
		if svc.clientPointer.Get(id) != nil || svc.killChannel.Get(id) != nil {
			t.Errorf("instance %s still has a client after being cleared", id)
		}
	}
}
