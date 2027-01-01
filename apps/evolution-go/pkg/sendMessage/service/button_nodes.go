package send_service

import (
	"go.mau.fi/whatsmeow"
	waBinary "go.mau.fi/whatsmeow/binary"
	"go.mau.fi/whatsmeow/types"
)

// buttonSendExtra marca a mensagem de botões com biz > interactive >
// native_flow. A whatsmeow só marca os formatos antigos; sem a marca, o
// WhatsApp confirmou a entrega e o celular não mostrou nada (D-283). O botão de
// Pix usa outro fluxo e continua como estava.
func buttonSendExtra(id types.MessageID, isPix bool) whatsmeow.SendRequestExtra {
	extra := whatsmeow.SendRequestExtra{ID: id}
	if isPix {
		return extra
	}
	extra.AdditionalNodes = &[]waBinary.Node{{
		Tag: "biz",
		Content: []waBinary.Node{{
			Tag:   "interactive",
			Attrs: waBinary.Attrs{"type": "native_flow", "v": "1"},
			Content: []waBinary.Node{{
				Tag:   "native_flow",
				Attrs: waBinary.Attrs{"v": "9", "name": "mixed"},
			}},
		}},
	}}
	return extra
}
