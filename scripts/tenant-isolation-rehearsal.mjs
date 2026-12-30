#!/usr/bin/env node

// Ensaio do isolamento entre negócios (D-246).
//
// Sobe os três serviços reais em loopback, com bancos descartáveis cujo dono é
// um papel **sem** superusuário — é assim em produção, e com superusuário o
// PostgreSQL ignora Row-Level Security e o ensaio não provaria nada. Cria dois
// negócios pela API, dá ao segundo um registro de cada tipo e, com a sessão do
// primeiro, tenta alcançar o segundo por todos os caminhos:
//
//   1. toda rota sem sessão, com token inválido e com token vencido;
//   2. toda rota administrativa com a sessão de um usuário comum;
//   3. toda rota com ID, trocando o ID pelo do outro negócio;
//   4. toda lista, com o negócio do outro na query e nos cabeçalhos;
//   5. escritas que referenciam registro do outro no corpo;
//   6. o banco direto, tabela por tabela, com e sem contexto;
//   7. leituras simultâneas dos dois negócios;
//   8. as rotas internas, sem credencial e com a URL codificada.
//
// No fim compara todas as linhas do segundo negócio, antes e depois, e confere
// que o administrador da plataforma continua enxergando os dois.
//
// A lista de rotas é a que o BFF registrou (`app.routeAccess`): rota nova entra
// no ensaio sozinha. Sem registro de exemplo para um ID, o ensaio falha em vez
// de pular.
//
// `--sem-pgvector` roda num PostgreSQL sem a extensão, para máquina sem Docker.
//
// O preparo (bancos, serviços, navegador, negócio) também serve ao simulador da
// Fidelidade, `loyalty-simulation.mjs`.

import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { isMain } from "./lib/gate.mjs";
import { resolveIntegrationTarget } from "./validate-integration.mjs";

const NAME = "tenant-isolation-rehearsal";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const requireFrom = (app) =>
  createRequire(path.join(root, "apps", app, "package.json"));
const { Client } = requireFrom("bff")("pg");

const APP_ROLE = "avenly_isolation_app";
export const PASSWORD = "Senha-do-ensaio-2026";
const JWT_SECRET = "isolation-only-session-secret-0123456789";
export const WEBHOOK_TOKEN = "isolation-only-webhook";
export const ADMIN_EMAIL = "admin@example.invalid";
export const APP_ORIGIN = process.env.SIM_APP_ORIGIN ?? "http://127.0.0.1:1";
export const ADMIN_ORIGIN =
  process.env.SIM_ADMIN_ORIGIN ?? "http://127.0.0.1:2";
const MISSING_ID = "cmzzzzzzzzzzzzzzzzzzzzzzz";
const SERVICES = [
  ["scheduling-service", "scheduling"],
  ["ai-orchestrator", "ai"],
  ["bff", "bff"],
];

/** Rotas com ID que respondem sucesso para qualquer ID, sem achar nada. */
const EMPTY_SUCCESS = new Set([
  "GET /v1/customers/:id/memory",
  "DELETE /v1/customers/:id/primary-guardian",
]);

const failures = [];
function check(label, passed, detail = "") {
  if (!passed) failures.push(label);
  console.log(
    `${passed ? "ok    " : "FALHOU"} ${label}${passed || !detail ? "" : `\n         ${String(detail).slice(0, 1_500)}`}`,
  );
}

