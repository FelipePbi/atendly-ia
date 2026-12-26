import type { EvolutionClient } from "../../clients/evolution/index.js";
import { getPrisma } from "../../lib/prisma.js";
import {
  type LinkedInstance,
  resolveInstanceCredential,
} from "./instance-link.js";

/**
 * Grava na linha o estado que acabou de ser lido ao vivo, só quando diverge.
 *
 * Só `GET /v1/whatsapp` gravava: a queda ficava registrada por quem abria a
 * tela do WhatsApp, a volta não, e responder uma cliente seguia recusado com a
 * central já dizendo "reconectado" (revisão de 2026-12-25). Vinculação em curso
 * (`WAITING_QR`, `CONNECTING`) ainda desconectada não é queda: fica como está.
 */
export async function recordObservedConnection(
  instance: LinkedInstance,
  connected: boolean,
): Promise<void> {
  if (connected === (instance.status === "CONNECTED")) return;
  if (!connected) {
    await getPrisma().whatsAppInstance.updateMany({
      where: { id: instance.id, status: "CONNECTED" },
      data: { status: "DISCONNECTED" },
    });
    return;
  }
  await getPrisma().whatsAppInstance.updateMany({
    where: { id: instance.id },
    data: {
      status: "CONNECTED",
      qrcode: null,
      ...(instance.connectedAt ? {} : { connectedAt: new Date() }),
    },
  });
}

/**
 * Se o número está conectado agora. A linha que diz `CONNECTED` basta; a que
 * diz outra coisa é conferida ao vivo antes de recusar o envio. Sem resposta
 * da Evolution, vale a recusa.
 */
export async function confirmConnected(
  instance: LinkedInstance,
  evolution: Pick<EvolutionClient, "getStatus">,
  requestId: string,
): Promise<boolean> {
  if (instance.status === "CONNECTED") return true;
  try {
    const credential = await resolveInstanceCredential(instance);
    const { connected } = await evolution.getStatus(credential, requestId);
    await recordObservedConnection(instance, connected);
    return connected;
  } catch {
    return false;
  }
}
