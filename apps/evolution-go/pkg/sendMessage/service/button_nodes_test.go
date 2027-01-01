package send_service

import (
	"encoding/json"
	"testing"

	waBinary "go.mau.fi/whatsmeow/binary"
	"go.mau.fi/whatsmeow/proto/waE2E"
	"google.golang.org/protobuf/proto"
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

// A IA lê o toque por estas chaves (EvolutionInboundMapper.ts): o proto é
// serializado direto, e o campo "oneof" sai com o nome do tipo em Go.
func TestButtonTapJSONShape(t *testing.T) {
	encode := func(message *waE2E.Message) string {
		data, err := json.Marshal(message)
		if err != nil {
			t.Fatal(err)
		}
		return string(data)
	}
	legacy := encode(&waE2E.Message{ButtonsResponseMessage: &waE2E.ButtonsResponseMessage{
		SelectedButtonID: proto.String("horario:2027-01-05:14:00"),
		Response:         &waE2E.ButtonsResponseMessage_SelectedDisplayText{SelectedDisplayText: "14h"},
	}})
	if want := `{"buttonsResponseMessage":{"Response":{"SelectedDisplayText":"14h"},"selectedButtonID":"horario:2027-01-05:14:00"}}`; legacy != want {
		t.Fatalf("legacy tap = %s", legacy)
	}
	flow := encode(&waE2E.Message{InteractiveResponseMessage: &waE2E.InteractiveResponseMessage{
		InteractiveResponseMessage: &waE2E.InteractiveResponseMessage_NativeFlowResponseMessage_{
			NativeFlowResponseMessage: &waE2E.InteractiveResponseMessage_NativeFlowResponseMessage{ParamsJSON: proto.String("{}")},
		},
	}})
	if want := `{"interactiveResponseMessage":{"InteractiveResponseMessage":{"NativeFlowResponseMessage":{"paramsJSON":"{}"}}}}`; flow != want {
		t.Fatalf("native flow tap = %s", flow)
	}
}
