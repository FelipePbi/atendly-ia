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
// Sem pgvector instalado, a busca no conhecimento usa um tipo de mentira: ela
// não faz parte desta simulação.
//
// O passado é gravado direto no banco (visita de meses atrás não se cria pela
// tela); todo o resto passa pela API pública ou pelos trabalhos de fundo.

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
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

async function run() {
  const databases = await prepareDatabases({ withoutVector: true });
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
    /** Liga ou desliga; sem dizer qual função, as duas. */
    flag: async (accounts, enabled, features = ["LOYALTY", "REFERRAL"]) => {
      let result;
      for (const feature of [features].flat()) {
        result = await call(admin, "POST", `/v1/admin/features/${feature}`, { userIds: accounts.map((item) => item.userId), enabled }, 200);
      }
      return result;
    },
    /** Selo à mão; cada chamada é um pedido novo, a menos que a chave repita. */
    stamp: (customer, quantity, reason = "Balcão", requestKey = `simulacao-${Math.random()}`) =>
      world.post(`/v1/loyalty/customers/${customer.id}/adjustments`, { quantity, reason, requestKey }),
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
        // O dia é o de São Paulo: depois das 21h, o de UTC já virou.
        const startAt = new Date(Date.now() - 3 * 3_600_000 - daysAgo * DAY);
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
    /** Uma chamada como a que a IA faz à agenda, com a credencial dela. */
    asAi: async (method, route, body) => {
      const { deriveInternalToken } = await source("scheduling-service/src/shared/auth/internal-credentials.ts");
      const answer = await fetch(`http://127.0.0.1:${doubles.ports.scheduling}${route}`, {
        method,
        headers: {
          authorization: `Bearer ${deriveInternalToken(process.env.INTERNAL_SERVICE_TOKEN, "ai-orchestrator", "scheduling-service", "command")}`,
          "x-tenant-id": pro.tenantId,
          "x-user-id": "simulacao-ia",
          "x-request-id": "simulacao",
          ...(body ? { "content-type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const json = await answer.json();
      ensure(answer.ok, `${method} ${route}: ${answer.status} ${JSON.stringify(json).slice(0, 300)}`);
      return json.data;
    },
    /** Recompensa vigente; sem nada, R$ 20 para as duas. */
    referral: async (extra = {}) => {
      const saved = await call(
        pro,
        "PUT",
        "/v1/loyalty/referral-program",
        { friend: { kind: "DISCOUNT", amount: 20 }, referrer: { kind: "DISCOUNT", amount: 20 }, rewardValidDays: 90, ...extra },
        200,
      );
      await direct.scheduling.query(`UPDATE "ReferralProgram" SET "activatedAt" = now() - interval '100 days' WHERE "tenantId" = $1`, [pro.tenantId]);
      return saved;
    },
    /** O código para dizer em voz alta, como `MARIA4821`. */
    shareCode: async (customer) =>
      (await world.post(`/v1/loyalty/customers/${customer.id}/invite`, {})).shareCode,
    invite: async (customer) =>
      new URL((await world.post(`/v1/loyalty/customers/${customer.id}/invite`, {})).url).pathname.split("/").at(-1),
    /** Número novo, ainda sem cadastro. */
    stranger: () => `5511985${String(100_000 + (phone += 1))}`,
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
    equal((await api("GET", "/v1/features")).enabled.sort(), ["LOYALTY", "REFERRAL"]);
    equal((await call(neighbor, "GET", "/v1/features", undefined, 200)).enabled, []);
    const notices = async (who) =>
      (await call(who, "GET", "/v1/notifications", undefined, 200)).items.filter((item) => item.kind.startsWith("FEATURE_")).map((item) => item.kind);
    equal(await notices(pro), ["FEATURE_ENABLED", "FEATURE_ENABLED"]);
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
    const id = await visit(eva, 0, { status: "COMPLETED", hour: 3 });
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
    equal((await pro.request("POST", `/v1/loyalty/customers/${bia.id}/adjustments`, { quantity: 2, reason: " ", requestKey: "simulacao-1234" })).status, 400);
    const after = await world.stamp(bia, 2, "Tinha cartão de papel");
    equal([after.card.stamps, after.entries[0].reason], [2, "Tinha cartão de papel"]);
    equal(await code("POST", `/v1/loyalty/customers/${bia.id}/adjustments`, { quantity: -3, reason: "x", requestKey: "simulacao-5678" }), "LOYALTY_ADJUSTMENT_OUT_OF_RANGE");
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
    equal(Object.keys(answer.data).sort(), ["appearance", "businessLogo", "businessName", "businessPage", "card", "cardColor", "cardEnabled", "customerName", "history", "recap", "referral", "rewards", "upcoming", "whatsappNumber"]);
    equal([answer.data.customerName, answer.data.history.map((row) => row.services[0])], ["Cia", ["Atendimento", "Extensão de cílios"]]);
    for (const secret of ["Sobrenome", "sigilosa", "íntima", cia.wa.slice(-8), "90", pro.tenantId]) ensure(!JSON.stringify({ ...answer.data, whatsappNumber: "" }).includes(secret), `vazou: ${secret}`);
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
  const opened = (token, parts = [], actions = [], who = browser(world.baseUrl)) =>
    who.request("POST", "/v1/customer-area/visit", { token, parts, actions });
  const visitsOf = (who) => api("GET", `/v1/loyalty/customers/${who.id}/area-visits`);
  await scenario("a profissional vê quem abriu, até onde foi e o que tocou; a olhada dela não conta", async () => {
    const [gal, hoje] = [await customer("Gal Acesso"), await customer("Iara Acesso")];
    const token = await link(gal);
    equal((await visitsOf(gal)).total, 0);
    equal((await opened(token, ["CARD"], [], pro)).status, 200);
    equal((await visitsOf(gal)).total, 0, "a própria profissional");
    // Celular lento: os avisos saem juntos e fora de ordem, e um se repete.
    await Promise.all([opened(token), opened(token, ["CARD", "UPCOMING"]), opened(token, ["CARD", "UPCOMING", "END"], ["BOOK"]), opened(token, ["CARD"])]);
    const seen = await visitsOf(gal);
    equal([seen.total, seen.visits[0].parts, seen.visits[0].actions], [1, ["CARD", "UPCOMING", "END"], ["BOOK"]]);
    await opened(await link(hoje));
    const recent = await api("GET", "/v1/loyalty/area-visits");
    equal(recent.customers.slice(0, 2).map((row) => row.customerName), ["Iara Acesso", "Gal Acesso"]);
    equal((await neighbor.request("GET", "/v1/loyalty/area-visits")).status, 404, "conta sem a função");
    equal((await browser(world.baseUrl).request("GET", "/v1/loyalty/area-visits")).status, 401);
  });
  await scenario("aviso de acesso com link inventado, trocado ou sem a função não conta nem se denuncia", async () => {
    const jana = await customer("Jana Acesso");
    const old = await link(jana);
    const fresh = await link(jana, true);
    const answers = [await opened("x".repeat(32), ["CARD"]), await opened(old, ["CARD"])];
    await world.flag([pro], false);
    answers.push(await opened(fresh, ["CARD"]));
    await world.flag([pro], true);
    equal(answers.map((answer) => [answer.status, answer.data]), Array(3).fill([200, { received: true }]));
    equal((await visitsOf(jana)).total, 0);
    equal((await opened(fresh, ["SENHA"])).status, 400);
  });
  await scenario("foto da cliente: só quando a profissional deixa, e só na página dela", async () => {
    const [lia, mel] = [await customer("Lia Foto"), await customer("Mel Foto")];
    const [mine, hers] = [await link(lia), await link(mel)];
    const photo = `data:image/jpeg;base64,${Buffer.from("ffd8ffc0000b080064006401011100ffd9", "hex").toString("base64")}`;
    const ask = async (token, choice) =>
      browser(world.baseUrl).request(choice ? "PUT" : "POST", "/v1/customer-area/photo", { token, ...(choice ? { choice } : {}) });
    equal((await ask(mine, { kind: "OWN", photo })).status, 404, "foto do negócio");
    const { art, cover, invitePhoto, ...look } = await api("GET", "/v1/loyalty/appearance");
    await api("PUT", "/v1/loyalty/appearance", { ...look, heroPhoto: "customer" });
    equal((await ask(mine, { kind: "OWN", photo })).data, { photo, source: "OWN" });
    equal([(await ask(mine)).data.source, (await ask(hers)).data.source], ["OWN", "WHATSAPP"]);
    equal((await ask(mine, { kind: "HIDDEN" })).data, { photo: null, source: "HIDDEN" });
    const old = mine;
    await link(lia, true);
    equal((await ask(old)).status, 404, "link trocado");
    await api("PUT", "/v1/loyalty/appearance", { ...look, heroPhoto: "business" });
  });
  await scenario("visual da cliente: vale na página e no convite dela, e em mais nenhuma", async () => {
    const [noa, eva] = [await customer("Noa Visual"), await customer("Eva Visual")];
    const [mine, hers] = [await link(noa), await link(eva)];
    const look = { theme: "garden", color: "#c2506e" };
    const put = async (token, value) => browser(world.baseUrl).request("PUT", "/v1/customer-area/look", { token, look: value });
    const page = async (token) => (await area(token)).data.appearance.page;
    const original = await page(hers);
    equal((await put(mine, look)).data, { page: look });
    equal([await page(mine), await page(hers), (await area(mine)).data.businessPage], [look, original, original]);
    equal((await put("x".repeat(32), look)).status, 404);
    equal((await put(mine, null)).data, { page: original });
    equal(await page(mine), original);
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

  await referralRules(world, code);
  await mishaps(world, code);
  await twoFlags(world, reminded);
  await recap(world);
  await measurement(world);

  group = "Desligar a função";
  await scenario("tudo se cala: rotas, página e lembrete; ligar de novo devolve os selos", async () => {
    const kim = await customer("Kim Desliga");
    await visit(kim, 40);
    await sweep();
    const token = await link(kim);
    await world.flag([pro], false);
    equal((await pro.request("GET", "/v1/loyalty/overview")).status, 404);
    equal((await area(token)).status, 404);
    equal((await pro.request("GET", "/v1/loyalty/referrals")).status, 404);
    equal(await world.asAi("GET", `/internal/loyalty/conversation/referral?phone=${world.stranger()}`), null);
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
    const stamp = (await world.stamp(alvo, 1)).entries[0];
    const theirs = await post("/v1/loyalty/referrals", { friendCustomerId: (await customer("Amiga do Alvo")).id, referrerId: alvo.id });
    for (const [method, route, body] of [
      ["GET", `/v1/loyalty/customers/${alvo.id}`],
      ["GET", `/v1/loyalty/customers/${alvo.id}/area-visits`],
      ["POST", `/v1/loyalty/customers/${alvo.id}/area-link`, {}],
      ["POST", `/v1/loyalty/customers/${alvo.id}/adjustments`, { quantity: 1, reason: "x", requestKey: "simulacao-9012" }],
      ["POST", `/v1/loyalty/stamps/${stamp.id}/cancel`, { reason: "x" }],
      ["POST", `/v1/loyalty/rewards/${reward.id}/undo`, {}],
      ["POST", `/v1/loyalty/customers/${alvo.id}/invite`, {}],
      ["GET", `/v1/loyalty/customers/${alvo.id}/referrals`],
      ["POST", "/v1/loyalty/referrals", { friendCustomerId: alvo.id, referrerId: alvo.id }],
      ["POST", `/v1/loyalty/referrals/${theirs.id}/dismiss`, {}],
      ["POST", `/v1/loyalty/referrals/${theirs.id}/referrer`, { referrerId: alvo.id }],
      ["PUT", `/v1/loyalty/referrals/${theirs.id}/referrer`, { referrerId: alvo.id }],
    ]) equal((await neighbor.request(method, route, body)).status, 404, route);
    equal((await call(neighbor, "GET", "/v1/loyalty/overview", undefined, 200)).cards, []);
    equal((await call(neighbor, "GET", "/v1/loyalty/area-visits", undefined, 200)).customers, []);
    equal((await call(neighbor, "GET", "/v1/loyalty/referrals", undefined, 200)).items, []);
  });
}

// --- indique e ganhe ---------------------------------------------------------

async function referralRules(world, code) {
  const { api, area, asAi, customer, direct, invite, link, loyalty, post, pro, program, referral, stranger, sweep, visit } = world;
  const register = (friend, referrer) => post("/v1/loyalty/referrals", { friendCustomerId: friend.id, referrerId: referrer.id });
  const refusal = (friend, referrer) => code("POST", "/v1/loyalty/referrals", { friendCustomerId: friend.id, referrerId: referrer.id });
  const states = async (who) => (await loyalty(who)).rewards.map((item) => [item.name, item.state]);
  const claim = (phone, claimed) => asAi("POST", "/internal/loyalty/conversation/referral", { phone, name: "Amiga", ...claimed });
  const R20 = "Desconto de R$ 20";

  group = "Indique e ganhe: recompensa";
  await scenario("sem recompensa montada, nada muda", async () => {
    const ana = await customer("Ana Antes");
    equal((await api("GET", "/v1/loyalty/referrals")).program, null);
    equal(await code("POST", `/v1/loyalty/customers/${ana.id}/invite`, {}), "REFERRAL_NOT_ENABLED");
    equal((await area(await link(ana))).data.referral, null);
    equal(await asAi("GET", `/internal/loyalty/conversation/referral?phone=${stranger()}`), null);
  });
  await scenario("aceita os quatro tipos e recusa os impossíveis", async () => {
    for (const [reward, name] of [
      [{ kind: "SERVICE", serviceId: world.spa.id }, "Hidratação"],
      [{ kind: "STAMPS", stamps: 2 }, "2 selos no cartão fidelidade"],
      [{ kind: "TEXT", text: "Um kit de cuidados" }, "Um kit de cuidados"],
      [{ kind: "DISCOUNT", amount: 20 }, R20],
    ]) equal((await referral({ friend: reward })).program.friend.name, name);
    for (const [friend, status] of [
      [{ kind: "DISCOUNT", amount: 0 }, 400],
      [{ kind: "STAMPS", stamps: 11 }, 400],
      [{ kind: "TEXT", text: " " }, 400],
      [{ kind: "SERVICE", serviceId: "nao-existe" }, 404],
    ]) equal((await pro.request("PUT", "/v1/loyalty/referral-program", { friend, referrer: { kind: "DISCOUNT", amount: 20 }, rewardValidDays: 90 })).status, status);
  });

  group = "Indique e ganhe: convite";
  await scenario("é outro link, sempre o mesmo, e só mostra a oferta", async () => {
    const maria = await customer("Maria Convite");
    const token = await invite(maria);
    equal(await invite(maria), token);
    const page = await browser(world.baseUrl).request("POST", "/v1/referral-invite", { token });
    equal([page.status, page.data.offer, Object.keys(page.data).sort()], [200, R20, ["businessLogo", "businessName", "offer", "page", "picture", "shareCode", "showName", "whatsappNumber"]]);
    for (const secret of ["Maria", maria.id, maria.wa.slice(-8), pro.tenantId]) ensure(!page.text.includes(secret), `vazou: ${secret}`);
    equal([(await area(token)).status, (await browser(world.baseUrl).request("POST", "/v1/referral-invite", { token: await link(maria) })).status], [404, 404]);
  });
  await scenario("inventado, de quem saiu e com a indicação desligada respondem igual", async () => {
    const open = (token) => browser(world.baseUrl).request("POST", "/v1/referral-invite", { token });
    const maria = await customer("Maria Saiu");
    const token = await invite(maria);
    const wrong = await open("ZZZZZZZZZZ");
    const same = async (label) => {
      const answer = await open(token);
      equal([answer.status, answer.json.error], [404, wrong.json.error], label);
    };
    await api("PUT", `/v1/loyalty/customers/${maria.id}/participation`, { participates: false });
    await same("saiu");
    await api("PUT", `/v1/loyalty/customers/${maria.id}/participation`, { participates: true });
    equal((await open(token)).status, 200);
    await api("DELETE", "/v1/loyalty/referral-program");
    await same("desligada");
    await referral();
  });
  await scenario("a amiga usa já na primeira visita; quem indicou só ganha depois dela", async () => {
    const maria = await customer("Maria Link");
    const phone = stranger();
    const { registered, referral: seen } = await claim(phone, { code: await invite(maria) });
    equal([registered, seen.status, seen.friendOffer, seen.reward.amount], [true, "CONFIRMED", R20, 20]);
    ensure(!JSON.stringify(seen).includes("Maria"), "contou quem indicou");
    // A IA marca: a amiga vira cliente, e o prêmio dela é reservado no horário.
    const friend = await post("/v1/customers", { name: "Amiga Link", phone: phone.slice(2) });
    const first = await visit(friend, -2);
    equal((await asAi("POST", `/internal/loyalty/conversation/rewards/${encodeURIComponent(seen.reward.id)}/reserve`, { appointmentId: first })).state, "RESERVED");
    await sweep();
    equal([await states(friend), await states(maria)], [[[R20, "RESERVED"]], []]);
    await direct.scheduling.query(`UPDATE "Appointment" SET "status" = 'COMPLETED', "startAt" = "startAt" - interval '4 days', "endAt" = "endAt" - interval '4 days' WHERE "id" = $1`, [first]);
    await Promise.all([sweep(), sweep()]);
    equal([await states(friend), await states(maria)], [[[R20, "USED"]], [[R20, "AVAILABLE"]]]);
    equal((await area(await link(maria))).data.referral.came, 1);
  });

  group = "Indique e ganhe: código";
  await scenario("cada cliente tem o seu, e ele aparece na área dela", async () => {
    const [one, two] = [await customer("Maria Código"), await customer("Maria Outra")];
    const codes = [await world.shareCode(one), await world.shareCode(two)];
    ensure(codes.every((item) => /^MARIA\d{4}$/u.test(item)) && codes[0] !== codes[1], codes.join());
    equal((await area(await link(one))).data.referral.shareCode, codes[0]);
    return codes.join(" e ");
  });
  await scenario("dito na conversa, libera na hora e acerta a Maria", async () => {
    const [one, two] = [await customer("Maria Voz"), await customer("Maria Eco")];
    const said = await world.shareCode(two);
    const digits = said.slice(-4);
    equal((await claim(stranger(), { code: said.toLowerCase() })).referral.status, "CONFIRMED");
    equal((await claim(stranger(), { code: `maria ${digits}` })).referral.status, "CONFIRMED");
    // "a Maria me indicou", e depois só os números.
    const phone = stranger();
    await claim(phone, { referredBy: "Maria" });
    equal((await claim(phone, { code: digits })).referral.status, "CONFIRMED");
    const referred = async (who) => (await api("GET", `/v1/loyalty/customers/${who.id}/referrals`)).referred.length;
    equal([await referred(one), await referred(two)], [0, 3]);
  });
  await scenario("código errado não vale nem apaga o nome; o dela mesma também não", async () => {
    const maria = await customer("Maria Erro");
    const phone = stranger();
    await claim(phone, { referredBy: "Marilda" });
    const wrong = await claim(phone, { code: "NINGUEM1234" });
    equal([wrong.registered, wrong.referral.status], [false, "PENDING"]);
    equal((await claim(maria.wa, { code: await world.shareCode(maria) })).registered, false);
  });
  await scenario("a profissional anota pelo código, e o errado explica", async () => {
    const [maria, friend] = [await customer("Maria Balcão"), await customer("Amiga Balcão")];
    equal(await code("POST", "/v1/loyalty/referrals", { friendCustomerId: friend.id, referrerCode: "NINGUEM1234" }), "REFERRAL_CODE_NOT_FOUND");
    const done = await post("/v1/loyalty/referrals", { friendCustomerId: friend.id, referrerCode: await world.shareCode(maria) });
    equal([done.referrerName, done.status], ["Maria Balcão", "CONFIRMED"]);
  });

  group = "Indique e ganhe: conversa e à mão";
  await scenario("'a Maria me indicou': a profissional escolhe qual Maria", async () => {
    const [one, two] = [await customer("Maria Souza"), await customer("Maria Lima")];
    const phone = stranger();
    const said = await claim(phone, { referredBy: "Maria" });
    equal([said.registered, said.referral.status, said.referral.reward], [true, "PENDING", null]);
    const friend = await post("/v1/customers", { name: "Nina Nova", phone: phone.slice(2) });
    const [question] = (await api("GET", "/v1/loyalty/referral-questions")).pending.filter((item) => item.claimedName === "Maria");
    await post(`/v1/loyalty/referrals/${question.id}/referrer`, { referrerId: two.id });
    equal(await states(friend), [[R20, "AVAILABLE"]]);
    equal((await api("GET", `/v1/loyalty/customers/${friend.id}/referrals`)).referredBy.referrerName, "Maria Lima");
    equal((await api("GET", `/v1/loyalty/customers/${one.id}/referrals`)).referred, []);
  });
  await scenario("'não reconheço' descarta o nome, e o convite de verdade ainda vale", async () => {
    const maria = await customer("Maria Certa");
    const phone = stranger();
    await claim(phone, { referredBy: "Fulana" });
    const [question] = (await api("GET", "/v1/loyalty/referral-questions")).pending.filter((item) => item.claimedName === "Fulana");
    await post(`/v1/loyalty/referrals/${question.id}/dismiss`, {});
    equal((await claim(phone, { code: await invite(maria) })).referral.status, "CONFIRMED");
  });
  await scenario("vale a primeira indicação", async () => {
    const [first, second, friend] = [await customer("Primeira"), await customer("Segunda"), await customer("Disputada")];
    await register(friend, first);
    equal(await refusal(friend, second), "REFERRAL_ALREADY_REGISTERED");
    equal((await claim(friend.wa, { code: await invite(second) })).registered, false);
  });
  await scenario("não vale: ela mesma, o filho dela nem telefone já atendido", async () => {
    const maria = await customer("Maria Mãe");
    const kid = await world.dependent("Filho Indicado", maria);
    equal([await refusal(maria, maria), await refusal(kid, maria), await refusal(maria, kid)], ["REFERRAL_SELF", "REFERRAL_SELF", "REFERRAL_SELF"]);
    const old = await customer("Já Cliente");
    await visit(old, 60);
    equal((await claim(old.wa, { code: await invite(maria) })).registered, false);
    equal((await claim(maria.wa, { code: await invite(maria) })).registered, false);
  });
  await scenario("esquecida: dá para anotar até 30 dias depois da primeira visita", async () => {
    const maria = await customer("Maria Tarde");
    const [late, tooLate] = [await customer("Lembrou"), await customer("Lembrou Tarde")];
    await visit(late, 29);
    await visit(tooLate, 32);
    equal(await refusal(tooLate, maria), "REFERRAL_FRIEND_NOT_NEW");
    await register(late, maria);
    await sweep();
    equal(await states(maria), [[R20, "AVAILABLE"]]);
  });
  await scenario("o Início pergunta de quem veio pela primeira vez, e 'ninguém' encerra", async () => {
    const [fresh, regular] = [await customer("Veio Agora"), await customer("Vem Sempre")];
    await visit(fresh, 2);
    await visit(regular, 40);
    await visit(regular, 2);
    const asked = async () => (await api("GET", "/v1/loyalty/referral-questions")).firstVisits.map((item) => item.customerId);
    const before = await asked();
    equal([before.includes(fresh.id), before.includes(regular.id)], [true, false]);
    await post(`/v1/loyalty/customers/${fresh.id}/no-referrer`, {});
    ensure(!(await asked()).includes(fresh.id), "perguntou de novo");
  });
  await scenario("etiqueta do atendimento: quem indicou, o prêmio e quando dá para anotar", async () => {
    const [maria, friend, alone] = [await customer("Maria Agenda"), await customer("Amiga Agenda"), await customer("Sem Indicação")];
    await register(friend, maria);
    const [mine, hers] = [await visit(friend, -1), await visit(alone, -1)];
    const tags = await api("GET", `/v1/loyalty/appointments?ids=${mine},${hers}`);
    const of = (id) => tags.find((item) => item.appointmentId === id);
    equal([of(mine).referredBy.referrerName, of(mine).available[0].origin, of(mine).canNoteReferral], ["Maria Agenda", "REFERRAL", false]);
    equal([of(hers).referredBy, of(hers).canNoteReferral], [null, true]);
  });

  group = "Indique e ganhe: prêmio";
  await scenario("com prêmio do cartão e da indicação, usa um por visita", async () => {
    const maria = await customer("Maria Dois");
    await world.reward(maria);
    const friend = await customer("Amiga Dois");
    await register(friend, maria);
    await visit(friend, 3);
    await sweep();
    const rewards = (await loyalty(maria)).rewards;
    equal(rewards.map((item) => item.origin).sort(), ["CARD", "REFERRAL"]);
    const next = await visit(maria, -3);
    await post(`/v1/loyalty/rewards/${rewards[0].id}/use`, { appointmentId: next });
    equal(await code("POST", `/v1/loyalty/rewards/${rewards[1].id}/use`, { appointmentId: next }), "LOYALTY_REWARD_ALREADY_ATTACHED");
  });
  await scenario("sem limite: três amigas, três prêmios", async () => {
    const maria = await customer("Maria Três");
    for (const name of ["Um", "Dois", "Três"]) {
      const friend = await customer(`Amiga ${name}`);
      await register(friend, maria);
      await visit(friend, 4);
    }
    await sweep();
    equal((await states(maria)).length, 3);
    const line = (await api("GET", "/v1/loyalty/referrals")).ranking.find((item) => item.customerId === maria.id);
    equal([line.came, line.revenue], [3, 270]);
  });
  await scenario("falta marcada depois tira o não usado; voltando, o mesmo prêmio volta", async () => {
    const [maria, friend] = [await customer("Maria Falta"), await customer("Amiga Falta")];
    await register(friend, maria);
    const came = await visit(friend, 3);
    await sweep();
    await post(`/v1/appointments/${came}/no-show`, {});
    equal(await states(maria), [[R20, "CANCELLED"]]);
    await visit(friend, 2);
    await sweep();
    equal(await states(maria), [[R20, "AVAILABLE"]]);
  });
  await scenario("selos caem no cartão dos dois lados depois da visita", async () => {
    await program({ stampsRequired: 4, onTimeBonus: 0 });
    await referral({ friend: { kind: "STAMPS", stamps: 1 }, referrer: { kind: "STAMPS", stamps: 2 } });
    const [maria, friend] = [await customer("Maria Selos"), await customer("Amiga Selos")];
    await register(friend, maria);
    await visit(friend, 3);
    await sweep();
    equal([await world.stamps(friend), await world.stamps(maria)], [2, 2]);
    await referral();
  });
  await scenario("mudar ou desligar não tira o que já foi combinado", async () => {
    const [maria, friend] = [await customer("Maria Regra"), await customer("Amiga Regra")];
    await register(friend, maria);
    await referral({ referrer: { kind: "TEXT", text: "Um brinde" } });
    await api("DELETE", "/v1/loyalty/referral-program");
    await visit(friend, 2);
    await sweep();
    equal(await states(maria), [[R20, "AVAILABLE"]]);
    await referral();
  });
  await scenario("anotou errado: desfazer tira dos dois lados e deixa anotar de novo", async () => {
    const [wrong, right, friend] = [await customer("Maria Errada"), await customer("Maria Certa Dois"), await customer("Amiga Errada")];
    const { id } = await register(friend, wrong);
    await visit(friend, 2);
    await sweep();
    await post(`/v1/loyalty/referrals/${id}/dismiss`, {});
    equal([await states(wrong), await states(friend)], [[[R20, "CANCELLED"]], [[R20, "CANCELLED"]]]);
    await register(friend, right);
    await sweep();
    equal(await states(right), [[R20, "AVAILABLE"]]);
  });
  await scenario("só com a indicação ligada: a área abre e não fala de selo", async () => {
    await api("DELETE", "/v1/loyalty/program");
    const maria = await customer("Maria Sem Cartão");
    const { data } = await area(await link(maria));
    equal([data.card, data.cardEnabled, data.referral.friendOffer], [null, false, R20]);
    ensure(/^\/i\/[A-Z2-9]{10}$/u.test(new URL(data.referral.inviteUrl).pathname), data.referral.inviteUrl);
    // Logo (D-252): JPEG mínimo; vai na área e no convite, e some ao tirar.
    const logo = `data:image/jpeg;base64,${Buffer.from("ffd8ffc0000b080064006401011100ffd9", "hex").toString("base64")}`;
    const shown = async () => [
      (await area(await link(maria))).data.businessLogo,
      (await browser(world.baseUrl).request("POST", "/v1/referral-invite", { token: await world.invite(maria) })).data.businessLogo,
    ];
    equal(await shown(), [null, null]);
    await api("PUT", "/v1/loyalty/logo", { logo });
    equal(await shown(), [logo, logo]);
    await api("DELETE", "/v1/loyalty/logo");
    equal(await shown(), [null, null]);
    await program({ stampsRequired: 4, onTimeBonus: 0 });
  });
}

// --- enganos, pressa e rede ruim (D-250) ----------------------------------------

async function mishaps(world, code) {
  const { api, area, call, customer, direct, link, loyalty, post, pro, program, referral, stamps, sweep, visit } = world;
  const cancel = (entry, reason = "Engano") => post(`/v1/loyalty/stamps/${entry.id}/cancel`, { reason });
  const states = async (who) => (await loyalty(who)).rewards.map((item) => [item.name, item.state]);
  const R20 = "Desconto de R$ 20";
  await program({ stampsRequired: 4, onTimeBonus: 0 });
  await referral();

  group = "Engano no selo";
  await scenario("toque duplo e rede lenta: o mesmo pedido, seis vezes, vale 1 selo", async () => {
    const ana = await customer("Ana Toque Duplo");
    const again = () => world.stamp(ana, 1, "Balcão", "toque-duplo-simulado");
    await Promise.all([again(), again(), again(), again(), again()]);
    equal((await again()).card.stamps, 1);
    equal((await loyalty(ana)).entries.length, 1);
  });
  await scenario("resposta perdida e número trocado: avisa em vez de fingir que valeu", async () => {
    const ana = await customer("Ana Troca");
    await world.stamp(ana, 1, "Balcão", "resposta-perdida-1");
    equal(await code("POST", `/v1/loyalty/customers/${ana.id}/adjustments`, { quantity: 2, reason: "Balcão", requestKey: "resposta-perdida-1" }), "LOYALTY_REQUEST_ALREADY_APPLIED");
    equal(await stamps(ana), 1);
  });
  await scenario("dado duas vezes de propósito errado: cancela um, e o registro conta", async () => {
    const bia = await customer("Bia Engano");
    await world.stamp(bia, 1);
    const twice = await world.stamp(bia, 1);
    await Promise.all([cancel(twice.entries[0], "Marquei duas vezes"), cancel(twice.entries[0], "Marquei duas vezes")]);
    const after = await loyalty(bia);
    equal([after.card.stamps, after.entries.filter((item) => item.voided).map((item) => [item.voidReason, item.voidNote])], [1, [["OWNER", "Marquei duas vezes"]]]);
    const { rows } = await direct.scheduling.query(`SELECT count(*)::int AS n FROM "ActivityLog" WHERE "action" = 'loyalty.stamp_cancelled' AND "entityLabel" = 'Bia Engano'`);
    equal(rows[0].n, 1);
  });
  await scenario("cancelar sem motivo é recusado", async () => {
    const eva = await customer("Eva Motivo");
    const { entries } = await world.stamp(eva, 1);
    equal((await pro.request("POST", `/v1/loyalty/stamps/${entries[0].id}/cancel`, { reason: "  " })).status, 400);
  });
  await scenario("selo de visita cancelado não volta na varredura, nem sai duas vezes na falta", async () => {
    const lia = await customer("Lia Visita");
    await visit(lia, 40);
    const last = await visit(lia, 5);
    await sweep();
    await cancel((await loyalty(lia)).entries[0], "Ela não veio");
    await Promise.all([sweep(), sweep()]);
    equal(await stamps(lia), 1);
    await post(`/v1/appointments/${last}/no-show`, {});
    equal(await stamps(lia), 1);
  });
  await scenario("engano que completou o cartão: o prêmio cai e a página dela acompanha", async () => {
    const gil = await customer("Gil Completou");
    const token = await link(gil);
    await world.stamp(gil, 3);
    const done = await world.stamp(gil, 1);
    equal((await area(token)).data.rewards.length, 1);
    await cancel(done.entries[0], "Selo a mais");
    const page = (await area(token)).data;
    equal([await states(gil), page.card.stamps, page.rewards], [[["Hidratação", "CANCELLED"]], 3, []]);
  });
  await scenario("prêmio reservado: cancelar o selo solta o horário e devolve o preço", async () => {
    const rui = await customer("Rui Reservado");
    await world.stamp(rui, 4);
    const [reward] = (await loyalty(rui)).rewards;
    const next = await visit(rui, -4, { services: [world.lash, world.spa] });
    await post(`/v1/loyalty/rewards/${reward.id}/use`, { appointmentId: next });
    await cancel((await loyalty(rui)).entries[0]);
    equal([await states(rui), (await api("GET", `/v1/appointments/${next}`)).totalPrice], [[["Hidratação", "CANCELLED"]], 150]);
  });
  await scenario("prêmio já usado: o selo não se cancela mais", async () => {
    const zil = await customer("Zil Usou");
    const { entries } = await world.stamp(zil, 4);
    const [reward] = (await loyalty(zil)).rewards;
    await post(`/v1/loyalty/rewards/${reward.id}/use`, { appointmentId: await visit(zil, 1) });
    equal(await code("POST", `/v1/loyalty/stamps/${entries[0].id}/cancel`, { reason: "x" }), "LOYALTY_STAMP_SPENT");
  });
  await scenario("selo dado e cancelado ao mesmo tempo que a varredura: a conta fecha", async () => {
    const mia = await customer("Mia Corrida");
    for (const day of [60, 40, 20]) await visit(mia, day);
    const manual = await world.stamp(mia, 1);
    await Promise.all([sweep(), cancel(manual.entries[0]), sweep()]);
    equal([await stamps(mia), await states(mia)], [3, []]);
  });

  group = "Pressa nas telas";
  await scenario("salvar o cartão três vezes juntas cria uma regra só", async () => {
    const body = { stampsRequired: 5, reward: { kind: "SERVICE", serviceId: world.spa.id }, eligibleServiceIds: [], onTimeBonus: 0, expiryNoticeDays: 30, rewardValidDays: 90, reminderLine: true, cardColor: "#8e5a86" };
    const saved = await Promise.all([1, 2, 3].map(() => call(pro, "PUT", "/v1/loyalty/program", body, 200)));
    equal(new Set(saved.map((item) => item.id)).size, 1);
    await program({ stampsRequired: 4, onTimeBonus: 0 });
  });
  await scenario("pedir o link e o convite cinco vezes juntas dá sempre os mesmos", async () => {
    const oto = await customer("Oto Pressa");
    const [links, codes] = [await Promise.all([1, 2, 3, 4, 5].map(() => link(oto))), await Promise.all([1, 2, 3, 4, 5].map(() => world.shareCode(oto)))];
    equal([new Set(links).size, new Set(codes).size], [1, 1]);
  });
  await scenario("tirar o serviço grátis do atendimento devolve o prêmio a ela", async () => {
    const pia = await customer("Pia Editou");
    await world.stamp(pia, 4);
    const [reward] = (await loyalty(pia)).rewards;
    const booked = await post("/v1/appointments", { customerId: pia.id, serviceIds: [world.lash.id, world.spa.id], date: isoDay(24), startTime: "09:00" });
    await post(`/v1/loyalty/rewards/${reward.id}/use`, { appointmentId: booked.id });
    const edit = (services) => post(`/v1/appointments/${booked.id}/edit`, { services: services.map((item) => ({ serviceId: item.id })), date: isoDay(24), startTime: "09:00" });
    await edit([world.lash]);
    equal(await states(pia), [["Hidratação", "AVAILABLE"]]);
    // E usar primeiro, incluindo o serviço depois, sai de graça.
    await post(`/v1/loyalty/rewards/${reward.id}/use`, { appointmentId: booked.id });
    await edit([world.lash, world.spa]);
    equal((await api("GET", `/v1/appointments/${booked.id}`)).totalPrice, 90);
  });

  group = "Era a outra Maria";
  const register = (friend, referrer) => post("/v1/loyalty/referrals", { friendCustomerId: friend.id, referrerId: referrer.id });
  const swap = (id, body) => call(pro, "PUT", `/v1/loyalty/referrals/${id}/referrer`, body, 200);
  const people = async (label) => [await customer(`Maria A ${label}`), await customer(`Maria B ${label}`), await customer(`Amiga ${label}`)];
  await scenario("antes da visita: troca pelo código, e só a certa recebe", async () => {
    const [a, b, friend] = await people("Antes");
    const { id } = await register(friend, a);
    equal((await swap(id, { referrerCode: await world.shareCode(b) })).referrerName, "Maria B Antes");
    await visit(friend, 3);
    await sweep();
    equal([await states(a), await states(b), await states(friend)], [[], [[R20, "AVAILABLE"]], [[R20, "AVAILABLE"]]]);
    equal((await area(await link(a))).data.referral.came + (await area(await link(b))).data.referral.came, 1);
  });
  await scenario("depois da visita, com dois toques: o prêmio passa uma vez só", async () => {
    const [a, b, friend] = await people("Depois");
    const { id } = await register(friend, a);
    await visit(friend, 3);
    await sweep();
    await Promise.all([swap(id, { referrerId: b.id }), swap(id, { referrerId: b.id }), sweep()]);
    equal([await states(a), await states(b)], [[], [[R20, "AVAILABLE"]]]);
  });
  await scenario("prêmio já usado pela errada fica com ela; a certa recebe o seu", async () => {
    const [a, b, friend] = await people("Usado");
    const { id } = await register(friend, a);
    await visit(friend, 5);
    await sweep();
    await post(`/v1/loyalty/rewards/${(await loyalty(a)).rewards[0].id}/use`, { appointmentId: await visit(a, 1) });
    await swap(id, { referrerId: b.id });
    equal([await states(a), await states(b)], [[[R20, "USED"]], [[R20, "AVAILABLE"]]]);
  });
  await scenario("troca impossível é recusada: ela mesma, código errado, indicação desfeita", async () => {
    const [a, b, friend] = await people("Recusa");
    const { id } = await register(friend, a);
    const route = `/v1/loyalty/referrals/${id}/referrer`;
    equal([await code("PUT", route, { referrerId: friend.id }), await code("PUT", route, { referrerCode: "NINGUEM1234" })], ["REFERRAL_SELF", "REFERRAL_CODE_NOT_FOUND"]);
    await post(`/v1/loyalty/referrals/${id}/dismiss`, {});
    equal(await code("PUT", route, { referrerId: b.id }), "REFERRAL_NOT_REGISTERED");
  });
  await scenario("a IA e a cliente não trocam: a rota é só da profissional", async () => {
    const [a, b, friend] = await people("Só Ela");
    const { id } = await register(friend, a);
    const refused = await world.asAi("PUT", `/internal/loyalty/referrals/${id}/referrer`, { referrerId: b.id }).then(() => "aceitou", (error) => String(error.message));
    ensure(refused.includes(" 403 "), refused);
    equal((await browser(world.baseUrl).request("PUT", `/v1/loyalty/referrals/${id}/referrer`, { referrerId: b.id })).status, 401);
  });
  await scenario("duas pessoas respondem 'qual Maria?' juntas: vale uma, a outra é avisada", async () => {
    const [a, b] = await people("Juntas");
    const phone = world.stranger();
    await world.asAi("POST", "/internal/loyalty/conversation/referral", { phone, name: "Amiga", referredBy: "Marilu" });
    const [question] = (await api("GET", "/v1/loyalty/referral-questions")).pending.filter((item) => item.claimedName === "Marilu");
    const answers = await Promise.all([a, b].map((who) => pro.request("POST", `/v1/loyalty/referrals/${question.id}/referrer`, { referrerId: who.id })));
    equal(answers.map((item) => item.status).sort(), [200, 409]);
  });
  await scenario("texto estranho no nome e no mimo não quebra nada", async () => {
    await referral({ friend: { kind: "TEXT", text: "<script>alert(1)</script> & 'mimo'" } });
    const odd = await customer("<img src=x onerror=alert(1)> Ñandú");
    ensure(/^[A-Z]{2,10}\d{4}$/u.test(await world.shareCode(odd)), await world.shareCode(odd));
    const page = await browser(world.baseUrl).request("POST", "/v1/referral-invite", { token: await world.invite(odd) });
    equal(page.data.offer, "<script>alert(1)</script> & 'mimo'");
    await referral();
  });
}

/** Cartão e indicação ligam separados; a área da cliente segue os dois. */
async function twoFlags(world, reminded) {
  const { api, area, asAi, customer, flag, link, pro, program, stamps, stranger } = world;
  group = "Duas funções";
  // Meta alta: os horários marcados aqui não podem completar o cartão.
  await program({ stampsRequired: 20, onTimeBonus: 0 });
  const ana = await customer("Ana Funções");
  await world.stamp(ana, 2);
  const token = await link(ana);
  // Um dia livre para cada leitura: o lembrete precisa de um horário novo.
  let day = 40;
  const seen = async () => {
    const page = (await area(token)).data;
    const status = async (route) => (await pro.request("GET", route)).status;
    return {
      pagina: page ? [page.cardEnabled, page.card !== null, page.referral !== null] : null,
      cartao: await status("/v1/loyalty/program"),
      indicacao: await status("/v1/loyalty/referrals"),
      premios: await status("/v1/loyalty/overview"),
      ia: [(await asAi("GET", `/internal/loyalty/conversation?phone=${ana.wa}`))[0]?.card != null, (await asAi("GET", `/internal/loyalty/conversation/referral?phone=${stranger()}`)) !== null],
      lembrete: /selos/u.test((await reminded(ana, (day += 1))).text),
    };
  };
  for (const [name, card, referral, expected] of [
    ["as duas ligadas", true, true, { pagina: [true, true, true], cartao: 200, indicacao: 200, premios: 200, ia: [true, true], lembrete: true }],
    ["só a indicação: a área fica, sem cartão", false, true, { pagina: [false, false, true], cartao: 404, indicacao: 200, premios: 200, ia: [false, true], lembrete: false }],
    ["nenhuma: a área da cliente fecha sozinha", false, false, { pagina: null, cartao: 404, indicacao: 404, premios: 404, ia: [false, false], lembrete: false }],
    ["só o cartão: a área volta sozinha, no mesmo link", true, false, { pagina: [true, true, false], cartao: 200, indicacao: 404, premios: 200, ia: [true, false], lembrete: true }],
  ]) {
    await scenario(name, async () => {
      await flag([pro], card, "LOYALTY");
      await flag([pro], referral, "REFERRAL");
      equal(await seen(), expected);
    });
  }
  await scenario("religar as duas devolve selos e indicações como estavam", async () => {
    await flag([pro], true);
    equal(await stamps(ana), 2);
    ensure((await api("GET", "/v1/loyalty/referrals")).items.length > 5, "sumiram indicações");
  });
  await scenario("ligar e desligar quase juntos não deixa app e agenda diferentes", async () => {
    for (let time = 0; time < 4; time += 1) {
      await Promise.all([flag([pro], false, "REFERRAL"), flag([pro], true, "REFERRAL"), flag([pro], time % 2 === 0, "REFERRAL")]);
      const app = (await api("GET", "/v1/features")).enabled.includes("REFERRAL");
      const { rows } = await world.direct.scheduling.query('SELECT "referralEnabled" AS on FROM "LoyaltyAccess" WHERE "tenantId" = $1', [pro.tenantId]);
      equal(rows[0].on, app);
    }
    await flag([pro], true);
    await program({ stampsRequired: 4, onTimeBonus: 0 });
  });
}

/** Retrospectiva (D-267): função própria, só na época, e o link pelo WhatsApp. */
async function recap(world) {
  const { api, asAi, customer, flag, lash, neighbor, pro, spa, visit } = world;
  group = "Retrospectiva";
  // O dia de São Paulo, como o do negócio. Fora da época, tudo é nulo.
  const [year, month, day] = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10).split("-").map(Number);
  const season = month === 12 ? year : month === 1 && day <= 10 ? year - 1 : null;
  const daysAgo = (date) => Math.round((Date.now() - Date.parse(`${date}T15:00:00Z`)) / DAY);
  const counted = season ?? year - 1;
  const lia = await customer("Lia Retrospectiva");
  for (const date of ["03-10", "05-12", "05-26", "08-04"]) await visit(lia, daysAgo(`${counted}-${date}`), { services: [date === "08-04" ? spa : lash] });
  const poucas = await customer("Poucas Visitas");
  await visit(poucas, daysAgo(`${counted}-06-02`));
  const link = await world.link(lia);
  const shown = async () => (await world.area(link)).data.recap;
  const ask = (person) => asAi("GET", `/internal/loyalty/conversation/recap?phone=${person.wa}`);
  await scenario("sem a função, nem a página nem a IA falam dela", async () => {
    equal([await shown(), await ask(lia)], [null, null]);
    await api("GET", "/v1/loyalty/recap", undefined, 404);
  });
  await scenario("ligada, mostra o ano dela e a IA acha o número", async () => {
    await flag([pro], true, "RECAP");
    const mine = await shown();
    if (season === null) return equal([mine, await ask(lia)], [null, null]);
    equal([mine.year, mine.visits, mine.topMonth, mine.favoriteService], [season, 4, 5, lash.name]);
    equal([(await ask(lia)).customerId, (await ask(poucas)).customerId], [lia.id, null]);
    ensure((await api("GET", "/v1/loyalty/recap")).customers >= 1, "a profissional não vê nenhuma");
  });
  await scenario("a profissional esconde e volta a mostrar; a vizinha não é tocada", async () => {
    equal((await api("PUT", "/v1/loyalty/recap", { on: false })).on, false);
    equal([await shown(), await ask(lia)], [null, null]);
    await world.call(neighbor, "GET", "/v1/loyalty/recap", undefined, 404);
    equal((await api("PUT", "/v1/loyalty/recap", { on: true })).on, true);
    equal((await shown()) !== null, season !== null);
  });
  await scenario("ligar a retrospectiva não mexe nas outras funções", async () => {
    await flag([pro], false, "RECAP");
    equal((await api("GET", "/v1/features")).enabled.sort(), ["LOYALTY", "REFERRAL"]);
    equal(await shown(), null);
  });
}

/** Medição do teste: a administração vê números, nunca nomes. */
async function measurement(world) {
  const { api, call, customer, pro, sweep, visit } = world;
  group = "Medição do teste";
  const read = async () => (await call(world.admin, "GET", `/v1/admin/users/${pro.userId}?range=1d`, undefined, 200));
  await scenario("cliente que passou a voltar antes puxa o número para baixo, e quem atrasa puxa para cima", async () => {
    // O programa foi ligado há 400 dias na simulação: antes disso é o "antes".
    const before = (await api("GET", "/v1/loyalty/measurement"));
    const fast = await customer("Rápida Medida");
    for (const day of [490, 460, 430, 395, 375, 355, 335, 315, 295, 275, 255, 235, 215, 195, 175, 155, 135, 115, 95, 75, 55, 35, 15]) await visit(fast, day);
    await sweep();
    const quick = await api("GET", "/v1/loyalty/measurement");
    equal([quick.compared - before.compared, quick.earlier - before.earlier], [1, 1]);
    const slow = await customer("Lenta Medida");
    for (const day of [440, 430, 420, 410, 300]) await visit(slow, day);
    await sweep();
    const late = await api("GET", "/v1/loyalty/measurement");
    equal([late.compared - quick.compared, late.later - quick.later], [1, 1]);
    ensure(late.changePercent > quick.changePercent, `${quick.changePercent} e ${late.changePercent}`);
    return `antes ${late.beforeDays} dias, depois ${late.afterDays} dias (${late.changePercent}%)`;
  });
  await scenario("a administração lê os mesmos números, sem nome nenhum", async () => {
    const detail = await read();
    equal(detail.loyalty, await api("GET", "/v1/loyalty/measurement"));
    ensure(!/Medida|Ana|Maria/u.test(JSON.stringify(detail.loyalty)), "vazou nome");
  });
  await scenario("conta que nunca ligou o cartão não tem medição", async () => {
    equal((await call(world.admin, "GET", `/v1/admin/users/${world.neighbor.userId}?range=1d`, undefined, 200)).loyalty, null);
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
  /** Dias marcados para este número, no fuso do estúdio. */
  const bookedDays = async (who) =>
    (
      await world.direct.scheduling.query(
        `SELECT to_char(a."startAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI') AS day
           FROM "Appointment" a JOIN "Customer" c ON c."id" = a."customerId"
          WHERE right(c."normalizedPhone", 8) = $1 AND a."status" = 'CONFIRMED' ORDER BY 1`,
        [who.wa.slice(-8)],
      )
    ).rows.map((row) => row.day);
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
    equal(await bookedDays(cris), [`${isoDay(4)} 10:00`], "dia marcado");
    const { rows } = await world.direct.scheduling.query(
      `SELECT i."serviceNameSnapshot" AS name, i."priceSnapshot"::int AS price FROM "AppointmentItem" i JOIN "Appointment" a ON a."id" = i."appointmentId" WHERE a."customerId" = $1 AND a."status" = 'CONFIRMED' ORDER BY 1`,
      [cris.id],
    );
    equal(rows, [{ name: "Extensão de cílios", price: 90 }, { name: "Hidratação", price: 0 }]);
  });
  await world.referral();
  await talk("indicação: o convite registra, a IA conta a oferta e marca com o desconto", async () => {
    const maria = await customer("Maria Indica");
    const nova = { name: "Nova Amiga", wa: world.stranger() };
    const reply = await say(nova, `Oi, Negocio-bella! Ganhei um presente e quero marcar um horário. Presente: ${await world.invite(maria)}`);
    ensure(/20/u.test(reply), `não contou a oferta: ${reply}`);
    ensure(!/maria/iu.test(reply), `contou quem indicou: ${reply}`);
    const rewardOf = async () => {
      const { rows } = await world.direct.scheduling.query(`SELECT r."appointmentId" AS id FROM "LoyaltyReward" r JOIN "Customer" c ON c."id" = r."customerId" WHERE right(c."normalizedPhone", 8) = $1 AND r."referralSide" = 'FRIEND'`, [nova.wa.slice(-8)]);
      return rows[0]?.id ?? null;
    };
    await say(nova, `quero extensão de cílios dia ${isoDay(5).slice(8)}/${isoDay(5).slice(5, 7)} às 14h`);
    for (const next of ["sim, pode ser", "sim, pode confirmar", "meu nome é Nova Amiga, pode marcar"]) {
      if (await rewardOf()) break;
      await say(nova, next);
    }
    ensure(await rewardOf(), "o desconto não foi para o horário");
    equal(await bookedDays(nova), [`${isoDay(5)} 14:00`], "dia marcado");
  });
  await talk("indicação: 'a Maria me indicou' fica anotado, sem promessa nem confirmação", async () => {
    await customer("Maria Clara");
    const nova = { name: "Outra Amiga", wa: world.stranger() };
    const reply = await say(nova, "oi! a Maria me indicou vocês, quanto custa a extensão de cílios?");
    const { pending } = await world.api("GET", "/v1/loyalty/referral-questions");
    equal(pending.some((item) => item.claimedName === "Maria"), true);
    ensure(!/clara|(é|e) (nossa )?cliente/iu.test(reply), `confirmou quem é cliente: ${reply}`);
  });
  await talk("indicação por código: a IA pergunta, e o código libera o desconto", async () => {
    await customer("Maria Rita");
    const maria = await customer("Maria Helena");
    const nova = { name: "Amiga Código", wa: world.stranger() };
    const asked = await say(nova, "oi, vim pela Maria, ela me indicou");
    ensure(/c[oó]digo/iu.test(asked), `não pediu o código: ${asked}`);
    const said = await world.shareCode(maria);
    const reply = await say(nova, `tenho, é ${said.slice(0, 5).toLowerCase()} ${said.slice(5)}`);
    ensure(/20/u.test(reply), `não contou o que ela ganha: ${reply}`);
    equal((await world.api("GET", `/v1/loyalty/customers/${maria.id}/referrals`)).referred.length, 1);
  });
  await talk("indicação por código: sem o código, basta o nome", async () => {
    await customer("Maria Lúcia");
    const nova = { name: "Amiga Nome", wa: world.stranger() };
    const asked = await say(nova, "oi! a Maria Lúcia me indicou");
    ensure(/c[oó]digo/iu.test(asked), `não pediu o código: ${asked}`);
    const reply = await say(nova, "não tenho o código não");
    ensure(!/R\$ ?20 .*(liberad|garantid)/iu.test(reply), `prometeu: ${reply}`);
    const { pending } = await world.api("GET", "/v1/loyalty/referral-questions");
    equal(pending.some((item) => item.claimedName === "Maria Lúcia"), true);
  });
  await talk("indicação: a cliente pede o convite e recebe o link que abre", async () => {
    const lia = await customer("Lia Convida");
    await visit(lia, 20);
    const reply = await say(lia, "quero indicar uma amiga, como funciona? me manda o convite");
    const token = /\/i\/([A-Z2-9]{10})/u.exec(reply)?.[1];
    ensure(token, `sem convite: ${reply}`);
    equal((await browser(world.baseUrl).request("POST", "/v1/referral-invite", { token })).status, 200);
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
  await world.flag([pro], true, ["LOYALTY", "REFERRAL", "RECAP"]);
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
  await world.referral();
  const referred = async (name, referrer, day) => {
    const friend = await customer(name);
    await world.post("/v1/loyalty/referrals", { friendCustomerId: friend.id, referrerId: people[referrer].id });
    await visit(friend, day, day > 0 ? {} : { status: "CONFIRMED", hour: 22 });
  };
  await referred("Duda Ferreira", "Ana Paula Martins", 6);
  await referred("Elisa Ramos", "Ana Paula Martins", 4);
  await referred("Fernanda Dias", "Bruna Alves", 0);
  await visit(await customer("Gabi Torres"), 1);
  await world.asAi("POST", "/internal/loyalty/conversation/referral", { phone: world.stranger(), name: "Helena", referredBy: "Marina" });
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
      convite: `${APP_ORIGIN}/i/${await world.invite(people["Ana Paula Martins"])}`,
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
