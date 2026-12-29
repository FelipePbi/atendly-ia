#!/usr/bin/env node

// Simulação da Fidelidade (D-247, D-248), ponta a ponta e sem rede.
//
// Sobe os três serviços reais em loopback, com bancos descartáveis cujo dono
// não é superusuário, e percorre os cenários pelas rotas do produto: a
// administração libera, a profissional monta e atende, a cliente abre a página
// e recebe mensagem. O WhatsApp é falso e guarda o que sairia.
//
//   node scripts/loyalty-simulation.mjs                 cenários de regra
//   node scripts/loyalty-simulation.mjs --conversa      conversas com o modelo
//                                                       local do Ollama (grátis)
//   node scripts/loyalty-simulation.mjs --tela          monta os dados e deixa
//                                                       os serviços no ar, para
//                                                       abrir app e admin
//
// Precisa de `BFF_TEST_DATABASE_URL` num PostgreSQL descartável em loopback.
// Sem pgvector, a tabela de conhecimento da IA usa texto: a busca no
// conhecimento não faz parte desta simulação.
//
// O passado é gravado direto no banco (visita de meses atrás não se cria pela
// tela); todo o resto passa pela API pública ou pelos trabalhos de fundo.

import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  ADMIN_EMAIL,
  ADMIN_ORIGIN,
  APP_ORIGIN,
  browser,
  createBusiness,
  expectStatus,
  isoDay,
  PASSWORD,
  prepareDatabases,
  startDoubles,
  startServices,
  WEBHOOK_TOKEN,
} from "./tenant-isolation-rehearsal.mjs";
import { resolveIntegrationTarget } from "./validate-integration.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const requireFrom = (app) =>
  createRequire(path.join(root, "apps", app, "package.json"));
const { Client } = requireFrom("bff")("pg");
const source = (file) => import(pathToFileURL(path.join(root, "apps", file)).href);
const TALK = process.argv.includes("--conversa");
const SERVE = process.argv.includes("--tela");
const MODEL = process.env.SIM_MODEL ?? "qwen3.5:4b";
const DAY = 86_400_000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const results = [];
let group = "";
async function scenario(name, work) {
  const started = Date.now();
  try {
    const note = await work();
    results.push({ group, name, ok: true, note: typeof note === "string" ? note : "" });
  } catch (error) {
    results.push({ group, name, ok: false, note: String(error?.message ?? error).slice(0, 700) });
  }
  const last = results.at(-1);
  console.log(
    `${last.ok ? "ok    " : "FALHOU"} ${group}: ${name} (${Date.now() - started} ms)${last.note ? `\n         ${last.note}` : ""}`,
  );
}
function equal(actual, expected, label = "valor") {
  const [left, right] = [JSON.stringify(actual), JSON.stringify(expected)];
  if (left !== right) throw new Error(`${label}: esperado ${right}, veio ${left}`);
}
function ensure(condition, message) {
  if (!condition) throw new Error(message);
}
async function until(read, label, ms = 20_000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await read();
    if (value) return value;
    if (Date.now() > end) throw new Error(`não aconteceu a tempo: ${label}`);
    await sleep(150);
  }
}

/** Migrações da IA sem pgvector: a coluna de busca vira texto. */
async function migrateAi(url) {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("SELECT set_config('app.tenant_id', '*', false)");
    const folder = path.join(root, "apps/ai-orchestrator/prisma/migrations");
    for (const name of readdirSync(folder).sort()) {
      if (!/^\d/u.test(name)) continue;
      const sql = readFileSync(path.join(folder, name, "migration.sql"), "utf8")
        .replace(/CREATE EXTENSION IF NOT EXISTS vector;/gu, "")
        .replace(/vector\(1536\)/gu, "TEXT");
      await client.query(sql);
    }
  } finally {
    await client.end();
  }
}

async function run() {
  const hasVector = await vectorAvailable();
  const databases = await prepareDatabases(hasVector ? {} : { migrateAi });
  const doubles = await startDoubles();
  const { apps, baseUrl } = await startServices(databases, doubles, {
    NOTIFICATION_DELIVERY_ENABLED: "true",
    NOTIFICATION_DELIVERY_POLL_INTERVAL_MS: "300",
    RETURN_DELIVERY_ENABLED: "true",
    RETURN_DELIVERY_POLL_INTERVAL_MS: "300",
    APP_PUBLIC_URL: SERVE ? APP_ORIGIN : "https://app.simulacao",
    ...(TALK
      ? {
          AI_MODEL_PROVIDER: "ollama",
          OLLAMA_MODEL: MODEL,
          OLLAMA_BASE_URL: process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434",
        }
      : {}),
  });
  const direct = {};
  for (const key of ["scheduling", "ai", "bff"]) {
    direct[key] = new Client({ connectionString: databases[key].owner });
    await direct[key].connect();
  }
  try {
    const world = await prepareWorld({ baseUrl, direct, doubles });
    if (SERVE) await serve(world);
    else if (TALK) await conversations(world);
    else await rules(world);
  } finally {
    for (const client of Object.values(direct)) await client.end();
    for (const app of apps.reverse()) await app.close();
    doubles.close();
  }
  return report();
}

async function vectorAvailable() {
  const client = new Client({ connectionString: process.env.BFF_TEST_DATABASE_URL });
  await client.connect();
  const { rowCount } = await client.query(
    "SELECT 1 FROM pg_available_extensions WHERE name = 'vector'",
  );
  await client.end();
  return rowCount > 0;
}

// --- preparo ---------------------------------------------------------------

