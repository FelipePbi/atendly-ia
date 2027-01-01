package send_service

import (
	"testing"

	waBinary "go.mau.fi/whatsmeow/binary"
)

// 01/01/2027: a mensagem de botões saiu sem a marca, constou como entregue e
// não apareceu no celular.
func TestButtonSendExtraMarksNativeFlow(t *testing.T) {
	extra := buttonSendExtra("message-1", false)
	if extra.ID != "message-1" {
		t.Fatalf("message id = %q", extra.ID)
	}
	if extra.AdditionalNodes == nil || len(*extra.AdditionalNodes) != 1 {
		t.Fatalf("expected one additional node, got %v", extra.AdditionalNodes)
	}
	// Passa pelo codificador de verdade: atributo de tipo não aceito só
	// falharia no envio.
	data, err := waBinary.Marshal((*extra.AdditionalNodes)[0])
	if err != nil {
		t.Fatal(err)
	}
	biz, err := waBinary.Unmarshal(data[1:])
	if err != nil {
		t.Fatal(err)
	}
	interactive := biz.GetChildByTag("interactive")
	flow := biz.GetChildByTag("interactive", "native_flow")
	if biz.Tag != "biz" || interactive.Attrs["type"] != "native_flow" ||
		interactive.Attrs["v"] != "1" || flow.Attrs["name"] != "mixed" ||
		flow.Attrs["v"] != "9" {
		t.Fatalf("unexpected node: %s", biz.XMLString())
	}
}

func TestButtonSendExtraLeavesPixUnmarked(t *testing.T) {
	if extra := buttonSendExtra("message-1", true); extra.AdditionalNodes != nil {
		t.Fatalf("pix button must not be marked, got %v", *extra.AdditionalNodes)
	}
}
