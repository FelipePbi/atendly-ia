// Reconecta o número oficial da Avenly por QR code, sem abrir o painel técnico
// da Evolution Go (revisão de 2026-12-25). Mostra o QR numa página que só este
// computador alcança; a credencial fica no processo e nunca vai para a página.
//
// Uso, em apps/ai-orchestrator:
//   node --env-file=.env scripts/platform-whatsapp-qr.mjs
// Com a Evolution de produção aberta por túnel, sobrescreva EVOLUTION_BASE_URL
// (docs/architecture/deploy-vm.md, "Número oficial da plataforma").
import http from "node:http";

const PORT = 3199;
const baseUrl = (process.env.EVOLUTION_BASE_URL ?? "").replace(/\/+$/, "");
const credential = process.env.PLATFORM_WHATSAPP_CREDENTIAL ?? "";
const expected = (process.env.PLATFORM_WHATSAPP_NUMBER ?? "").replace(
  /\D/g,
  "",
);

if (!baseUrl || !credential || !expected) {
  console.error(
    "Faltam EVOLUTION_BASE_URL, PLATFORM_WHATSAPP_CREDENTIAL ou PLATFORM_WHATSAPP_NUMBER.",
  );
  process.exit(1);
}

async function call(method, path, body) {
  const response = await fetch(baseUrl + path, {
    method,
    headers: { apikey: credential, "content-type": "application/json" },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(12_000),
  });
  return { ok: response.ok, body: await response.json().catch(() => ({})) };
}

let connecting = false;

async function readState() {
  const status = await call("GET", "/instance/status");
  const data = status.body.data ?? {};
  if (data.loggedIn ?? data.LoggedIn) {
    const number = String(data.myJid ?? data.MyJid ?? "").split(/[:@]/)[0];
    return {
      connected: true,
      last: number.slice(-4),
      // Os oito finais: o WhatsApp devolve celular do Brasil com ou sem o 9.
      expected: number.slice(-8) === expected.slice(-8),
    };
  }
  if (!connecting) {
    connecting = true;
    await call("POST", "/instance/connect", { subscribe: [], immediate: true });
  }
  const qr = await call("GET", "/instance/qr");
  const image = qr.body.data?.qrcode ?? qr.body.data?.Qrcode ?? null;
  // Sem QR depois do limite de tentativas: a próxima leitura pede outro.
  if (!qr.ok) connecting = false;
  return { connected: false, qr: image };
}

const page = `<!doctype html><html lang="pt-BR"><meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Número da Avenly</title>
<style>body{font:16px system-ui;display:grid;place-items:center;min-height:100vh;margin:0}main{text-align:center;max-width:420px;padding:24px}img{width:280px;height:280px}#status{font-weight:600}</style>
<main><h1>Número da Avenly</h1>
<p>Escaneie com o celular do número final <b>${expected.slice(-4)}</b>.</p>
<div id="qr"></div><p id="status" role="status">Verificando a conexão…</p></main>
<script>
const qr = document.getElementById("qr"), status = document.getElementById("status");
async function tick() {
  try {
    const state = await (await fetch("/state")).json();
    if (state.connected) {
      qr.textContent = "";
      status.textContent = state.expected
        ? "Conectado: final " + state.last
        : "Conectou o número errado: final " + state.last + ". Desconecte no celular e escaneie com o final ${expected.slice(-4)}.";
      return;
    }
    if (state.qr) {
      qr.innerHTML = '<img alt="QR code para conectar">';
      qr.firstChild.src = state.qr;
      status.textContent = "Aguardando a leitura…";
    }
  } catch { status.textContent = "Sem resposta. Tentando de novo…"; }
  setTimeout(tick, 3000);
}
tick();
</script></html>`;

http
  .createServer(async (request, response) => {
    if (request.url !== "/state") {
      response.setHeader("content-type", "text/html; charset=utf-8");
      return response.end(page);
    }
    response.setHeader("content-type", "application/json");
    try {
      response.end(JSON.stringify(await readState()));
    } catch {
      response.statusCode = 503;
      response.end("{}");
    }
  })
  .listen(PORT, "127.0.0.1", () =>
    console.log(`Abra http://localhost:${PORT} e escaneie o QR code.`),
  );