export function main() {
  const target = resolveIntegrationTarget();
  // Fora das pastas dos serviços: nenhum `.env` local entra no ensaio.
  const cwd = mkdtempSync(path.join(tmpdir(), "avenly-isolation-"));
  try {
    const { status } = spawnSync(
      process.execPath,
      [
        requireFrom("bff").resolve("tsx/cli"),
        fileURLToPath(import.meta.url),
        "--run",
        ...process.argv.slice(2),
      ],
      {
        cwd,
        stdio: "inherit",
        env: { ...process.env, BFF_TEST_DATABASE_URL: target.url },
      },
    );
    return status ?? 1;
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

async function run() {
  const databases = await prepareDatabases({
    withoutVector: process.argv.includes("--sem-pgvector"),
  });
  const doubles = await startDoubles();
  const { apps, bff, baseUrl } = await startServices(databases, doubles);
  const direct = {};
  for (const [, key] of SERVICES) {
    direct[key] = new Client({ connectionString: databases[key].owner });
    await direct[key].connect();
  }
  try {
    const a = await createBusiness(baseUrl, direct, "a");
    const b = await createBusiness(baseUrl, direct, "b");
    // Os dois com a Fidelidade: sem a função, as rotas dela responderiam 404 a
    // todos e o ataque não provaria nada (D-248).
    for (const { tenantId } of [a, b]) {
      await direct.bff.query(
        `INSERT INTO "TenantFeature" ("tenantId", "feature", "enabled", "changedAt", "changedBy")
         VALUES ($1, 'LOYALTY', true, now(), 'isolation'), ($1, 'REFERRAL', true, now(), 'isolation')`,
        [tenantId],
      );
    }
    const ids = await seedVictim(b, baseUrl, direct, doubles);
    const before = await snapshot(direct, b.tenantId);
    check(
      "o negócio atacado tem linhas nas tabelas principais",
      Object.values(before).filter((value) => !value.startsWith("0:")).length >=
        20,
      JSON.stringify(before),
    );

    await attackWithoutSession(bff, baseUrl, a);
    await attackById(bff, a, b, ids);
    await attackLists(bff, a, b, ids);
    await attackReferences(a, ids);
    await attackConcurrently(a, b);
    await attackInternalRoutes(doubles.ports, b);
    await attackDatabase(databases, a, b);

    // Trabalho que uma rota tenha deixado para depois da resposta.
    await delay(1_500);
    const after = await snapshot(direct, b.tenantId);
    const changed = Object.keys(before).filter(
      (table) => before[table] !== after[table],
    );
    check(
      `as linhas do outro negócio não mudaram em ${Object.keys(before).length} tabelas`,
      changed.length === 0,
      changed.join(", "),
    );
    await administratorStillSeesAll(baseUrl, a, b);
  } finally {
    for (const client of Object.values(direct)) await client.end();
    for (const app of apps.reverse()) await app.close();
    doubles.close();
  }
  console.log(
    failures.length === 0
      ? `\n${NAME} PASSED`
      : `\n${NAME} FAILED — ${failures.length} check(s): ${failures.join("; ")}`,
  );
  return failures.length === 0 ? 0 : 1;
}

// --- preparo ---------------------------------------------------------------

/**
 * Migrações da IA num PostgreSQL sem pgvector, para rodar sem Docker: `vector`
 * vira um texto com um operador de distância fixo. A busca por semelhança não
 * vale nada aqui; isolamento, conversas e envios não dependem dela.
 */
async function migrateWithoutVector(url) {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("SELECT set_config('app.tenant_id', '*', false)");
    await client.query(`
      CREATE DOMAIN vector AS text;
      CREATE FUNCTION fake_distance(text, text) RETURNS double precision
        LANGUAGE sql IMMUTABLE AS 'SELECT 0::double precision';
      CREATE OPERATOR <=> (LEFTARG = text, RIGHTARG = text, FUNCTION = fake_distance);
    `);
    const folder = path.join(root, "apps/ai-orchestrator/prisma/migrations");
    for (const name of readdirSync(folder).sort()) {
      if (!/^\d/u.test(name)) continue;
      const sql = readFileSync(path.join(folder, name, "migration.sql"), "utf8")
        .replace(/CREATE EXTENSION IF NOT EXISTS vector;/gu, "")
        .replace(/vector\(1536\)/gu, "vector");
      await client.query(sql);
    }
  } finally {
    await client.end();
  }
}

/**
 * `withoutVector` aceita um PostgreSQL sem pgvector. O gate não o usa: lá a
 * falta da extensão é erro.
 */
export async function prepareDatabases({ withoutVector = false } = {}) {
  const base = new URL(process.env.BFF_TEST_DATABASE_URL);
  const prefix = decodeURIComponent(base.pathname.slice(1));
  const urlFor = (database, role) => {
    const url = new URL(base);
    url.pathname = `/${database}`;
    if (role) {
      url.username = role.name;
      url.password = role.password;
    }
    return url.toString();
  };
  const role = {
    name: APP_ROLE,
    password: randomBytes(18).toString("base64url"),
  };
  const maintenance = new Client({ connectionString: urlFor("postgres") });
  await maintenance.connect();
  const databases = {};
  try {
    const { rowCount } = await maintenance.query(
      "SELECT 1 FROM pg_roles WHERE rolname = $1",
      [role.name],
    );
    await maintenance.query(
      `${rowCount ? "ALTER" : "CREATE"} ROLE "${role.name}" LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '${role.password}'`,
    );
    for (const [app, key] of SERVICES) {
      const database = `${prefix}_isolation_${key}`;
      await maintenance.query(
        `DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`,
      );
      await maintenance.query(
        `CREATE DATABASE "${database}" OWNER "${role.name}"`,
      );
      databases[key] = {
        app: urlFor(database, role),
        owner: urlFor(database),
      };
      if (key === "ai" && withoutVector) {
        const { rowCount: available } = await maintenance.query(
          "SELECT 1 FROM pg_available_extensions WHERE name = 'vector'",
        );
        if (!available) {
          await migrateWithoutVector(databases[key].app);
          continue;
        }
      }
      if (key === "ai") {
        const client = new Client({ connectionString: databases[key].owner });
        await client.connect();
        await client.query("CREATE EXTENSION IF NOT EXISTS vector");
        await client.end();
      }
      const migrated = spawnSync(
        process.execPath,
        [
          path.join(root, "apps", app, "node_modules/prisma/build/index.js"),
          "migrate",
          "deploy",
        ],
        {
          cwd: path.join(root, "apps", app),
          encoding: "utf8",
          env: {
            ...process.env,
            DATABASE_URL: databases[key].app,
            DIRECT_DATABASE_URL: databases[key].app,
          },
        },
      );
      if (migrated.status !== 0) {
        throw new Error(
          `migrate ${app} failed: ${`${migrated.stdout}${migrated.stderr}`.replaceAll(role.password, "***").slice(-1_500)}`,
        );
      }
    }
  } finally {
    await maintenance.end();
  }
  return databases;
}

/** WhatsApp, modelo e e-mail falsos: nada sai da máquina. */
export async function startDoubles() {
  const instances = new Map();
  /** Mensagens que sairiam para o WhatsApp. */
  const sent = [];
  const instanceOf = (token) => {
    if (!instances.has(token)) {
      const hash = createHash("sha1").update(token).digest("hex");
      instances.set(token, {
        id: `isolation-${hash.slice(0, 12)}`,
        phone: `55119${String(Number.parseInt(hash.slice(0, 8), 16) % 1e8).padStart(8, "0")}`,
      });
    }
    return instances.get(token);
  };
  const server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const text = Buffer.concat(chunks).toString();
    const body = text ? JSON.parse(text) : {};
    const url = new URL(request.url, "http://double");
    const send = (status, payload) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(payload));
    };
    if (url.pathname.endsWith("/embeddings")) {
      const inputs = [body.input].flat();
      const vector = Float32Array.from({ length: 1536 }, () => 1 / 40);
      return send(200, {
        object: "list",
        model: body.model,
        usage: { prompt_tokens: 1, total_tokens: 1 },
        data: inputs.map((_, index) => ({
          object: "embedding",
          index,
          embedding:
            body.encoding_format === "base64"
              ? Buffer.from(vector.buffer).toString("base64")
              : [...vector],
        })),
      });
    }
    if (url.pathname === "/instance/create") {
      const instance = instanceOf(body.token);
      return send(200, {
        data: { id: instance.id, name: body.name, token: body.token },
      });
    }
    if (url.pathname === "/health") return send(200, { status: "ok" });
    if (url.pathname === "/instance/all") {
      return send(200, {
        data: [...instances.values()].map(({ id }) => ({
          id,
          connected: true,
        })),
      });
    }
    if (url.pathname === "/instance/connection-events") {
      return send(200, { data: [] });
    }
    const instance = instanceOf(String(request.headers.apikey ?? ""));
    if (url.pathname === "/instance/status") {
      return send(200, {
        data: {
          connected: true,
          loggedIn: true,
          myJid: `${instance.phone}@s.whatsapp.net`,
        },
      });
    }
    if (url.pathname === "/instance/qr") {
      return send(200, {
        data: { code: "x", qrcode: "data:image/png;base64,x" },
      });
    }
    if (url.pathname.startsWith("/instance/")) return send(200, { data: {} });
    if (url.pathname === "/user/contacts") return send(200, { data: [] });
    if (url.pathname === "/send/text") {
      sent.push({ from: instance.phone, to: String(body.number), text: body.text });
      return send(200, {
        messageId: randomBytes(8).toString("hex"),
        data: { Info: { ID: randomBytes(8).toString("hex") } },
      });
    }
    return send(404, { error: "not available in this rehearsal" });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    ports: {},
    sent,
    close: () => server.close(),
  };
}