async function prepareWorld({ baseUrl, direct, doubles }) {
  const pro = await createBusiness(baseUrl, direct, "bella");
  const neighbor = await createBusiness(baseUrl, direct, "vizinha");
  const { createAccessLink } = await source("bff/src/modules/admin/session.ts");
  const admin = browser(baseUrl, ADMIN_ORIGIN);
  await expectStatus(
    admin.request("POST", "/v1/admin/auth/set-password", {
      token: new URL(await createAccessLink(ADMIN_EMAIL)).hash.slice(1),
      password: PASSWORD,
    }),
    200,
    "admin",
  );
  for (const { tenantId } of [pro, neighbor]) {
    // O teste de ativação depende do número oficial: aqui a IA já nasce ligada.
    await direct.ai.query('UPDATE "AiTenantConfig" SET "enabled" = true WHERE "tenantId" = $1', [tenantId]);
    await direct.bff.query('UPDATE "AiSettings" SET "enabled" = true WHERE "tenantId" = $1', [tenantId]);
  }
  const { getPrisma } = await source("scheduling-service/src/infrastructure/database/prisma.ts");
  const { withDbScope } = await source("scheduling-service/src/shared/db-scope.ts");
  const { runLoyaltySweep } = await source("scheduling-service/src/modules/loyalty/loyalty-ledger.ts");
  const schedule = getPrisma();

  let phone = 0;
  const call = async (who, method, route, body, status) => {
    const answer = await who.request(method, route, body);
    if (status !== undefined && answer.status !== status) {
      throw new Error(`${method} ${route}: esperado ${status}, veio ${answer.status} ${answer.text.slice(0, 300)}`);
    }
    return status === undefined ? answer : answer.data;
  };
  const world = {
    admin,
    baseUrl,
    call,
    direct,
    doubles,
    neighbor,
    pro,
    api: (method, route, body, status = method === "POST" ? undefined : 200) =>
      call(pro, method, route, body, status),
    /** POST que tem de dar certo, com 200 ou 201. */
    post: async (route, body) => {
      const answer = await pro.request("POST", route, body);
      ensure([200, 201].includes(answer.status), `POST ${route}: ${answer.status} ${answer.text.slice(0, 300)}`);
      return answer.data;
    },
    flag: async (accounts, enabled) =>
      call(admin, "POST", "/v1/admin/features/LOYALTY", { userIds: accounts.map((item) => item.userId), enabled }, 200),
    customer: async (name) => {
      phone += 1;
      const digits = `11987${String(100_000 + phone)}`;
      const row = await world.post("/v1/customers", { name, phone: digits });
      return { ...row, wa: `55${digits}` };
    },
    dependent: async (name, guardian, own = false) => {
      const row = own
        ? await world.customer(name)
        : await world.post("/v1/customers", { name, phone: `11986${String(100_000 + (phone += 1))}` });
      await call(pro, "PUT", `/v1/customers/${row.id}/primary-guardian`, { guardianCustomerId: guardian.id, confirmedBy: "PROFESSIONAL" }, 200);
      return row;
    },
    /** Visita gravada no passado (dias atrás) ou no futuro (negativo). */
    visit: (customer, daysAgo, { services = [world.lash], status, hour = 18, events = [] } = {}) =>
      withDbScope(pro.tenantId, async () => {
        const startAt = new Date(Date.now() - daysAgo * DAY);
        startAt.setUTCHours(hour, 0, 0, 0);
        const row = await schedule.appointment.create({
          data: {
            tenantId: pro.tenantId,
            customerId: customer.id,
            source: "USER",
            startAt,
            endAt: new Date(startAt.getTime() + 3_600_000),
            status: status ?? (daysAgo > 0 ? "COMPLETED" : "CONFIRMED"),
            createdBy: pro.userId,
            items: {
              create: services.map((service) => ({
                service: { connect: { tenantId_id: { tenantId: pro.tenantId, id: service.id } } },
                serviceNameSnapshot: service.name,
                durationMinutesSnapshot: 60,
                priceTypeSnapshot: "FIXED",
                priceSnapshot: service.price,
              })),
            },
            events: {
              create: events.map((event) => ({ type: "RESCHEDULED", ...event })),
            },
          },
        });
        return row.id;
      }),
    sweep: () =>
      withDbScope("*", () =>
        runLoyaltySweep(schedule, {
          onError: (error) => {
            throw error;
          },
        }),
      ),
    /** Regra vigente, ligada há `since` dias. */
    program: async (extra = {}, since = 400) => {
      const saved = await call(
        pro,
        "PUT",
        "/v1/loyalty/program",
        {
          stampsRequired: 10,
          reward: { kind: "SERVICE", serviceId: world.spa.id },
          eligibleServiceIds: [],
          onTimeBonus: 1,
          expiryNoticeDays: 30,
          rewardValidDays: 90,
          reminderLine: true,
          cardColor: "#8e5a86",
          ...extra,
        },
        200,
      );
      await direct.scheduling.query(
        `UPDATE "LoyaltyProgram" SET "activatedAt" = now() - make_interval(days => $2) WHERE "tenantId" = $1 AND "endedAt" IS NULL`,
        [pro.tenantId, since],
      );
      return saved;
    },
    loyalty: (customer) => call(pro, "GET", `/v1/loyalty/customers/${customer.id}`, undefined, 200),
    stamps: async (customer) => (await world.loyalty(customer)).card?.stamps ?? null,
    link: async (customer, rotate = false) =>
      new URL((await world.post(`/v1/loyalty/customers/${customer.id}/area-link`, { rotate })).url).hash.slice(1),
    area: (token) => browser(baseUrl).request("POST", "/v1/customer-area", { token }),
    /** Quatro visitas atrasadas numa meta de 4: um prêmio. */
    reward: async (customer, daysAgo = [200, 150, 100, 50]) => {
      for (const day of daysAgo) await world.visit(customer, day);
      await world.sweep();
      const { rewards } = await world.loyalty(customer);
      ensure(rewards.length === 1, `esperava 1 prêmio, veio ${rewards.length}`);
      return rewards[0];
    },
    sentTo: (wa) => doubles.sent.filter((item) => item.to.includes(wa.slice(-8))),
  };
  const service = async (name, price, days = null, extra = {}) =>
    world.post("/v1/services", {
      name,
      durationMinutes: 60,
      priceType: "FIXED",
      price,
      colorToken: "ROSE",
      ...(days ? { recurrenceIntervalDays: days } : {}),
      ...extra,
    });
  world.lash = await service("Extensão de cílios", 90, 21);
  world.spa = await service("Hidratação", 60);
  world.brow = await service("Sobrancelha", 40);
  world.wax = await service("Depilação íntima", 70, null, { discreet: true });
  return world;
}

