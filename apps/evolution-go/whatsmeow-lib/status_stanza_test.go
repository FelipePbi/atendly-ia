package whatsmeow

import (
	"testing"

	"go.mau.fi/whatsmeow/store"
)

// An unhandled <status> node is never acknowledged, and WhatsApp closes the
// connection every 50 minutes because of it (observed on 2026-12-25).
func TestStatusStanzaHasAHandler(t *testing.T) {
	cli := NewClient(&store.Device{}, nil)
	if cli.nodeHandlers["status"] == nil {
		t.Fatal("<status> nodes must be handled, or they are never acknowledged")
	}
}