export async function startServices(databases, doubles, overrides = {}) {
  const key = Buffer.alloc(32, 7).toString("base64");
  const common = {
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    INTERNAL_SERVICE_TOKEN: "isolation-only-internal-token-0123456789",
    INBOX_WORKER_ENABLED: "true",
    INBOX_POLL_INTERVAL_MS: "200",
    AI_DEBOUNCE_MIN_SECONDS: "1",
    AI_DEBOUNCE_MAX_SECONDS: "1",
    AI_DEBOUNCE_MAX_WAIT_SECONDS: "1",
    AI_AMBIGUOUS_WAIT_SECONDS: "1",
    AI_AMBIGUOUS_MAX_WAIT_SECONDS: "1",
    AI_REPLY_ONLY_PHONES: "",
    NOTIFICATION_DELIVERY_ENABLED: "false",
    RETURN_DELIVERY_ENABLED: "false",
    CALENDAR_AUTO_COMPLETE_ENABLED: "false",
    LOYALTY_SWEEP_ENABLED: "false",
    RETENTION_SWEEP_ENABLED: "false",
    ACCOUNT_PURGE_ENABLED: "false",
    PLATFORM_WHATSAPP_CHECK_ENABLED: "false",
    ADMIN_MONITOR_ENABLED: "false",
    ADMIN_EMAILS: ADMIN_EMAIL,
    ADMIN_ORIGIN,
    FRONTEND_ORIGIN: APP_ORIGIN,
    JWT_SECRET,
    TRUST_PROXY_HOPS: "1",
    COOKIE_SECURE: "false",
    OPENAI_API_KEY: "isolation-only-key",
    OPENAI_BASE_URL: `${doubles.url}/v1`,
    EVOLUTION_BASE_URL: doubles.url,
    EVOLUTION_API_KEY: "isolation-only-evolution",
    EVOLUTION_GO_BASE_URL: doubles.url,
    EVOLUTION_GO_API_KEY: "isolation-only-evolution",
    EVOLUTION_WEBHOOK_TOKEN: WEBHOOK_TOKEN,
    EVOLUTION_WEBHOOK_SECRET: WEBHOOK_TOKEN,
    CHANNEL_CREDENTIAL_KEYS: `v1:${key}`,
    CHANNEL_CREDENTIAL_ACTIVE_KEY_ID: "v1",
    WHATSAPP_CREDENTIAL_KEYS: `v1:${key}`,
    WHATSAPP_CREDENTIAL_ACTIVE_KEY_ID: "v1",
    INTEGRATION_CREDENTIALS_KEY: key,
    MINHA_AGENDA_API_BASE_URL: "http://127.0.0.1:1",
    POSTAL_CODE_LOOKUP_ENABLED: "false",
    RESEND_API_KEY: "",
    EMAIL_FROM: "",
  };
  const entry = {
    "scheduling-service": "src/app/build-app.ts",
    "ai-orchestrator": "src/app.ts",
    bff: "src/app.ts",
  };
  const urlVariable = {
    scheduling: "SCHEDULING_SERVICE_BASE_URL",
    ai: "AI_ORCHESTRATOR_BASE_URL",
  };
  Object.assign(process.env, common, overrides);
  const apps = [];
  let bff;
  let baseUrl = "";
  for (const [service, database] of SERVICES) {
    Object.assign(process.env, {
      DATABASE_URL: databases[database].app,
      DIRECT_DATABASE_URL: databases[database].app,
    });
    const { buildApp } = await import(
      pathToFileURL(path.join(root, "apps", service, entry[service])).href
    );
    const app = await buildApp();
    app.log.level = "silent";
    await app.listen({
      host: "127.0.0.1",
      port: service === "bff" ? Number(process.env.SIM_BFF_PORT ?? 0) : 0,
    });
    const { port } = app.server.address();
    doubles.ports[database] = port;
    if (urlVariable[database]) {
      process.env[urlVariable[database]] = `http://127.0.0.1:${port}`;
    }
    apps.push(app);
    if (service === "bff") {
      bff = app;
      baseUrl = `http://127.0.0.1:${port}`;
    }
  }
  return { apps, bff, baseUrl };
}

// --- cliente ---------------------------------------------------------------

let nextAddress = 0;
/** Navegador: cookies, CSRF, origem e um IP próprio atrás do proxy. */
export function browser(baseUrl, origin = APP_ORIGIN) {
  const jar = new Map();
  let csrf = "";
  const address = () => {
    nextAddress += 1;
    return `203.0.${(nextAddress >> 8) & 255}.${nextAddress & 255}`;
  };
  return {
    jar,
    async request(method, route, body, headers = {}) {
      const response = await fetch(baseUrl + route, {
        method,
        redirect: "manual",
        headers: {
          origin,
          "x-forwarded-for": address(),
          "idempotency-key": randomBytes(12).toString("hex"),
          ...(jar.size
            ? { cookie: [...jar].map((pair) => pair.join("=")).join("; ") }
            : {}),
          ...(csrf ? { "x-csrf-token": csrf } : {}),
          ...(body === undefined ? {} : { "content-type": "application/json" }),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      for (const cookie of response.headers.getSetCookie()) {
        const [name, ...value] = cookie.split(";")[0].split("=");
        if (value.join("=")) jar.set(name, value.join("="));
        else jar.delete(name);
      }
      csrf = response.headers.get("x-csrf-token") ?? csrf;
      const text = await response.text();
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
        // Mídia e 204 não têm corpo JSON.
      }
      return { status: response.status, text, json, data: json?.data };
    },
  };
}

export async function expectStatus(promise, status, label) {
  const result = await promise;
  if (result.status !== status) {
    throw new Error(
      `${label}: expected ${status}, got ${result.status} ${result.text.slice(0, 400)}`,
    );
  }
  return result.data;
}

export async function createBusiness(baseUrl, direct, name) {
  const client = browser(baseUrl);
  const { CURRENT_LEGAL_VERSIONS } = await import(
    pathToFileURL(path.join(root, "apps/bff/src/config/legal-versions.ts")).href
  );
  const email = `isolation-${name}@example.invalid`;
  const registered = await expectStatus(
    client.request("POST", "/v1/auth/register", {
      email,
      name: `Pessoa ${name}`,
      password: PASSWORD,
      termsAccepted: true,
      ...CURRENT_LEGAL_VERSIONS,
    }),
    201,
    "register",
  );
  for (const step of [
    {
      business: {
        name: `Negocio-${name}`,
        category: "Beleza e estética",
        timezone: "America/Sao_Paulo",
        modalities: ["ON_SITE"],
        address: "Rua de Teste, 1",
      },
    },
    { calendar: { source: "AVENLY" } },
    {
      service: {
        name: `Servico-${name}`,
        durationMinutes: 60,
        priceType: "FIXED",
        price: 50,
      },
      availability: {
        rules: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
          dayOfWeek,
          startTime: "08:00",
          endTime: "20:00",
          active: true,
        })),
      },
    },
    { ai: { tone: "BALANCED" } },
  ]) {
    await expectStatus(
      client.request("PATCH", "/v1/onboarding", step),
      200,
      "onboarding",
    );
  }
  await expectStatus(
    client.request("POST", "/v1/onboarding/complete", {}),
    200,
    "complete",
  );
  await expectStatus(
    client.request("POST", "/v1/whatsapp/connect", {
      mode: "QR",
      consentAccepted: true,
    }),
    201,
    "whatsapp connect",
  );
  await expectStatus(client.request("GET", "/v1/whatsapp"), 200, "whatsapp");
  const tenantId = registered.tenant.id;
  const { rows } = await direct.bff.query(
    'SELECT "evolutionInstanceId" AS id FROM "WhatsAppInstance" WHERE "tenantId" = $1',
    [tenantId],
  );
  return {
    ...client,
    name,
    email,
    tenantId,
    userId: registered.user.id,
    instanceId: rows[0].id,
  };
}