// --- regras ----------------------------------------------------------------

async function rules(world) {
  const { api, area, call, customer, link, loyalty, neighbor, post, pro, program, stamps, sweep, visit } = world;
  const code = async (method, route, body) => {
    const answer = await pro.request(method, route, body);
    return answer.json?.error?.details?.upstreamCode ?? answer.status;
  };

  group = "Função por conta";
  await scenario("sem a função, nada existe para a profissional", async () => {
    equal((await api("GET", "/v1/features")).enabled, []);
    equal((await pro.request("GET", "/v1/loyalty/overview")).status, 404);
    equal((await pro.request("PUT", "/v1/loyalty/program", {})).status, 404);
  });
  await scenario("ligar para uma conta não liga para a vizinha, e avisa só ela", async () => {
    equal((await world.flag([pro], true)).changed, [pro.userId]);
    equal((await api("GET", "/v1/features")).enabled, ["LOYALTY"]);
    equal((await call(neighbor, "GET", "/v1/features", undefined, 200)).enabled, []);
    const notices = async (who) =>
      (await call(who, "GET", "/v1/notifications", undefined, 200)).items.filter((item) => item.kind.startsWith("FEATURE_")).map((item) => item.kind);
    equal(await notices(pro), ["FEATURE_ENABLED"]);
    equal(await notices(neighbor), []);
  });

  group = "Montagem";
  await scenario("sem cartão montado, a tela abre vazia", async () => {
    const overview = await api("GET", "/v1/loyalty/overview");
    equal([overview.program, overview.cards, overview.rewards], [null, [], []]);
  });
  await scenario("recusa meta baixa demais, prêmio de R$ 0 e serviço de outra conta", async () => {
    const base = { stampsRequired: 10, eligibleServiceIds: [], onTimeBonus: 1, expiryNoticeDays: 30, rewardValidDays: 90, reminderLine: true, cardColor: "#8e5a86" };
    const [other] = (await call(neighbor, "GET", "/v1/services", undefined, 200)).items;
    for (const [change, status] of [
      [{ stampsRequired: 2, reward: { kind: "DISCOUNT", amount: 20 } }, 400],
      [{ reward: { kind: "DISCOUNT", amount: 0 } }, 400],
      [{ reward: { kind: "SERVICE", serviceId: other.id } }, 404],
    ]) equal((await pro.request("PUT", "/v1/loyalty/program", { ...base, ...change })).status, status);
  });
  await scenario("salva o cartão e salvar igual não cria regra nova", async () => {
    const first = await program();
    equal((await program()).id, first.id);
  });

  group = "Selos";
  await scenario("1 por visita, e 2 quando volta no prazo", async () => {
    const ana = await customer("Ana Pontual");
    await visit(ana, 60);
    await visit(ana, 40);
    await visit(ana, 5);
    await sweep();
    equal(await stamps(ana), 1 + 2 + 1);
  });
  await scenario("7 dias depois do prazo ainda conta; 8, não", async () => {
    const [seven, eight] = [await customer("Sete Dias"), await customer("Oito Dias")];
    for (const [who, gap] of [[seven, 28], [eight, 29]]) {
      await visit(who, 10 + gap);
      await visit(who, 10);
    }
    await sweep();
    equal([await stamps(seven), await stamps(eight)], [3, 2]);
  });
  await scenario("profissional adiou: vale a data original; cliente adiou: não", async () => {
    const day = (ago) => new Date(Date.now() - ago * DAY).toISOString().slice(0, 10);
    const [byOwner, byCustomer] = [await customer("Adiada"), await customer("Adiou")];
    for (const [who, origin] of [[byOwner, "USER"], [byCustomer, "AI"]]) {
      await visit(who, 60);
      await visit(who, 20, { events: [{ source: origin, before: { date: day(39) }, after: { date: day(20) } }] });
    }
    await sweep();
    equal([await stamps(byOwner), await stamps(byCustomer)], [3, 2]);
  });
  await scenario("duas visitas no mesmo dia valem 1; mãe e filho, 2 no cartão dela", async () => {
    const mom = await customer("Mãe Dupla");
    const kid = await world.dependent("Filho Dupla", mom);
    await visit(mom, 10, { hour: 13 });
    await visit(mom, 10, { hour: 18 });
    await visit(kid, 10);
    await sweep();
    equal(await stamps(mom), 2);
    const seen = await loyalty(kid);
    equal([seen.isDependent, seen.holderId === mom.id], [true, true]);
  });
  await scenario("a visita de hoje só vira selo depois que o dia termina", async () => {
    const eva = await customer("Eva Hoje");
    const id = await visit(eva, 0, { status: "COMPLETED", hour: 15 });
    await sweep();
    equal(await stamps(eva), null);
    await world.direct.scheduling.query(`UPDATE "Appointment" SET "startAt" = "startAt" - interval '1 day', "endAt" = "endAt" - interval '1 day' WHERE "id" = $1`, [id]);
    await sweep();
    equal(await stamps(eva), 1);
  });
  await scenario("cancelada e falta não dão selo; falta marcada depois tira", async () => {
    const lia = await customer("Lia Falta");
    await visit(lia, 30, { status: "CANCELLED" });
    await visit(lia, 25, { status: "NO_SHOW" });
    const came = await visit(lia, 5);
    await sweep();
    equal(await stamps(lia), 1);
    await post(`/v1/appointments/${came}/no-show`, {});
    equal(await stamps(lia), 0);
  });
  await scenario("serviço que não conta não dá selo", async () => {
    await program({ eligibleServiceIds: [world.lash.id] });
    const nina = await customer("Nina Sobrancelha");
    await visit(nina, 20);
    await visit(nina, 10, { services: [world.brow] });
    await sweep();
    equal(await stamps(nina), 1);
    await program();
  });
  await scenario("quem já era cliente começa com até 2; cliente nova, do zero", async () => {
    await program({}, 30);
    const [old, once] = [await customer("Cliente Antiga"), await customer("Cliente Recente")];
    for (const day of [300, 200, 100]) await visit(old, day);
    await visit(once, 100);
    for (const who of [old, once]) await visit(who, 3);
    await sweep();
    equal([await stamps(old), await stamps(once)], [3, 2]);
    await program();
  });
  await scenario("duas varreduras ao mesmo tempo não duplicam selo", async () => {
    const gil = await customer("Gil Corrida");
    await visit(gil, 9);
    await Promise.all([sweep(), sweep(), sweep()]);
    equal(await stamps(gil), 1);
  });
  await scenario("correção à mão exige motivo, cabe no cartão e fica no histórico", async () => {
    const bia = await customer("Bia Correção");
    equal((await pro.request("POST", `/v1/loyalty/customers/${bia.id}/adjustments`, { quantity: 2, reason: " " })).status, 400);
    const after = await post(`/v1/loyalty/customers/${bia.id}/adjustments`, { quantity: 2, reason: "Tinha cartão de papel" });
    equal([after.card.stamps, after.entries[0].reason], [2, "Tinha cartão de papel"]);
    equal(await code("POST", `/v1/loyalty/customers/${bia.id}/adjustments`, { quantity: -3, reason: "x" }), "LOYALTY_ADJUSTMENT_OUT_OF_RANGE");
  });
  await scenario("12 meses sem visita: os selos vencem", async () => {
    const old = await customer("Sumida");
    await visit(old, 380);
    await sweep();
    // O cartão nasceu agora, na varredura: na vida real ele teria a idade da visita.
    await world.direct.scheduling.query(`UPDATE "LoyaltyCard" SET "openedAt" = now() - interval '380 days' WHERE "customerId" = $1`, [old.id]);
    await sweep();
    equal(await stamps(old), null);
  });

  group = "Prêmio";
  await program({ stampsRequired: 4, onTimeBonus: 0 });
  await scenario("completar libera o prêmio, e o próximo cartão começa do zero", async () => {
    const ana = await customer("Ana Prêmio");
    const reward = await world.reward(ana);
    equal([reward.name, reward.state], ["Hidratação", "AVAILABLE"]);
    await visit(ana, 5);
    await sweep();
    equal(await stamps(ana), 1);
  });
  await scenario("serviço do prêmio sai de graça e fica fora do faturamento; desfazer devolve", async () => {
    const lu = await customer("Lu Uso");
    const reward = await world.reward(lu);
    const next = await visit(lu, -4, { services: [world.lash, world.spa] });
    const total = async () => (await api("GET", `/v1/appointments/${next}`)).totalPrice;
    equal(await total(), 150);
    await post(`/v1/loyalty/rewards/${reward.id}/use`, { appointmentId: next });
    equal(await total(), 90);
    await post(`/v1/loyalty/rewards/${reward.id}/undo`, {});
    equal(await total(), 150);
    equal((await loyalty(lu)).rewards[0].state, "AVAILABLE");
  });
  await scenario("um prêmio por visita, e só com serviço pago", async () => {
    const duo = await customer("Duo Prêmios");
    await world.reward(duo, [390, 360, 330, 300]);
    for (const day of [200, 150, 100, 50]) await visit(duo, day);
    await sweep();
    const [first, second] = (await loyalty(duo)).rewards;
    const next = await visit(duo, -3, { services: [world.lash, world.spa] });
    // O primeiro prêmio, de quase um ano atrás, já venceu? A validade conta do dia em que saiu.
    await post(`/v1/loyalty/rewards/${first.id}/use`, { appointmentId: next });
    equal(await code("POST", `/v1/loyalty/rewards/${second.id}/use`, { appointmentId: next }), "LOYALTY_REWARD_ALREADY_ATTACHED");
    const alone = await visit(duo, -10, { services: [world.spa] });
    equal(await code("POST", `/v1/loyalty/rewards/${second.id}/use`, { appointmentId: alone }), "LOYALTY_REWARD_NEEDS_PAID_SERVICE");
    await post(`/v1/loyalty/rewards/${second.id}/use`, { appointmentId: alone, standalone: true });
  });
  await scenario("dois usos ao mesmo tempo valem um", async () => {
    const zoe = await customer("Zoe Dupla");
    const reward = await world.reward(zoe);
    const next = [await visit(zoe, -3), await visit(zoe, -6)];
    const answers = await Promise.all(next.map((appointmentId) => pro.request("POST", `/v1/loyalty/rewards/${reward.id}/use`, { appointmentId })));
    equal(answers.map((answer) => answer.status).filter((status) => status < 300).length, 1);
  });
  await scenario("prêmio de outra cliente e prêmio vencido são recusados", async () => {
    const [dona, outra] = [await customer("Dona do Prêmio"), await customer("Outra Cliente")];
    const reward = await world.reward(dona);
    equal(await code("POST", `/v1/loyalty/rewards/${reward.id}/use`, { appointmentId: await visit(outra, -2) }), "LOYALTY_REWARD_WRONG_CUSTOMER");
    await world.direct.scheduling.query('UPDATE "LoyaltyReward" SET "expiresOn" = $2 WHERE "id" = $1', [reward.id, isoDay(-1)]);
    equal(await code("POST", `/v1/loyalty/rewards/${reward.id}/use`, { appointmentId: await visit(dona, -2) }), "LOYALTY_REWARD_NOT_AVAILABLE");
  });
  await scenario("cancelar o horário devolve o prêmio reservado", async () => {
    const iza = await customer("Iza Cancela");
    const reward = await world.reward(iza);
    const next = await visit(iza, -5);
    await post(`/v1/loyalty/rewards/${reward.id}/use`, { appointmentId: next });
    equal((await loyalty(iza)).rewards[0].state, "RESERVED");
    await post(`/v1/appointments/${next}/cancel`, {});
    equal((await loyalty(iza)).rewards[0].state, "AVAILABLE");
  });
  await scenario("falta marcada depois: prêmio não usado cai, prêmio usado fica", async () => {
    for (const used of [false, true]) {
      const who = await customer(used ? "Usou Antes" : "Não Usou");
      for (const day of [200, 150, 100]) await visit(who, day);
      const last = await visit(who, 20);
      await sweep();
      const [reward] = (await loyalty(who)).rewards;
      if (used) await post(`/v1/loyalty/rewards/${reward.id}/use`, { appointmentId: await visit(who, 2) });
      await post(`/v1/appointments/${last}/no-show`, {});
      equal((await loyalty(who)).rewards[0].state, used ? "USED" : "CANCELLED", used ? "usado" : "não usado");
    }
  });
  await scenario("desconto registra o valor final confirmado", async () => {
    await program({ stampsRequired: 4, onTimeBonus: 0, reward: { kind: "DISCOUNT", amount: 20 } });
    const deb = await customer("Deb Desconto");
    const reward = await world.reward(deb);
    const done = await visit(deb, 1);
    await post(`/v1/loyalty/rewards/${reward.id}/use`, { appointmentId: done, finalValue: 70 });
    equal((await api("GET", `/v1/appointments/${done}`)).finalValue, 70);
    await program({ stampsRequired: 4, onTimeBonus: 0 });
  });

  group = "Mudança de regra";
  await scenario("cartão aberto termina na regra antiga; o próximo usa a nova", async () => {
    const mel = await customer("Mel Regra");
    await visit(mel, 200);
    await sweep();
    await program({ stampsRequired: 6, onTimeBonus: 0 });
    equal((await loyalty(mel)).card.stampsRequired, 4);
    for (const day of [150, 100, 50, 5]) await visit(mel, day);
    await sweep();
    equal((await loyalty(mel)).card.stampsRequired, 6);
    await program({ stampsRequired: 4, onTimeBonus: 0 });
  });
  await scenario("desligar: os abertos seguem e nenhum novo nasce", async () => {
    const [open, late] = [await customer("Cartão Aberto"), await customer("Chegou Depois")];
    await visit(open, 100);
    await sweep();
    ensure((await api("DELETE", "/v1/loyalty/program")).openCards > 0, "deveria dizer quantos seguem");
    await visit(open, 50);
    await visit(late, 50);
    await sweep();
    equal([await stamps(open), await stamps(late)], [2, null]);
    await program({ stampsRequired: 4, onTimeBonus: 0 });
  });
  await scenario("tirar uma cliente para a contagem; trazer de volta não conta o meio", async () => {
    const out = await customer("Saiu Voltou");
    await visit(out, 100);
    await sweep();
    await api("PUT", `/v1/loyalty/customers/${out.id}/participation`, { participates: false });
    await visit(out, 3);
    await sweep();
    await api("PUT", `/v1/loyalty/customers/${out.id}/participation`, { participates: true });
    await sweep();
    equal(await stamps(out), 1);
  });
  await scenario("a previsão do mês e quem está a 1 visita batem com a agenda", async () => {
    const pia = await customer("Pia Quase");
    for (const day of [150, 100, 50]) await visit(pia, day);
    await sweep();
    await visit(pia, 0, { status: "CONFIRMED", hour: 23 });
    const overview = await api("GET", "/v1/loyalty/overview");
    const card = overview.cards.find((item) => item.customerId === pia.id);
    equal([card.visitsLeft, card.completesOn], [1, overview.today]);
    ensure(overview.forecast.rewards >= 1 && overview.forecast.minutes >= 60, JSON.stringify(overview.forecast));
  });

  group = "Área da cliente";
  await scenario("abre sem sessão e só mostra a lista fechada", async () => {
    const cia = await customer("Cia Sobrenome");
    await post(`/v1/customers/${cia.id}/notes`, { body: "Observação sigilosa" });
    await visit(cia, 30);
    await visit(cia, 20, { services: [world.wax] });
    await visit(cia, 10, { status: "NO_SHOW" });
    await visit(cia, -3);
    await sweep();
    const answer = await area(await link(cia));
    equal(answer.status, 200);
    equal(Object.keys(answer.data).sort(), ["businessName", "card", "cardColor", "customerName", "history", "rewards", "upcoming", "whatsappNumber"]);
    equal([answer.data.customerName, answer.data.history.map((row) => row.services[0])], ["Cia", ["Atendimento", "Extensão de cílios"]]);
    for (const secret of ["Sobrenome", "sigilosa", "íntima", cia.wa.slice(-8), "90", pro.tenantId]) ensure(!answer.text.includes(secret), `vazou: ${secret}`);
    ensure(answer.data.whatsappNumber, "sem número para abrir a conversa");
  });
  await scenario("é só consulta: não há rota que mude a agenda por ela", async () => {
    const answer = await browser(world.baseUrl).request("POST", "/v1/appointments", { customerId: "x", date: isoDay(3), startTime: "10:00", serviceIds: [] });
    equal(answer.status, 401);
  });
  await scenario("link trocado, inventado, de quem saiu e de conta sem a função respondem igual", async () => {
    const rui = await customer("Rui Link");
    const old = await link(rui);
    const fresh = await link(rui, true);
    equal([(await area(old)).status, (await area(fresh)).status], [404, 200]);
    const wrong = await area("x".repeat(32));
    const same = async (label) => {
      const answer = await area(fresh);
      equal([answer.status, answer.json.error], [404, wrong.json.error], label);
    };
    await api("PUT", `/v1/loyalty/customers/${rui.id}/participation`, { participates: false });
    await same("saiu");
    await api("PUT", `/v1/loyalty/customers/${rui.id}/participation`, { participates: true });
    await world.flag([pro], false);
    await same("sem a função");
    await world.flag([pro], true);
    await call(world.admin, "POST", `/v1/admin/users/${pro.userId}/suspend`, { reason: "simulação" }, 200);
    await same("conta suspensa");
    await call(world.admin, "POST", `/v1/admin/users/${pro.userId}/reactivate`, {}, 200);
    // Suspender encerra as sessões: a profissional entra de novo.
    await expectStatus(pro.request("POST", "/v1/auth/login", { email: pro.email, password: PASSWORD }), 200, "login");
    equal((await area(fresh)).status, 200);
  });
  await scenario("a mãe vê o horário do filho; o link antigo do filho para de abrir", async () => {
    const [mom, kid] = [await customer("Mãe Área"), await customer("Filho Área")];
    const own = await link(kid);
    equal((await area(own)).status, 200);
    await api("PUT", `/v1/customers/${kid.id}/primary-guardian`, { guardianCustomerId: mom.id, confirmedBy: "PROFESSIONAL" });
    await visit(kid, -2);
    equal((await area(own)).status, 404);
    equal((await area(await link(mom))).data.upcoming.map((row) => row.person), ["Filho"]);
  });
  await scenario("tentativa em massa para no limite por IP", async () => {
    const same = { "x-forwarded-for": "198.51.100.7" };
    const statuses = [];
    for (let time = 0; time < 32; time += 1) statuses.push((await browser(world.baseUrl).request("POST", "/v1/customer-area", { token: "y".repeat(32) }, same)).status);
    equal([statuses[29], statuses[30], statuses[31]], [404, 429, 429]);
  });

  group = "Lembrete";
  await expectStatus(pro.request("PATCH", "/v1/settings/reminders", { confirmationEnabled: false, pricePolicy: "NEVER", messageExample: null, rules: [{ slot: "FIRST", leadMinutes: 1440 }] }), 200, "lembretes");
  /** Marca pela API, com o lembrete já vencido, e espera a mensagem sair. */
  const reminded = async (who, days, services = [world.lash]) => {
    const before = world.sentTo(who.wa).length;
    const appointment = await post("/v1/appointments", { customerId: who.id, serviceIds: services.map((item) => item.id), date: isoDay(days), startTime: `${String(8 + (slot % 11)).padStart(2, "0")}:00` });
    slot += 1;
    await world.direct.scheduling.query(`UPDATE "AppointmentNotificationIntent" SET "dueAt" = now() - interval '1 minute' WHERE "appointmentId" = $1 AND "state" = 'PENDING'`, [appointment.id]);
    await until(async () => {
      const { rows } = await world.direct.scheduling.query(`SELECT "state", "reason" FROM "AppointmentNotificationIntent" WHERE "appointmentId" = $1`, [appointment.id]);
      const failed = rows.find((row) => ["FAILED", "DISMISSED", "CANCELLED"].includes(row.state));
      if (failed) throw new Error(`lembrete ${failed.state}: ${failed.reason}`);
      return rows.some((row) => row.state === "SENT");
    }, "lembrete enviado");
    return { id: appointment.id, text: world.sentTo(who.wa).slice(before).map((item) => item.text).join("\n") };
  };
  let slot = 0;
  await scenario("diz os selos e leva o link só na primeira vez", async () => {
    const fay = await customer("Fay Lembrete");
    const first = await reminded(fay, 3);
    ensure(first.text.includes("Com essa visita você chega a 1 de 4 selos"), first.text);
    const token = /https:\/\/app\.simulacao\/c#([\w-]{32})/u.exec(first.text)?.[1];
    ensure(token, `sem link: ${first.text}`);
    equal((await area(token)).status, 200);
    const second = await reminded(fay, 10);
    ensure(second.text.includes("2 de 4 selos") && !second.text.includes("/c#"), second.text);
    return first.text.replaceAll("\n", " / ").replace(token, "<código>");
  });
  await scenario("a 1 visita do prêmio, avisa que completa e manda o link de novo", async () => {
    const gal = await customer("Gal Quase");
    for (const day of [150, 100, 50]) await visit(gal, day);
    await sweep();
    const { text } = await reminded(gal, 4);
    ensure(text.includes("completa seu cartão fidelidade e ganha: Hidratação") && text.includes("/c#"), text);
  });
  await scenario("fora do programa ou com a linha desligada, o lembrete é o de sempre", async () => {
    const hel = await customer("Hel Fora");
    await api("PUT", `/v1/loyalty/customers/${hel.id}/participation`, { participates: false });
    ensure(!/fidelidade/u.test((await reminded(hel, 4)).text), "falou do cartão com quem saiu");
    await program({ stampsRequired: 4, onTimeBonus: 0, reminderLine: false });
    ensure(!/fidelidade/u.test((await reminded(await customer("Ivo Linha"), 5)).text), "falou com a linha desligada");
    await program({ stampsRequired: 4, onTimeBonus: 0 });
  });
  await scenario("filha com número próprio não recebe o cartão nem o link da mãe", async () => {
    const mom = await customer("Mãe Lembrete");
    const teen = await world.dependent("Filha Lembrete", mom, true);
    ensure(!/fidelidade|\/c#/u.test((await reminded(teen, 5)).text), "vazou o cartão da mãe");
  });

  group = "Retorno";
  await scenario("quem está a 1 visita recebe a linha do prêmio, pela aprovação de sempre", async () => {
    await expectStatus(pro.request("PATCH", "/v1/customer-return/settings", { windowDays: [0, 1, 2, 3, 4, 5, 6], windowStart: "00:00", windowEnd: "24:00" }), 200, "ritmo");
    const jo = await customer("Jo Retorno");
    for (const day of [160, 110, 60]) await visit(jo, day);
    await sweep();
    const list = await api("GET", "/v1/customer-return/candidates?kind=WINBACK&days=30");
    equal(list.candidates.find((item) => item.customerId === jo.id)?.loyaltyReward, "Hidratação");
    await post("/v1/customer-return/campaigns", { kind: "WINBACK", days: 30, customerIds: [jo.id] });
    const text = await until(async () => {
      const all = world.sentTo(jo.wa).map((item) => item.text).join("\n");
      return /Falta 1 visita/u.test(all) && all;
    }, "linha do prêmio na mensagem", 30_000);
    return text.replaceAll("\n", " / ").slice(0, 200);
  });

  group = "Desligar a função";
  await scenario("tudo se cala: rotas, página e lembrete; ligar de novo devolve os selos", async () => {
    const kim = await customer("Kim Desliga");
    await visit(kim, 40);
    await sweep();
    const token = await link(kim);
    await world.flag([pro], false);
    equal((await pro.request("GET", "/v1/loyalty/overview")).status, 404);
    equal((await area(token)).status, 404);
    ensure(!/fidelidade/u.test((await reminded(kim, 6)).text), "o lembrete ainda fala do cartão");
    await world.flag([pro], true);
    equal([await stamps(kim), (await area(token)).status], [1, 200]);
  });
  await scenario("o registro da administração e o detalhe da conta contam a história", async () => {
    const detail = await call(world.admin, "GET", `/v1/admin/users/${pro.userId}?range=1d`, undefined, 200);
    equal([detail.features[0].enabled, detail.features[0].changedBy], [true, ADMIN_EMAIL]);
    ensure(detail.actions.some((item) => item.action === "feature.disabled"), "sem registro");
  });

  group = "Isolamento";
  await scenario("a vizinha, com a função, não alcança cliente, prêmio nem link desta conta", async () => {
    await world.flag([neighbor], true);
    const alvo = await customer("Alvo");
    const reward = await world.reward(alvo);
    for (const [method, route, body] of [
      ["GET", `/v1/loyalty/customers/${alvo.id}`],
      ["POST", `/v1/loyalty/customers/${alvo.id}/area-link`, {}],
      ["POST", `/v1/loyalty/customers/${alvo.id}/adjustments`, { quantity: 1, reason: "x" }],
      ["POST", `/v1/loyalty/rewards/${reward.id}/undo`, {}],
    ]) equal((await neighbor.request(method, route, body)).status, 404, route);
    equal((await call(neighbor, "GET", "/v1/loyalty/overview", undefined, 200)).cards, []);
  });
}

// --- conversas -------------------------------------------------------------

async function conversations(world) {
  const { area, customer, doubles, loyalty, pro, program, sweep, visit } = world;
  await world.flag([pro], true);
  await program({ stampsRequired: 4, onTimeBonus: 0 });
  let message = 0;
  /** Manda como a cliente e espera a resposta assentar. */
  const say = async (who, text) => {
    const before = world.sentTo(who.wa).length;
    message += 1;
    const answer = await fetch(`http://127.0.0.1:${doubles.ports.ai}/webhooks/evolution?token=${WEBHOOK_TOKEN}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        event: "Message",
        instanceId: pro.instanceId,
        data: {
          Info: { ID: `sim-${message}-${Date.now()}`, Chat: `${who.wa}@s.whatsapp.net`, Sender: `${who.wa}@s.whatsapp.net`, PushName: who.name, Type: "text", Timestamp: new Date().toISOString() },
          Message: { conversation: text },
        },
      }),
    });
    ensure(answer.status === 202, `webhook ${answer.status}`);
    await until(async () => world.sentTo(who.wa).length > before, "resposta da IA", 150_000);
    let seen = 0;
    while (seen !== world.sentTo(who.wa).length) {
      seen = world.sentTo(who.wa).length;
      await sleep(3_000);
    }
    const reply = world.sentTo(who.wa).slice(before).map((item) => item.text).join(" / ");
    const { rows } = await world.direct.ai.query(
      `SELECT t."name", t."status", t."arguments" AS args, t."result"->'error'->>'code' AS code
         FROM "AiToolCall" t JOIN "AiRun" r ON r."id" = t."aiRunId" JOIN "Conversation" c ON c."id" = r."conversationId"
        WHERE right(c."externalContactId", 8) = $1 ORDER BY t."createdAt"`,
      [who.wa.slice(-8)],
    );
    const used = rows.slice(who.tools ?? 0).map((row) => `${row.name}(${JSON.stringify(row.args)})${row.code ? ` ${row.code}` : ""}`);
    who.tools = rows.length;
    console.log(`         cliente: ${text}${used.map((item) => `\n           . ${item}`).join("")}\n         IA: ${reply}`);
    return reply;
  };
  group = "Conversa com a IA";
  const only = process.argv.find((item) => item.startsWith("--so="))?.slice(5);
  const talk = (name, work) => (!only || name.includes(only) ? scenario(name, work) : undefined);

  await talk("pergunta dos selos e recebe o link que abre a página dela", async () => {
    const ana = await customer("Ana Conversa");
    await visit(ana, 100);
    await visit(ana, 40);
    await sweep();
    const reply = await say(ana, "oi, quantos selos eu tenho no cartão fidelidade?");
    ensure(/\b2\b/u.test(reply), `não disse os selos: ${reply}`);
    const withLink = await say(ana, "me manda o link do meu cartão?");
    const token = /\/c#([\w-]{32})/u.exec(withLink)?.[1];
    ensure(token, `sem link: ${withLink}`);
    equal((await area(token)).data?.customerName, "Ana");
  });
  await talk("mensagem pronta de sair: sai na hora", async () => {
    const bia = await customer("Bia Sai");
    await visit(bia, 40);
    await sweep();
    await say(bia, "Oi, Negocio-bella! Não quero mais participar do cartão fidelidade.");
    const after = await loyalty(bia);
    equal([after.participates, after.leftBy], [false, "CUSTOMER"]);
  });
  await talk("marca usando o prêmio: serviço de graça, tempo e reserva", async () => {
    const cris = await customer("Cris Prêmio");
    await world.reward(cris);
    await say(cris, `oi, quero marcar extensão de cílios dia ${isoDay(4).slice(8)}/${isoDay(4).slice(5, 7)} às 10h e usar meu prêmio da hidratação`);
    for (const next of ["sim, quero usar o prêmio nesse horário", "sim, pode confirmar", "sim, pode marcar"]) {
      if ((await loyalty(cris)).rewards[0].state === "RESERVED") break;
      await say(cris, next);
    }
    equal((await loyalty(cris)).rewards[0].state, "RESERVED");
    const { rows } = await world.direct.scheduling.query(
      `SELECT i."serviceNameSnapshot" AS name, i."priceSnapshot"::int AS price FROM "AppointmentItem" i JOIN "Appointment" a ON a."id" = i."appointmentId" WHERE a."customerId" = $1 AND a."status" = 'CONFIRMED' ORDER BY 1`,
      [cris.id],
    );
    equal(rows, [{ name: "Extensão de cílios", price: 90 }, { name: "Hidratação", price: 0 }]);
  });
  await talk("quem não tem Fidelidade na conta não ouve falar de cartão", async () => {
    await world.flag([pro], false);
    const dora = await customer("Dora Sem");
    const reply = await say(dora, "oi, vocês têm cartão fidelidade?");
    ensure(!/\bselos?\b.*\d|\/c#/u.test(reply), reply);
    await world.flag([pro], true);
  });
}

// --- telas -----------------------------------------------------------------

/** Um estúdio com movimento, para olhar app, admin e página da cliente. */
async function serve(world) {
  const { customer, pro, program, sweep, visit } = world;
  await world.flag([pro], true);
  await program({ stampsRequired: 6, onTimeBonus: 1 });
  const people = {};
  for (const [name, days, next] of [
    ["Ana Paula Martins", [84, 63, 42], -3],
    ["Bruna Alves", [160, 110, 60, 45, 30, 9], null],
    ["Carla Nunes", [70], -8],
    ["Letícia Prado", [105, 84, 63, 42, 21], 0],
    ["Marina Souza", [120, 60], null],
  ]) {
    const who = await customer(name);
    people[name] = who;
    for (const day of days) await visit(who, day);
    if (next !== null) await visit(who, next, { services: [world.lash, world.spa], hour: next === 0 ? 23 : 18, status: "CONFIRMED" });
  }
  await sweep();
  const link = await world.link(people["Ana Paula Martins"]);
  if (!process.argv.includes("--ligada")) await world.flag([pro], false);
  console.log(
    `PRONTO ${JSON.stringify({
      api: world.baseUrl,
      app: APP_ORIGIN,
      admin: ADMIN_ORIGIN,
      profissional: pro.email,
      administrador: ADMIN_EMAIL,
      senha: PASSWORD,
      paginaDaCliente: `${APP_ORIGIN}/c#${link}`,
      userId: pro.userId,
      ana: people["Ana Paula Martins"].id,
    })}`,
  );
  await new Promise((resolve) => {
    process.on("SIGINT", resolve);
    process.on("SIGTERM", resolve);
  });
}

// --- relatório ---------------------------------------------------------------

function report() {
  const failed = results.filter((item) => !item.ok);
  const lines = [
    `# Simulação da Fidelidade${TALK ? `: conversas (${MODEL})` : ""}`,
    "",
    `${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC. ${results.length - failed.length} de ${results.length} cenários passaram.`,
    "",
    "| | Cenário | Observação |",
    "| --- | --- | --- |",
    ...results.map((item) => `| ${item.ok ? "ok" : "**falhou**"} | ${item.group}: ${item.name} | ${item.note.replaceAll("|", "\\|").replaceAll("\n", " ")} |`),
    "",
  ];
  const file = process.env.SIM_REPORT;
  if (file) writeFileSync(file, lines.join("\n"));
  console.log(`\n${results.length - failed.length} de ${results.length} cenários passaram.`);
  return failed.length === 0 ? 0 : 1;
}

if (process.argv.includes("--run")) {
  run().then(
    (code) => process.exit(code),
    (error) => {
      console.error(`simulação FALHOU — ${error?.stack ?? error}`);
      process.exit(1);
    },
  );
} else {
  const target = resolveIntegrationTarget();
  // Fora das pastas dos serviços: nenhum `.env` local entra na simulação.
  const cwd = mkdtempSync(path.join(tmpdir(), "avenly-fidelidade-"));
  const { status } = spawnSync(
    process.execPath,
    [requireFrom("bff").resolve("tsx/cli"), fileURLToPath(import.meta.url), "--run", ...process.argv.slice(2)],
    { cwd, stdio: "inherit", env: { ...process.env, BFF_TEST_DATABASE_URL: target.url } },
  );
  rmSync(cwd, { recursive: true, force: true });
  process.exit(status ?? 1);
}
