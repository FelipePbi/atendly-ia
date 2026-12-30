package whatsmeow_service

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"go.mau.fi/whatsmeow/types/events"
)

// A paired number stays connected until its owner unlinks it. Reconnecting used
// to be a single attempt: if it failed (a network blip, a WhatsApp restart,
// another connection taking over), the number stayed down until someone
// noticed. The supervisor keeps trying (2026-12-27).

const (
	superviseInterval = 15 * time.Second
	// A client that is still dialing is not a dropped one.
	disconnectGrace = 20 * time.Second
	// About a minute and a half without an answer from WhatsApp.
	deadConnectionPings = 3
)

var reconnectDelays = []time.Duration{30 * time.Second, time.Minute, 2 * time.Minute, 5 * time.Minute}

// ErrNotPaired means the instance has no linked device: only a QR code helps.
var ErrNotPaired = errors.New("no active session found")

// connectionWatch decides when a dropped connection is due for another attempt.
type connectionWatch struct {
	down        bool
	attempts    int
	nextAttempt time.Time
}

func (c *connectionWatch) due(healthy bool, now time.Time) bool {
	if healthy {
		*c = connectionWatch{}
		return false
	}
	if !c.down {
		c.down = true
		c.nextAttempt = now.Add(disconnectGrace)
		return false
	}
	if now.Before(c.nextAttempt) {
		return false
	}
	c.nextAttempt = now.Add(reconnectDelays[min(c.attempts, len(reconnectDelays)-1)])
	c.attempts++
	return true
}

func (w whatsmeowService) superviseConnections(clientName string) {
	watches := map[string]*connectionWatch{}
	ticker := time.NewTicker(superviseInterval)
	defer ticker.Stop()

	for now := range ticker.C {
		instances, err := w.instanceRepository.GetAll(clientName)
		if err != nil {
			w.loggerWrapper.GetLogger(clientName).LogError("[%s] Supervisor could not list instances: %v", clientName, err)
			continue
		}
		seen := make(map[string]bool, len(instances))
		for _, instance := range instances {
			seen[instance.Id] = true
			watch := watches[instance.Id]
			if watch == nil {
				watch = &connectionWatch{}
				watches[instance.Id] = watch
			}
			client := w.clientPointer.Get(instance.Id)
			healthy := client != nil && client.IsConnected() && client.IsLoggedIn()
			if !w.reconnectIsDue(instance.Id, watch, healthy, now) {
				continue
			}
			w.loggerWrapper.GetLogger(instance.Id).LogWarn("[%s] Paired number is down, reconnect attempt %d", instance.Id, watch.attempts)
			go func(instanceId string) {
				if err := w.ReconnectClient(instanceId); err != nil {
					w.loggerWrapper.GetLogger(instanceId).LogError("[%s] Supervised reconnect failed: %v", instanceId, err)
				}
			}(instance.Id)
		}
		for id := range watches {
			if !seen[id] {
				delete(watches, id)
			}
		}
	}
}

// reconnectIsDue ignores a number that is not linked and forgets how long it has
// been down: right after a QR code is scanned the client reconnects by itself,
// and a stale watch would restart it in the middle of the pairing.
func (w whatsmeowService) reconnectIsDue(instanceId string, watch *connectionWatch, healthy bool, now time.Time) bool {
	if !healthy {
		paired, err := w.isPaired(instanceId)
		if err != nil {
			return false
		}
		if !paired {
			*watch = connectionWatch{}
			return false
		}
	}
	return watch.due(healthy, now) && !w.isBanned(instanceId, now)
}

func (w whatsmeowService) isBanned(instanceId string, now time.Time) bool {
	until, ok := w.bannedUntil.Load(instanceId)
	return ok && now.Before(until.(time.Time))
}

// isPaired reports whether the instance still holds a linked device. WhatsApp
// deletes it when the owner unlinks the number, and only a new QR code helps.
func (w whatsmeowService) isPaired(instanceId string) (bool, error) {
	instance, err := w.instanceRepository.GetInstanceByID(instanceId)
	if err != nil {
		return false, fmt.Errorf("failed to get instance: %w", err)
	}
	jid := strings.TrimSpace(instance.Jid)
	if jid == "" {
		return false, nil
	}
	if w.authDB == nil {
		return true, nil
	}
	var devices int
	if err := w.authDB.QueryRow("SELECT COUNT(*) FROM whatsmeow_device WHERE jid = $1", jid).Scan(&devices); err != nil {
		return false, fmt.Errorf("failed to look up device: %w", err)
	}
	return devices > 0, nil
}

// ResumeInstance starts the client of a paired number. A status poll or a send
// must not start a pairing: for an unlinked number that produced QR codes in
// the background every time someone opened the app.
func (w whatsmeowService) ResumeInstance(instanceId string) error {
	paired, err := w.isPaired(instanceId)
	if err != nil {
		return err
	}
	if !paired {
		return ErrNotPaired
	}
	return w.StartInstance(instanceId)
}

// connectionEventOf names the events worth keeping in the connection history.
func connectionEventOf(rawEvt interface{}) (event string, reason string, ok bool) {
	switch evt := rawEvt.(type) {
	case *events.Connected:
		return "Connected", "", true
	case *events.PairSuccess:
		return "Paired", evt.Platform, true
	case *events.Disconnected:
		return "Disconnected", "", true
	case *events.LoggedOut:
		return "LoggedOut", fmt.Sprintf("%s (on connect: %t)", evt.Reason.String(), evt.OnConnect), true
	case *events.StreamReplaced:
		return "StreamReplaced", "", true
	case *events.StreamError:
		if evt.Raw != nil {
			return "StreamError", clip(evt.Raw.XMLString(), 500), true
		}
		return "StreamError", evt.Code, true
	case *events.ConnectFailure:
		return "ConnectFailure", fmt.Sprintf("%s %s", evt.Reason.String(), evt.Message), true
	case *events.TemporaryBan:
		return "TemporaryBan", evt.String(), true
	case *events.ClientOutdated:
		return "ClientOutdated", "", true
	case *events.KeepAliveTimeout:
		if evt.ErrorCount == deadConnectionPings {
			return "KeepAliveTimeout", "", true
		}
	}
	return "", "", false
}

func clip(text string, limit int) string {
	if len(text) <= limit {
		return text
	}
	return text[:limit]
}

func (mycli *MyClient) recordConnectionEvent(rawEvt interface{}) {
	if ban, ok := rawEvt.(*events.TemporaryBan); ok {
		mycli.bannedUntil.Store(mycli.userID, time.Now().Add(ban.Expire))
	}
	event, reason, ok := connectionEventOf(rawEvt)
	if !ok {
		return
	}
	if err := mycli.instanceRepository.RecordConnectionEvent(mycli.userID, event, reason); err != nil {
		mycli.loggerWrapper.GetLogger(mycli.userID).LogWarn("[%s] Failed to record connection event %s: %v", mycli.userID, event, err)
	}
}