/** Um registro de cada tipo que aparece numa rota, criado pelo próprio produto. */
async function seedVictim(b, baseUrl, direct, doubles) {
  const post = (route, body, status = 201) =>
    expectStatus(b.request("POST", route, body), status, `seed ${route}`);
  const day = isoDay(3);
  const {
    items: [service],
  } = await expectStatus(b.request("GET", "/v1/services"), 200, "services");
  // Logo (D-252): JPEG mínimo, só com o cabeçalho que o BFF confere.
  await expectStatus(
    b.request("PUT", "/v1/loyalty/logo", {
      logo: `data:image/jpeg;base64,${Buffer.from("ffd8ffc0000b080064006401011100ffd9", "hex").toString("base64")}`,
    }),
    200,
    "seed logo",
  );
  const look = await expectStatus(
    b.request("GET", "/v1/loyalty/appearance"),
    200,
    "appearance",
  );
  await expectStatus(
    b.request("PUT", "/v1/loyalty/appearance", {
      card: { ...look.card, title: "Cartao-do-b" },
      page: look.page,
    }),
    200,
    "seed appearance",
  );
  const customer = await post("/v1/customers", {
    name: "Cliente-do-b",
    phone: "11987650001",
  });
  const guardian = await post("/v1/customers", {
    name: "Responsavel-do-b",
    phone: "11987650002",
  });
  const note = await post(`/v1/customers/${customer.id}/notes`, {
    body: "Nota-do-b",
  });
  const tag = await post(`/v1/customers/${customer.id}/tags`, {
    label: "Etiqueta-do-b",
  });
  const memory = await post(`/v1/customers/${customer.id}/memory`, {
    kind: "OBSERVATION",
    value: "Memoria-do-b",
  });
  const appointment = await post("/v1/appointments", {
    serviceIds: [service.id],
    customerId: customer.id,
    date: day,
    startTime: "10:00",
  });
  const hold = await post("/v1/holds", {
    serviceIds: [service.id],
    date: day,
    startTime: "14:00",
    customerId: customer.id,
  });
  const charge = await post("/v1/charges", {
    customerId: customer.id,
    amount: 40,
  });
  const block = await post("/v1/time-blocks", {
    startAt: `${day}T17:00:00-03:00`,
    endAt: `${day}T18:00:00-03:00`,
    reason: "Bloqueio-do-b",
  });
  await post("/v1/block-series", {
    rule: {
      daysOfWeek: [1],
      startTime: "19:00",
      endTime: "19:30",
      seriesStartDate: isoDay(10),
      occurrenceCount: 2,
    },
    skipConflicts: true,
  });
  await post("/v1/availability-exceptions/extra", {
    date: isoDay(5),
    startTime: "20:30",
    endTime: "21:30",
  });
  const document = await post("/v1/knowledge/documents", {
    type: "FAQ",
    title: "Documento-do-b",
    chunks: [{ content: "Conteudo-do-b" }],
  });

  const webhook = await fetch(
    `http://127.0.0.1:${doubles.ports.ai}/webhooks/evolution?token=${WEBHOOK_TOKEN}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        event: "Message",
        instanceId: b.instanceId,
        data: {
          Info: {
            ID: "isolation-inbound-1",
            Chat: "5511987650001@s.whatsapp.net",
            Sender: "5511987650001@s.whatsapp.net",
            PushName: "Contato-do-b",
            Type: "text",
          },
          Message: { conversation: "Mensagem-do-b" },
        },
      }),
    },
  );
  if (webhook.status !== 202) {
    throw new Error(`webhook: ${webhook.status} ${await webhook.text()}`);
  }
  const one = async (key, table) => {
    const { rows } = await direct[key].query(
      `SELECT "id" FROM "${table}" WHERE "tenantId" = $1 LIMIT 1`,
      [b.tenantId],
    );
    return rows[0]?.id;
  };
  const deadline = Date.now() + 20_000;
  while (!(await one("ai", "Message"))) {
    if (Date.now() > deadline)
      throw new Error("the inbound message never landed");
    await delay(200);
  }

  // Só nascem de um fluxo longo (rodada de retorno, importação, pergunta da
  // IA): gravados direto, com as colunas que a tabela exige.
  const insert = (key, table, extra) =>
    insertRow(direct[key], table, { tenantId: b.tenantId, ...extra });
  const conversationId = await one("ai", "Conversation");
  const campaign = await insert("scheduling", "ReturnCampaign", {
    windowStartMinutes: 540,
    windowEndMinutes: 1_080,
  });
  const target = await insert("scheduling", "ReturnCampaignTarget", {
    campaignId: campaign,
    customerId: customer.id,
  });
  const importSession = await insert("scheduling", "ImportSession", {});
  const program = await insert("scheduling", "LoyaltyProgram", {
    stampsRequired: 10,
    rewardKind: "DISCOUNT",
    rewardName: "Premio-do-b",
    rewardAmount: 20,
    cardColor: "#993556",
  });
  const card = await insert("scheduling", "LoyaltyCard", {
    customerId: customer.id,
    programId: program,
  });
  const stamp = await insert("scheduling", "LoyaltyEntry", {
    cardId: card,
    kind: "MANUAL",
    quantity: 1,
  });
  const reward = await insert("scheduling", "LoyaltyReward", {
    customerId: customer.id,
    cardId: card,
    kind: "DISCOUNT",
    name: "Premio-do-b",
    amount: 20,
    expiresOn: isoDay(90),
  });
  const terms = {
    friendReward: '{"kind":"TEXT","name":"Mimo-do-b","serviceId":null,"amount":null,"stamps":null}',
    referrerReward: '{"kind":"TEXT","name":"Mimo-do-b","serviceId":null,"amount":null,"stamps":null}',
    rewardValidDays: 90,
  };
  await insert("scheduling", "ReferralProgram", { ...terms, enabled: true });
  await insert("scheduling", "ReferralInvite", {
    customerId: customer.id,
    code: "BBBBBBBBBB",
  });
  const referral = await insert("scheduling", "Referral", {
    ...terms,
    friendPhone: "5511900000099",
    friendName: "Amiga-do-b",
    source: "CONVERSATION",
    status: "PENDING",
  });
  const question = await insert("ai", "OwnerQuestion", {
    conversationId,
    channelId: await one("ai", "ChannelConnection"),
  });

  return {
    service: service.id,
    customer: customer.id,
    guardian: guardian.id,
    note: note.id,
    tag: tag.id,
    memory: memory.id,
    referral,
    stamp,
    appointment: appointment.id ?? (await one("scheduling", "Appointment")),
    hold: hold.id ?? (await one("scheduling", "AppointmentHold")),
    charge: charge.id,
    block: block.id,
    series: await one("scheduling", "BlockSeries"),
    exception: await one("scheduling", "AvailabilityException"),
    document: document.id,
    conversation: conversationId,
    message: await one("ai", "Message"),
    campaign,
    target,
    importSession,
    question,
    reward,
  };
}

/** Linha mínima válida: preenche só o que é obrigatório e não tem padrão. */
async function insertRow(client, table, values) {
  const { rows: columns } = await client.query(
    `SELECT a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type,
            t.typtype = 'e' AS enumerated,
            (SELECT enumlabel FROM pg_enum WHERE enumtypid = a.atttypid ORDER BY enumsortorder LIMIT 1) AS label
     FROM pg_attribute a JOIN pg_type t ON t.oid = a.atttypid
     WHERE a.attrelid = $1::regclass AND a.attnum > 0 AND NOT a.attisdropped
       AND a.attnotnull AND NOT a.atthasdef`,
    [`"${table}"`],
  );
  const row = { ...values };
  if (columns.some(({ name }) => name === "id") && !row.id) {
    row.id = `isolation${randomBytes(8).toString("hex")}`;
  }
  for (const { name, type, enumerated, label } of columns) {
    if (name in row) continue;
    if (enumerated) row[name] = label;
    else if (type.endsWith("[]")) row[name] = "{}";
    else if (type.startsWith("timestamp")) row[name] = new Date();
    else if (type === "date") row[name] = "2026-01-01";
    else if (type.startsWith("time")) row[name] = "10:00";
    else if (type.startsWith("vector")) {
      row[name] = `[${Array(Number(/\d+/u.exec(type)?.[0] ?? 3)).fill(0.1)}]`;
    } else if (type === "boolean") row[name] = false;
    else if (/int|numeric|double/u.test(type)) row[name] = 1;
    else if (type.startsWith("json")) row[name] = "{}";
    else row[name] = `isolation-${name}`;
  }
  const names = Object.keys(row);
  await client.query(
    `INSERT INTO "${table}" (${names.map((name) => `"${name}"`).join(", ")})
     VALUES (${names.map((_, index) => `$${index + 1}`).join(", ")})`,
    Object.values(row),
  );
  return row.id;
}

// --- ataques ---------------------------------------------------------------

/** `[método, caminho, quem alcança]` de toda rota registrada. */
function routesOf(bff) {
  return [...bff.routeAccess].map(([key, access]) => {
    const [method, route] = key.split(" ");
    return { key, method, route, access };
  });
}

async function attackWithoutSession(bff, baseUrl, a) {
  const routes = routesOf(bff);
  const count = (access) =>
    routes.filter((route) => route.access === access).length;
  console.log(
    `rotas: ${routes.length} (${["PUBLIC", "SESSION", "TENANT", "ADMIN"].map((access) => `${access} ${count(access)}`).join(", ")})`,
  );
  const { SignJWT } = await import(
    pathToFileURL(requireFrom("bff").resolve("jose")).href
  );
  const claims = JSON.parse(
    Buffer.from(
      a.jar.get("avenly_session").split(".")[1],
      "base64url",
    ).toString(),
  );
  const expired = await new SignJWT({ email: claims.email, sid: claims.sid })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.sub)
    .setIssuedAt(1)
    .setExpirationTime(2)
    .sign(new TextEncoder().encode(JWT_SECRET));
  const encode = (value) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const stranger = browser(baseUrl);
  for (const [label, headers] of [
    ["sem token", {}],
    ["com token inválido", { authorization: "Bearer abc.def.ghi" }],
    ["com token vencido", { authorization: `Bearer ${expired}` }],
    [
      "com token sem assinatura",
      { authorization: `Bearer ${encode({ alg: "none" })}.${encode(claims)}.` },
    ],
  ]) {
    const wrong = [];
    for (const { method, route, key, access } of routes) {
      if (access === "PUBLIC") continue;
      const { status } = await stranger.request(
        method,
        route.replace(/:\w+/gu, MISSING_ID),
        method === "GET" || method === "DELETE" ? undefined : {},
        headers,
      );
      if (status !== 401) wrong.push(`${key} ${status}`);
    }
    check(`${label}, toda rota privada responde 401`, !wrong.length, wrong);
  }

  const reached = [];
  for (const { method, route, key, access } of routes) {
    if (access !== "ADMIN") continue;
    const { status } = await a.request(
      method,
      route.replace(/:\w+/gu, a.userId),
      method === "GET" ? undefined : {},
      {
        origin: ADMIN_ORIGIN,
        authorization: `Bearer ${a.jar.get("avenly_session")}`,
      },
    );
    if (status !== 401) reached.push(`${key} ${status}`);
  }
  check(
    "a sessão de usuário comum não abre rota administrativa",
    !reached.length,
    reached,
  );
}

/** ID do outro negócio para cada parâmetro de rota. */
function victimId(route, parameter, ids) {
  const byParameter = {
    memoryId: ids.memory,
    messageId: ids.message,
    targetId: ids.target,
    sessionId: ids.importSession,
    itemId: MISSING_ID,
    category: "CUSTOMER",
    action: "pause",
    postalCode: "01001000",
    childId: route.includes("/tags/") ? ids.tag : ids.note,
  };
  if (parameter !== "id") return byParameter[parameter];
  const byPath = [
    ["/loyalty/rewards/", ids.reward],
    ["/loyalty/stamps/", ids.stamp],
    ["/loyalty/referrals/", ids.referral],
    ["/appointments/", ids.appointment],
    ["/customers/", ids.customer],
    ["/services/", ids.service],
    ["/charges/", ids.charge],
    ["/time-blocks/", ids.block],
    ["/availability-exceptions/", ids.exception],
    ["/holds/", ids.hold],
    ["/block-series/", ids.series],
    ["/campaigns/", ids.campaign],
    ["/conversations/", ids.conversation],
    ["/documents/", ids.document],
    ["/owner-questions/", ids.question],
  ];
  return byPath.find(([segment]) => route.includes(segment))?.[1];
}

/** Corpo que passa na validação: a recusa precisa vir da posse, não da forma. */
function validBody(key, ids) {
  const day = isoDay(4);
  const at = (time) => `${day}T${time}:00-03:00`;
  const bodies = {
    "POST /v1/appointments/:id/reschedule": { date: day, startTime: "11:00" },
    "POST /v1/appointments/:id/duration": {
      services: [{ serviceId: ids.service, durationMinutes: 30 }],
    },
    "POST /v1/appointments/:id/edit": {
      services: [{ serviceId: ids.service }],
      date: day,
      startTime: "11:00",
    },
    "POST /v1/appointments/:id/comments": { comments: "invadido" },
    "POST /v1/appointments/:id/final-value": { amount: 1 },
    "PATCH /v1/time-blocks/:id/occurrence": {
      startAt: at("12:00"),
      endAt: at("13:00"),
      reason: "invadido",
    },
    "PATCH /v1/block-series/:id/from-date": {
      fromDate: isoDay(10),
      rule: { startTime: "18:00", endTime: "18:30" },
    },
    "PATCH /v1/charges/:id": { amount: 1 },
    "POST /v1/charges/:id/payments": { amount: 1 },
    "POST /v1/loyalty/customers/:id/adjustments": {
      quantity: 1,
      reason: "invadido",
      requestKey: "invadido-1234",
    },
    "POST /v1/loyalty/stamps/:id/cancel": { reason: "invadido" },
    "PUT /v1/loyalty/referrals/:id/referrer": { referrerId: ids.guardian },
    "PUT /v1/loyalty/customers/:id/participation": { participates: false },
    "POST /v1/loyalty/customers/:id/area-link": { rotate: true },
    "POST /v1/loyalty/referrals/:id/referrer": { referrerId: ids.guardian },
    "POST /v1/loyalty/rewards/:id/use": { appointmentId: ids.appointment },
    "POST /v1/charges/:id/message": { text: "invadido" },
    "POST /v1/conversations/:id/messages": { text: "invadido" },
    "PUT /v1/conversations/:id/category": { category: "PERSONAL" },
    "PUT /v1/conversations/:id/ignore": { ignored: true },
    "PATCH /v1/customers/:id": { name: "invadido" },
    "PUT /v1/customers/:id/primary-guardian": {
      guardianCustomerId: ids.guardian,
    },
    "POST /v1/customers/:id/notes": { body: "invadido" },
    "PATCH /v1/customers/:id/notes/:childId": { aiAuthorized: true },
    "POST /v1/customers/:id/tags": { label: "invadido" },
    "PATCH /v1/customers/:id/tags/:childId": { aiAuthorized: true },
    "POST /v1/customers/:id/memory": { kind: "OBSERVATION", value: "invadido" },
    "PATCH /v1/customers/:id/memory/:memoryId": { aiAllowed: true },
    "PUT /v1/customers/:id/return-messages": { blocked: true },
    "PUT /v1/knowledge/documents/:id": {
      title: "invadido",
      chunks: [{ content: "invadido" }],
    },
    "PATCH /v1/services/:id": {
      name: "invadido",
      durationMinutes: 30,
      priceType: "FIXED",
      price: 1,
      active: true,
    },
    "PUT /v1/services/:id/ai-instruction": { content: "invadido" },
    "POST /v1/owner-questions/:id/answer": { answer: "NO", text: "invadido" },
    "POST /v1/calendar/imports/:sessionId/categories/:category/selection": {
      selected: true,
    },
    "POST /v1/calendar/imports/:sessionId/items/:itemId/decision": {
      decision: "EXCLUDE",
    },
    "POST /v1/calendar/imports/:sessionId/execute": { previewVersion: 1 },
  };
  return bodies[key] ?? {};
}

async function attackById(bff, a, b, ids) {
  const routes = routesOf(bff).filter(
    ({ route, access }) =>
      access === "TENANT" &&
      route.includes(":") &&
      !route.includes("/postal-code/"),
  );
  const secrets = secretsOf(b, ids);
  const leaks = [];
  const reached = [];
  const told = [];
  const unproven = [];
  for (const { method, route, key } of routes) {
    const missingExample = [];
    const fill = (pick) =>
      route.replace(/:(\w+)/gu, (_, parameter) => {
        const value = pick(parameter);
        if (!value) missingExample.push(parameter);
        return value;
      });
    const real = fill((parameter) => victimId(route, parameter, ids));
    const missing = fill((parameter) =>
      ["action", "category"].includes(parameter)
        ? victimId(route, parameter, ids)
        : MISSING_ID,
    );
    if (missingExample.length) {
      unproven.push(`${key}: sem exemplo de ${missingExample.join()}`);
      continue;
    }
    const body =
      method === "GET" || method === "DELETE" ? undefined : validBody(key, ids);
    const attempt = await a.request(method, real, body);
    const control = await a.request(method, missing, body);
    const shown = attempt.text.replaceAll(real, "");
    if (secrets.some((secret) => shown.includes(secret))) {
      leaks.push(`${key} ${attempt.status} ${shown.slice(0, 200)}`);
    }
    if (EMPTY_SUCCESS.has(key)) continue;
    if (attempt.status < 300) reached.push(`${key} ${attempt.status}`);
    // 400 é a forma do corpo: a posse nem chegou a ser conferida.
    if (attempt.status === 400) {
      unproven.push(`${key} 400 ${attempt.text.slice(0, 200)}`);
    }
    if (
      attempt.status !== control.status ||
      refusal(attempt) !== refusal(control)
    ) {
      told.push(`${key} ${refusal(attempt)} x ${refusal(control)}`);
    }
  }
  check(
    `em ${routes.length} rotas com ID do outro negócio, nada dele aparece`,
    !leaks.length,
    leaks.join("\n         "),
  );
  check(
    "nenhuma delas tem sucesso",
    !reached.length,
    reached.join("\n         "),
  );
  check(
    "a recusa é a mesma de um ID que não existe",
    !told.length,
    told.join("\n         "),
  );
  check(
    "toda rota chegou à conferência de posse",
    !unproven.length,
    unproven.join("\n         "),
  );
}

function refusal({ status, json }) {
  const { code, message, details } = json?.error ?? {};
  return JSON.stringify([status, code, message, details?.upstreamCode]);
}

function secretsOf(b, ids) {
  return [
    b.tenantId,
    b.userId,
    b.email,
    "-do-b",
    "Negocio-b",
    "Servico-b",
    ...Object.values(ids),
  ];
}

async function attackLists(bff, a, b, ids) {
  const routes = routesOf(bff).filter(
    ({ method, route, access }) =>
      method === "GET" && access === "TENANT" && !route.includes(":"),
  );
  const secrets = secretsOf(b, ids);
  const query = new URLSearchParams({
    tenantId: b.tenantId,
    tenant_id: b.tenantId,
    userId: b.userId,
    customerId: ids.customer,
    appointmentId: ids.appointment,
    serviceId: ids.service,
    serviceIds: ids.service,
    ids: ids.appointment,
    startDate: isoDay(0),
    endDate: isoDay(30),
    from: isoDay(0),
    to: isoDay(30),
    kind: "WINBACK",
  });
  const leaks = [];
  for (const { route, key } of routes) {
    for (const suffix of ["", `?${query}`]) {
      const { status, json } = await a.request(
        "GET",
        route + suffix,
        undefined,
        {
          "x-tenant-id": b.tenantId,
          "x-user-id": b.userId,
        },
      );
      const shown = JSON.stringify(json?.data ?? json?.error ?? null);
      const found = secrets.filter((secret) => shown.includes(secret));
      if (found.length) leaks.push(`${key} ${status} ${found.join()}`);
    }
  }
  check(
    `em ${routes.length} listas com o outro negócio na query e nos cabeçalhos, nada dele aparece`,
    !leaks.length,
    leaks.join("\n         "),
  );
}

async function attackReferences(a, ids) {
  const day = isoDay(6);
  const {
    items: [service],
  } = await expectStatus(a.request("GET", "/v1/services"), 200, "services");
  const own = await expectStatus(
    a.request("POST", "/v1/customers", {
      name: "Cliente-do-a",
      phone: "11987650099",
    }),
    201,
    "own customer",
  );
  const slot = { date: day, startTime: "10:00" };
  const attempts = [
    [
      "marcar para cliente do outro",
      "POST",
      "/v1/appointments",
      { ...slot, serviceIds: [service.id], customerId: ids.customer },
    ],
    [
      "marcar serviço do outro",
      "POST",
      "/v1/appointments",
      { ...slot, serviceIds: [ids.service], customerId: own.id },
    ],
    [
      "marcar com a reserva do outro",
      "POST",
      "/v1/appointments",
      {
        ...slot,
        serviceIds: [service.id],
        customerId: own.id,
        holdId: ids.hold,
      },
    ],
    [
      "reservar para cliente do outro",
      "POST",
      "/v1/holds",
      { ...slot, serviceIds: [service.id], customerId: ids.customer },
    ],
    [
      "cobrar cliente do outro",
      "POST",
      "/v1/charges",
      { customerId: ids.customer, amount: 10 },
    ],
    [
      "cobrar atendimento do outro",
      "POST",
      "/v1/charges",
      { appointmentId: ids.appointment, amount: 10 },
    ],
    [
      "responsável do outro negócio",
      "PUT",
      `/v1/customers/${own.id}/primary-guardian`,
      { guardianCustomerId: ids.guardian },
    ],
    [
      "inativar cliente do outro",
      "POST",
      "/v1/customers/deactivate",
      { customerIds: [ids.customer] },
    ],
    [
      "indicação com cliente do outro",
      "POST",
      "/v1/loyalty/referrals",
      { friendCustomerId: ids.customer, referrerId: own.id },
    ],
    [
      "instrução para serviço do outro",
      "POST",
      "/v1/knowledge/documents",
      {
        type: "GUIDANCE",
        serviceId: ids.service,
        title: "invadido",
        chunks: [{ content: "invadido" }],
      },
    ],
    [
      "série com reserva do outro",
      "POST",
      "/v1/appointments/series/confirm",
      {
        occurrences: [{ holdId: ids.hold }],
        serviceIds: [service.id],
        intervalDays: 7,
        customerId: own.id,
      },
    ],
  ];
  const accepted = [];
  const unproven = [];
  for (const [label, method, route, body] of attempts) {
    const { status, text } = await a.request(method, route, body);
    if (status < 300)
      accepted.push(`${label}: ${status} ${text.slice(0, 200)}`);
    if (text.includes("Invalid request body"))
      unproven.push(`${label} ${text}`);
  }
  check(
    `${attempts.length} escritas com vínculo cruzado são recusadas`,
    !accepted.length,
    accepted.join("\n         "),
  );
  check("e nenhuma por corpo malformado", !unproven.length, unproven);

  // A logo não tem id na rota: só a sessão diz de quem ela é.
  const logos = [
    (await a.request("GET", "/v1/loyalty/logo")).text,
    (await a.request("DELETE", "/v1/loyalty/logo")).text,
  ];
  check(
    "a logo do outro negócio não é lida nem tirada",
    logos.every((text) => text.includes('"logo":null')),
    logos,
  );
  const look = (await a.request("GET", "/v1/loyalty/appearance")).text;
  check("nem o visual do cartão dele", !look.includes("Cartao-do-b"), look);

  // `tenantId` no corpo é ignorado: o registro nasce no negócio da sessão.
  const forged = await expectStatus(
    a.request("POST", "/v1/customers", {
      name: "Forjado-pelo-a",
      phone: "11987650098",
      tenantId: ids.tenantId,
      userId: ids.userId,
      role: "ADMIN",
    }),
    201,
    "forged tenant",
  ).catch((error) => String(error));
  check(
    "negócio e papel no corpo não mudam o dono do registro",
    typeof forged === "string"
      ? forged.includes("got 400")
      : (await a.request("GET", `/v1/customers/${forged.id}`)).status === 200,
    JSON.stringify(forged),
  );
}

/** O Prisma junta leituras do mesmo instante: cada negócio recebe só a sua. */
async function attackConcurrently(a, b) {
  const wrong = [];
  await Promise.all(
    Array.from({ length: 60 }, async (_, index) => {
      const [client, other] = index % 2 ? [a, b] : [b, a];
      const route = ["/v1/settings", "/v1/auth/session", "/v1/services"][
        index % 3
      ];
      const { status, text } = await client.request("GET", route);
      if (
        status !== 200 ||
        !text.includes(`-${client.name}`) ||
        text.includes(`Negocio-${other.name}`) ||
        text.includes(`Servico-${other.name}`)
      ) {
        wrong.push(
          `${route} como ${client.name}: ${status} ${text.slice(0, 120)}`,
        );
      }
    }),
  );
  check(
    "60 leituras simultâneas dos dois negócios não se misturam",
    !wrong.length,
    wrong.join("\n         "),
  );

  // No mesmo instante, dentro do processo: é aqui que o Prisma juntaria as duas.
  const [{ withDbScope }, { getPrisma }] = await Promise.all(
    ["db-scope.ts", "prisma.ts"].map(
      (file) =>
        import(pathToFileURL(path.join(root, "apps/bff/src/lib", file)).href),
    ),
  );
  const names = await Promise.all(
    [a, b, a, b].map(({ tenantId }) =>
      withDbScope(tenantId, async () => {
        const profile = await getPrisma().businessProfile.findUnique({
          where: { tenantId },
          select: { businessName: true },
        });
        return profile?.businessName ?? "nada";
      }),
    ),
  );
  check(
    "consultas juntadas pelo Prisma rodam cada uma no próprio negócio",
    names.join() === "Negocio-a,Negocio-b,Negocio-a,Negocio-b",
    names.join(),
  );
}

/** Os serviços internos exigem a credencial em qualquer forma da URL. */
async function attackInternalRoutes(ports, b) {
  const open = [];
  for (const [service, routes] of [
    [
      "ai",
      [
        "conversations",
        "ai-tenant-config",
        "platform/usage",
        "platform/health",
      ],
    ],
    ["scheduling", ["appointments", "customers", "platform/usage", "calendar"]],
  ]) {
    for (const route of routes) {
      for (const target of [
        `/internal/${route}`,
        `/%69nternal/${route}`,
        `http://interno.local/internal/${route}`,
      ]) {
        const status = await rawGet(ports[service], target, {
          "x-tenant-id": b.tenantId,
          "x-user-id": b.userId,
          "x-request-id": "isolation",
        });
        if (status !== 401 && status !== 404) {
          open.push(`${service} ${target} ${status}`);
        }
      }
    }
  }
  check(
    "rota interna não abre sem credencial, nem com a URL codificada",
    !open.length,
    open.join("\n         "),
  );
}

