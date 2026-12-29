import { env } from "../../config/env.js";
import { readPlatformWhatsAppConfig } from "../../config/platform-whatsapp.js";
import { joinUrl } from "../channel/adapters/evolution/EvolutionProvider.js";

/**
 * Sessao do numero oficial, para a area administrativa (D-245).
 *
 * E o mesmo caminho de `scripts/platform-whatsapp-qr.mjs`, agora pela tela: a
 * credencial fica aqui e nunca vai na resposta.
 */
export type PlatformWhatsAppState =
  | "NOT_CONFIGURED"
  | "UNAVAILABLE"
  | "CONNECTED"
  | "WRONG_NUMBER"
  | "DISCONNECTED";

export interface PlatformWhatsAppStatus {
  state: PlatformWhatsAppState;
  instanceId: string | null;
  /** Quatro ultimos digitos do numero configurado e do conectado. */
  expectedEnding: string | null;
  connectedEnding: string | null;
  qrcode: string | null;
}

export async function platformWhatsAppStatus(
  options: { qr?: boolean } = {},
): Promise<PlatformWhatsAppStatus> {
  const config = readPlatformWhatsAppConfig();
  if (!config) return status("NOT_CONFIGURED");
  const base = {
    instanceId: config.instanceId,
    expectedEnding: config.number.slice(-4),
  };
  const current = await readStatus(config.credential);
  if (!current.ok) return status("UNAVAILABLE", base);
  const data = current.data;
  if (data.loggedIn === true || data.LoggedIn === true) {
    const jid = data.myJid ?? data.MyJid;
    const digits = typeof jid === "string" ? (jid.split(/[:@]/u)[0] ?? "") : "";
    // Oito finais: o WhatsApp devolve celular do Brasil com ou sem o 9.
    const matches = digits.slice(-8) === config.number.slice(-8);
    return status(matches ? "CONNECTED" : "WRONG_NUMBER", {
      ...base,
      connectedEnding: digits.slice(-4) || null,
    });
  }
  if (!options.qr) return status("DISCONNECTED", base);

  let qr = await readQr(config.credential);
  if (!qr.ok) {
    // Sem sessao em curso, ou o codigo passou do limite de tentativas: abre
    // outra. A instancia so envia, entao nao assina evento nenhum.
    await connect(config.credential);
    qr = await readQr(config.credential);
  }
  const image = qr.data.qrcode ?? qr.data.Qrcode;
  return status("DISCONNECTED", {
    ...base,
    qrcode:
      typeof image === "string" && image.startsWith("data:image/")
        ? image
        : null,
  });
}

function status(
  state: PlatformWhatsAppState,
  fields: Partial<PlatformWhatsAppStatus> = {},
): PlatformWhatsAppStatus {
  return {
    state,
    instanceId: null,
    expectedEnding: null,
    connectedEnding: null,
    qrcode: null,
    ...fields,
  };
}

interface EvolutionReply {
  ok: boolean;
  data: Record<string, unknown>;
}

const TIMEOUT_MS = 12_000;

const readStatus = (credential: string) =>
  read(() =>
    fetch(joinUrl(env.EVOLUTION_BASE_URL, env.EVOLUTION_STATUS_PATH), {
      method: "GET",
      headers: { apikey: credential },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }),
  );

const readQr = (credential: string) =>
  read(() =>
    fetch(joinUrl(env.EVOLUTION_BASE_URL, env.EVOLUTION_QR_PATH), {
      method: "GET",
      headers: { apikey: credential },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }),
  );

const connect = (credential: string) =>
  read(() =>
    fetch(joinUrl(env.EVOLUTION_BASE_URL, env.EVOLUTION_CONNECT_PATH), {
      method: "POST",
      headers: { apikey: credential, "content-type": "application/json" },
      body: JSON.stringify({ subscribe: [], immediate: true }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }),
  );

async function read(request: () => Promise<Response>): Promise<EvolutionReply> {
  try {
    const response = await request();
    const body: unknown = await response.json().catch(() => null);
    const data =
      body && typeof body === "object" && "data" in body ? body.data : null;
    return {
      ok: response.ok,
      data: data && typeof data === "object" ? { ...data } : {},
    };
  } catch {
    return { ok: false, data: {} };
  }
}
