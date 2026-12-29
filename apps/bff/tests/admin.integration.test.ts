import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { buildApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { getPrisma } from "../src/lib/prisma.js";
import { PlatformMonitor, type PlatformSnapshot } from "../src/modules/admin/monitor.js";
import {
  ADMIN_COOKIE_NAME,
  createAccessLink,
} from "../src/modules/admin/session.js";
import { PlatformSources } from "../src/modules/admin/sources.js";
import {
  ALLOWED_ORIGIN,
  assertDisposableTarget,
  browserMutation,
  browserRead,
  cleanupBusinesses,
  cookieValue,
  csrfTokenValue,
  registerBusiness,
  RUN_INTEGRATION,
  type SessionHandle,
} from "./helpers/integration.js";

/** Área administrativa (D-245) contra PostgreSQL real, com os serviços simulados. */
const ADMIN = "admin@example.invalid";
const PASSWORD = "Somente-integracao-123";

let app: FastifyInstance;
let account: SessionHandle;
let admin: { cookie: string; csrf: string };
const created: SessionHandle[] = [];

const messages = {
  inbound: 4,
  aiReplies: 3,
  automated: 1,
  owner: 2,
  failed: 0,
  held: 0,
  conversations: 2,
  aiConversations: 1,
};
const calls = {
  calls: 5,
  errors: 0,
  unpriced: 0,
  inputTokens: 1_000,
  cachedInputTokens: 0,
  outputTokens: 100,
  audioSeconds: 0,
  costUsd: 0.25,
};

function stubSources(tenantId: string) {
  const proto = PlatformSources.prototype;
  vi.spyOn(proto, "aiUsage").mockResolvedValue({
    totals: {
      ...messages,
      ...calls,
      latencyP50Ms: 900,
      latencyP95Ms: 2_000,
      handoffs: 1,
    },
    series: [],
    byModel: [],
    byKind: [],
    tenants: [{ tenantId, ...messages, ...calls }],
    costTrackedSince: "2026-12-29T00:00:00.000Z",
  });
  vi.spyOn(proto, "schedulingUsage").mockResolvedValue({
    totals: {
      bookedByAi: 1,
      bookedByOwner: 2,
      completed: 2,
      customersServed: 2,
      newCustomers: 1,
      remindersSent: 1,
    },
    bookingSeries: [],
    servedSeries: [],
    bookingTenants: [{ tenantId, bookedByAi: 1, bookedByOwner: 2 }],
    servedTenants: [{ tenantId, completed: 2, customersServed: 2 }],
    customerTenants: [{ tenantId, customers: 9 }],
  });
  vi.spyOn(proto, "aiBookedTenants").mockResolvedValue([tenantId]);
  vi.spyOn(proto, "connectedInstances").mockResolvedValue(new Set());
  vi.spyOn(proto, "connectionEvents").mockResolvedValue([]);
  vi.spyOn(proto, "aiCostSince").mockResolvedValue(1);
  vi.spyOn(proto, "evolutionHealth").mockResolvedValue();
  vi.spyOn(proto, "aiHealth").mockRejectedValue(new Error("fora do ar"));
  vi.spyOn(proto, "schedulingHealth").mockRejectedValue(new Error("fora"));
  vi.spyOn(proto, "platformWhatsapp").mockResolvedValue({
    state: "CONNECTED",
    instanceId: "platform",
    expectedEnding: "9817",
    connectedEnding: "9817",
    qrcode: null,
  });
  return vi.spyOn(proto, "setSuspended").mockResolvedValue();
}

const adminRead = () => ({ cookie: `${ADMIN_COOKIE_NAME}=${admin.cookie}` });
const adminMutation = () => ({
  ...adminRead(),
  origin: env.ADMIN_ORIGIN,
  [env.CSRF_HEADER_NAME]: admin.csrf,
});

async function enter(): Promise<{ cookie: string; csrf: string }> {
  const link = await createAccessLink(ADMIN);
  const response = await app.inject({
    method: "POST",
    url: "/v1/admin/auth/set-password",
    headers: { origin: env.ADMIN_ORIGIN },
    payload: { token: link!.split("#")[1], password: PASSWORD },
  });
  expect(response.statusCode).toBe(200);
  return {
    cookie: cookieValue(response, ADMIN_COOKIE_NAME),
    csrf: csrfTokenValue(response),
  };
}

describe.skipIf(!RUN_INTEGRATION)("área administrativa", () => {
  beforeAll(async () => {
    app = await buildApp();
    await assertDisposableTarget();
    env.ADMIN_EMAILS = ADMIN;
    account = await registerBusiness(app, "admin-target");
    created.push(account);
    await app.inject({
      url: "/v1/auth/session",
      headers: browserRead(account),
    });
    await vi.waitFor(async () =>
      expect(
        await getPrisma().userActivityHour.count({
          where: { userId: account.userId },
        }),
      ).toBe(1),
    );
    admin = await enter();
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    env.ADMIN_EMAILS = ADMIN;
  });

  afterAll(async () => {
    if (!app) return;
    env.ADMIN_EMAILS = "";
    const prisma = getPrisma();
    await prisma.platformAdmin.deleteMany({ where: { email: ADMIN } });
    await prisma.platformAdminAction.deleteMany({
      where: { adminEmail: ADMIN },
    });
    await prisma.aiBalanceReading.deleteMany({ where: { createdBy: ADMIN } });
    await prisma.platformIncident.deleteMany({});
    await prisma.serviceHealthHour.deleteMany({});
    await cleanupBusinesses(created);
    await app.close();
  });

  describe("entrada", () => {
    it("sem ADMIN_EMAILS a área não existe", async () => {
      env.ADMIN_EMAILS = "";
      const login = await app.inject({
        method: "POST",
        url: "/v1/admin/auth/login",
        headers: { origin: env.ADMIN_ORIGIN },
        payload: { email: ADMIN, password: PASSWORD },
      });
      expect(login.statusCode).toBe(404);
      const read = await app.inject({
        url: "/v1/admin/users",
        headers: adminRead(),
      });
      expect(read.statusCode).toBe(404);
    });

    it("a sessão do app não abre a área, nem a dela abre o app", async () => {
      const asOwner = await app.inject({
        url: "/v1/admin/users",
        headers: browserRead(account),
      });
      expect(asOwner.statusCode).toBe(401);
      const asAdmin = await app.inject({
        url: "/v1/auth/session",
        headers: adminRead(),
      });
      expect(asAdmin.statusCode).toBe(401);
    });

    it("tirar o e-mail da lista encerra a sessão já aberta", async () => {
      env.ADMIN_EMAILS = "outra@example.invalid";
      const response = await app.inject({
        url: "/v1/admin/auth/session",
        headers: adminRead(),
      });
      expect(response.statusCode).toBe(401);
    });

    it("o link só vale para quem está na lista e só uma vez", async () => {
      expect(await createAccessLink("intruso@example.invalid")).toBeNull();
      const token = (await createAccessLink(ADMIN))!.split("#")[1];
      const use = () =>
        app.inject({
          method: "POST",
          url: "/v1/admin/auth/set-password",
          headers: { origin: env.ADMIN_ORIGIN },
          payload: { token, password: PASSWORD },
        });
      const first = await use();
      expect(first.statusCode).toBe(200);
      // Senha nova derruba a sessão anterior; a suíte segue com a nova.
      const old = await app.inject({
        url: "/v1/admin/auth/session",
        headers: adminRead(),
      });
      expect(old.statusCode).toBe(401);
      admin = {
        cookie: cookieValue(first, ADMIN_COOKIE_NAME),
        csrf: csrfTokenValue(first),
      };
      expect((await use()).statusCode).toBe(400);
    });

    it("senha errada e e-mail desconhecido respondem igual", async () => {
      const attempt = (email: string) =>
        app.inject({
          method: "POST",
          url: "/v1/admin/auth/login",
          headers: { origin: env.ADMIN_ORIGIN },
          payload: { email, password: "Errada-123456" },
        });
      const wrong = await attempt(ADMIN);
      const unknown = await attempt("ninguem@example.invalid");
      expect(wrong.statusCode).toBe(401);
      expect(unknown.statusCode).toBe(401);
      expect(unknown.json().error).toEqual(wrong.json().error);
    });

    it("mutação exige a origem da área e o token de CSRF", async () => {
      const suspend = stubSources(account.tenantId);
      const attempt = (headers: Record<string, string>) =>
        app.inject({
          method: "POST",
          url: `/v1/admin/users/${account.userId}/suspend`,
          headers,
          payload: { reason: "teste" },
        });
      const fromApp = await attempt({
        ...adminMutation(),
        origin: ALLOWED_ORIGIN,
      });
      expect(fromApp.json().error.code).toBe("CSRF_ORIGIN_REJECTED");
      const withoutToken = await attempt({
        ...adminRead(),
        origin: env.ADMIN_ORIGIN,
      });
      expect(withoutToken.json().error.code).toBe("CSRF_TOKEN_REJECTED");
      expect(suspend).not.toHaveBeenCalled();
    });

    it("o CORS separa as duas telas", async () => {
      const allowed = async (url: string, origin: string) =>
        (await app.inject({ url, headers: { origin } })).headers[
          "access-control-allow-origin"
        ];
      expect(await allowed("/v1/admin/auth/session", env.ADMIN_ORIGIN)).toBe(
        env.ADMIN_ORIGIN,
      );
      expect(await allowed("/v1/auth/session", ALLOWED_ORIGIN)).toBe(
        ALLOWED_ORIGIN,
      );
      expect(await allowed("/v1/auth/session", env.ADMIN_ORIGIN)).not.toBe(
        env.ADMIN_ORIGIN,
      );
      expect(await allowed("/v1/admin/auth/session", ALLOWED_ORIGIN)).not.toBe(
        ALLOWED_ORIGIN,
      );
    });
  });

  describe("leituras", () => {
    it.each(["1d", "7d", "30d", "365d"])(
      "a visão geral responde em %s",
      async (range) => {
        stubSources(account.tenantId);
        const response = await app.inject({
          url: `/v1/admin/overview?range=${range}`,
          headers: adminRead(),
        });
        expect(response.statusCode).toBe(200);
        const { data } = response.json();
        expect(data.totals).toMatchObject({ aiReplies: 3, bookedByAi: 1 });
        expect(data.totals.newUsers).toBeGreaterThanOrEqual(1);
        // Abrir o app conta como atividade.
        expect(data.totals.activeUsers).toBeGreaterThanOrEqual(1);
        expect(data.attention.map((item: { key: string }) => item.key)).toEqual(
          expect.arrayContaining([
            "service:ai-orchestrator",
            "service:scheduling-service",
          ]),
        );
      },
    );

    it("serviço fora do ar tira só a parte dele", async () => {
      stubSources(account.tenantId);
      vi.spyOn(PlatformSources.prototype, "aiUsage").mockRejectedValue(
        new Error("fora do ar"),
      );
      const response = await app.inject({
        url: "/v1/admin/overview",
        headers: adminRead(),
      });
      expect(response.statusCode).toBe(200);
      expect(response.json().data).toMatchObject({
        missing: ["ai"],
        totals: { aiReplies: 0, bookedByAi: 1 },
      });
    });

    it("a lista de contas junta consumo, busca e ordena", async () => {
      stubSources(account.tenantId);
      const response = await app.inject({
        url: `/v1/admin/users?range=7d&sort=cost&search=${encodeURIComponent(account.email.toUpperCase())}`,
        headers: adminRead(),
      });
      expect(response.statusCode).toBe(200);
      const { data } = response.json();
      expect(data.total).toBe(1);
      expect(data.items[0]).toMatchObject({
        id: account.userId,
        status: "ONBOARDING",
        whatsapp: "NONE",
        customers: 9,
        usage: { costUsd: 0.25, aiReplies: 3, customersServed: 2 },
      });
      expect(data.items[0].lastSeenAt).not.toBeNull();
    });

    it("o detalhe responde, e conta inexistente é 404", async () => {
      stubSources(account.tenantId);
      const found = await app.inject({
        url: `/v1/admin/users/${account.userId}?range=30d`,
        headers: adminRead(),
      });
      expect(found.statusCode).toBe(200);
      expect(found.json().data.series).toHaveLength(30);
      const missing = await app.inject({
        url: "/v1/admin/users/nao-existe",
        headers: adminRead(),
      });
      expect(missing.statusCode).toBe(404);
    });

    it("consumo, saúde, WhatsApp e registro respondem", async () => {
      stubSources(account.tenantId);
      for (const path of ["ai-usage", "health", "whatsapp", "actions"]) {
        const response = await app.inject({
          url: `/v1/admin/${path}?range=7d`,
          headers: adminRead(),
        });
        expect(response.statusCode, path).toBe(200);
        expect(response.headers["cache-control"]).toBe("no-store");
      }
    });

    it("o saldo informado vira estimativa", async () => {
      stubSources(account.tenantId);
      const response = await app.inject({
        method: "POST",
        url: "/v1/admin/ai-balance",
        headers: adminMutation(),
        payload: { amountUsd: 5 },
      });
      expect(response.statusCode).toBe(200);
      expect(response.json().data).toMatchObject({
        estimatedUsd: 4,
        reading: { amountUsd: 5, createdBy: ADMIN },
      });
    });
  });

  describe("inativar e reativar", () => {
    const act = (path: string, payload = {}) =>
      app.inject({
        method: "POST",
        url: `/v1/admin/users/${account.userId}/${path}`,
        headers: adminMutation(),
        payload,
      });
    const loginAgain = () =>
      app.inject({
        method: "POST",
        url: "/v1/auth/login",
        headers: { origin: ALLOWED_ORIGIN },
        payload: { email: account.email, password: account.password },
      });

    it("sem a IA, nada muda: a conta não fica parada pela metade", async () => {
      stubSources(account.tenantId).mockRejectedValue(new Error("fora do ar"));
      const response = await act("suspend", { reason: "teste de falha" });
      expect(response.statusCode).toBeGreaterThanOrEqual(500);
      expect((await loginAgain()).statusCode).toBe(200);
    });

    it("para a IA, derruba as sessões e recusa o login; reativar devolve", async () => {
      const suspend = stubSources(account.tenantId);
      expect(
        (await act("suspend", { reason: "pagamento em aberto" })).statusCode,
      ).toBe(200);
      expect(suspend).toHaveBeenLastCalledWith(account.tenantId, true);

      const old = await app.inject({
        url: "/v1/auth/session",
        headers: browserRead(account),
      });
      expect(old.statusCode).toBe(401);
      const refused = await loginAgain();
      expect(refused.statusCode).toBe(403);
      expect(refused.json().error.code).toBe("ACCOUNT_SUSPENDED");
      const wrongPassword = await app.inject({
        method: "POST",
        url: "/v1/auth/login",
        headers: { origin: ALLOWED_ORIGIN },
        payload: { email: account.email, password: "Errada-123" },
      });
      expect(wrongPassword.statusCode).toBe(401);

      expect((await act("reactivate")).statusCode).toBe(200);
      expect(suspend).toHaveBeenLastCalledWith(account.tenantId, false);
      expect((await loginAgain()).statusCode).toBe(200);

      const actions = await app.inject({
        url: "/v1/admin/actions",
        headers: adminRead(),
      });
      expect(
        actions
          .json()
          .data.items.map((item: { action: string }) => item.action),
      ).toEqual(
        expect.arrayContaining(["user.reactivated", "user.suspended"]),
      );
    });

    it("encerrar as sessões não impede entrar de novo", async () => {
      stubSources(account.tenantId);
      const session = await loginAgain();
      const headers = {
        cookie: `${env.SESSION_COOKIE_NAME}=${cookieValue(session, env.SESSION_COOKIE_NAME)}`,
      };
      expect((await act("sign-out")).statusCode).toBe(200);
      const read = await app.inject({ url: "/v1/auth/session", headers });
      expect(read.statusCode).toBe(401);
      expect((await loginAgain()).statusCode).toBe(200);
    });

    it("a profissional não alcança estas rotas", async () => {
      const response = await app.inject({
        method: "POST",
        url: `/v1/admin/users/${account.userId}/suspend`,
        headers: browserMutation(account),
        payload: { reason: "teste" },
      });
      expect(response.statusCode).toBe(401);
    });
  });

  describe("vigia", () => {
    it("abre na segunda falha seguida, uma vez só, e fecha quando volta", async () => {
      await getPrisma().platformIncident.deleteMany({});
      await getPrisma().serviceHealthHour.deleteMany({});
      const monitor = new PlatformMonitor({ warn: () => undefined });
      let status: "UP" | "DOWN" = "DOWN";
      vi.spyOn(monitor, "snapshot").mockImplementation(
        async () =>
          ({
            checkedAt: new Date(),
            probes: [
              {
                service: "evolution-go",
                status,
                latencyMs: 40,
                detail: null,
              },
            ],
            ai: null,
            scheduling: null,
            host: { diskFreeBytes: null, diskTotalBytes: null },
            lowBalance: null,
          }) as unknown as PlatformSnapshot,
      );
      const open = () =>
        getPrisma().platformIncident.count({ where: { closedAt: null } });

      await monitor.run();
      expect(await open()).toBe(0);
      await monitor.run();
      await monitor.run();
      expect(await open()).toBe(1);
      status = "UP";
      await monitor.run();
      expect(await open()).toBe(0);
      expect(await getPrisma().platformIncident.count()).toBe(1);

      const hours = await getPrisma().serviceHealthHour.findMany();
      expect(hours.reduce((sum, row) => sum + row.checks, 0)).toBe(4);
      expect(hours.reduce((sum, row) => sum + row.failures, 0)).toBe(3);
    });
  });
});