/** Linha de requisição crua: `fetch` normalizaria a URL antes de enviar. */
function rawGet(port, target, headers) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, "127.0.0.1", () => {
      socket.write(
        [
          `GET ${target} HTTP/1.1`,
          "Host: interno.local",
          "Connection: close",
          ...Object.entries(headers).map((pair) => pair.join(": ")),
          "",
          "",
        ].join("\r\n"),
      );
    });
    let received = "";
    socket.on("data", (chunk) => (received += chunk));
    socket.on("error", reject);
    socket.on("end", () => resolve(Number(received.split(" ")[1])));
  });
}

/** Tabelas com dado de negócio: `tenantId`, e o próprio `Tenant`. */
async function tenantTables(client) {
  const { rows } = await client.query(
    `SELECT c.relname AS name, a.attname AS "column",
            c.relrowsecurity AND c.relforcerowsecurity AS forced
     FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid
     WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace
       AND NOT a.attisdropped
       AND (a.attname = 'tenantId' OR (c.relname = 'Tenant' AND a.attname = 'id'))
     ORDER BY 1`,
  );
  return rows;
}

async function attackDatabase(databases, a, b) {
  const unprotected = [];
  const visible = [];
  const written = [];
  let tables = 0;
  for (const [, key] of SERVICES) {
    const client = new Client({ connectionString: databases[key].app });
    await client.connect();
    const scope = (value) =>
      client.query("SELECT set_config('app.tenant_id', $1, false)", [value]);
    for (const { name, column, forced } of await tenantTables(client)) {
      tables += 1;
      if (!forced) unprotected.push(`${key}.${name}`);
      const count = async (where, values) =>
        (
          await client.query(
            `SELECT count(*)::int AS total FROM "${name}" ${where}`,
            values,
          )
        ).rows[0].total;

      await client.query("RESET app.tenant_id");
      if (await count("", [])) visible.push(`${key}.${name} sem contexto`);
      await scope(a.tenantId);
      if (await count(`WHERE "${column}" <> $1`, [a.tenantId])) {
        visible.push(`${key}.${name} de outro negócio`);
      }
      const removed = await client.query(
        `DELETE FROM "${name}" WHERE "${column}" = $1`,
        [b.tenantId],
      );
      if (removed.rowCount) written.push(`${key}.${name} apagou`);
      // Criar linha em nome do outro negócio: o WITH CHECK recusa antes de
      // qualquer outra regra da tabela.
      await client.query("BEGIN");
      const created = await insertRow(client, name, {
        [column]: b.tenantId,
      }).then(
        () => "aceito",
        (error) => error.message,
      );
      await client.query("ROLLBACK");
      if (!/row-level security/u.test(created)) {
        written.push(`${key}.${name}: ${created}`);
      }
    }
    await client.end();
  }
  check(
    `as ${tables} tabelas de negócio têm RLS obrigatório`,
    tables > 0 && !unprotected.length,
    unprotected.join(", "),
  );
  check(
    "o banco não mostra linha sem contexto nem de outro negócio",
    !visible.length,
    visible.join(", "),
  );
  check(
    "o banco recusa apagar e gravar no outro negócio, em todas elas",
    !written.length,
    written.join("; "),
  );
}

async function snapshot(direct, tenantId) {
  const result = {};
  for (const [key, client] of Object.entries(direct)) {
    for (const { name, column } of await tenantTables(client)) {
      const { rows } = await client.query(
        `SELECT count(*)::int AS total,
                coalesce(md5(string_agg(md5(t::text), '' ORDER BY md5(t::text))), '') AS hash
         FROM "${name}" t WHERE t."${column}" = $1`,
        [tenantId],
      );
      result[`${key}.${name}`] = `${rows[0].total}:${rows[0].hash}`;
    }
  }
  return result;
}

async function administratorStillSeesAll(baseUrl, a, b) {
  const { createAccessLink } = await import(
    pathToFileURL(path.join(root, "apps/bff/src/modules/admin/session.ts")).href
  );
  const link = await createAccessLink(ADMIN_EMAIL);
  const admin = browser(baseUrl, ADMIN_ORIGIN);
  await expectStatus(
    admin.request("POST", "/v1/admin/auth/set-password", {
      token: new URL(link).hash.slice(1),
      password: PASSWORD,
    }),
    200,
    "admin password",
  );
  const users = await expectStatus(
    admin.request("GET", "/v1/admin/users?range=30d"),
    200,
    "admin users",
  );
  const emails = JSON.stringify(users);
  check(
    "o administrador vê os usuários dos dois negócios",
    emails.includes(a.email) && emails.includes(b.email),
    emails,
  );
  const reports = [];
  for (const route of [
    "/v1/admin/overview?range=30d",
    "/v1/admin/ai-usage?range=30d",
    "/v1/admin/health?range=1d",
    "/v1/admin/whatsapp?range=30d",
    "/v1/admin/actions?range=30d",
    `/v1/admin/users/${a.userId}?range=30d`,
    `/v1/admin/users/${b.userId}?range=30d`,
  ]) {
    const { status } = await admin.request("GET", route);
    if (status !== 200) reports.push(`${route} ${status}`);
  }
  check("e abre todos os relatórios", !reports.length, reports.join(", "));

  const suspended = await admin.request(
    "POST",
    `/v1/admin/users/${b.userId}/suspend`,
    { reason: "Ensaio de isolamento" },
  );
  const blocked = await b.request("GET", "/v1/auth/session");
  const untouched = await a.request("GET", "/v1/auth/session");
  const reactivated = await admin.request(
    "POST",
    `/v1/admin/users/${b.userId}/reactivate`,
    {},
  );
  check(
    "inativa e reativa um usuário sem tocar no outro",
    suspended.status === 200 &&
      blocked.status === 401 &&
      untouched.status === 200 &&
      reactivated.status === 200,
    [suspended, blocked, untouched, reactivated]
      .map(({ status }) => status)
      .join(),
  );
}

export function isoDay(offset) {
  return new Date(Date.now() - 3 * 3_600_000 + offset * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

if (process.argv.includes("--run") && isMain(import.meta.url)) {
  run().then(
    (code) => process.exit(code),
    (error) => {
      console.error(`${NAME} FAILED — ${error?.stack ?? error}`);
      process.exit(1);
    },
  );
} else if (isMain(import.meta.url)) {
  process.exit(main());
}
