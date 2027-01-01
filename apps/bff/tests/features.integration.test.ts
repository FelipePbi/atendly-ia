import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { buildApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { getPrisma } from "../src/lib/prisma.js";
import {
  ADMIN_COOKIE_NAME,
  createAccessLink,
} from "../src/modules/admin/session.js";
import { PlatformSources } from "../src/modules/admin/sources.js";
import {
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

/**
 * Funções liberadas pela área administrativa (D-248), contra PostgreSQL real:
 * quem liga, o que o app da profissional passa a ver e o aviso que ela recebe.
 */
const ADMIN = "flags@example.invalid";
const PASSWORD = "Somente-integracao-123";

describe.skipIf(!RUN_INTEGRATION)("funções por conta", () => {
  let app: FastifyInstance;
  let ana: SessionHandle;
  let bia: SessionHandle;
  let admin: { cookie: string; csrf: string };
  let projected: Array<[string, string, boolean]>;

  const change = (userIds: string[], enabled: boolean, feature = "LOYALTY") =>
    app
      .inject({
        method: "POST",
        url: `/v1/admin/features/${feature}`,
        headers: {
          cookie: `${ADMIN_COOKIE_NAME}=${admin.cookie}`,
          origin: env.ADMIN_ORIGIN,
          [env.CSRF_HEADER_NAME]: admin.csrf,
        },
        payload: { userIds, enabled },
      })
      .then((response) => ({
        status: response.statusCode,
        data: response.json<{
          data?: { changed: string[]; unchanged: string[]; failed: string[] };
        }>().data,
      }));
  const enabledFor = async (session: SessionHandle) =>
    (
      await app.inject({ url: "/v1/features", headers: browserRead(session) })
    ).json<{ data: { enabled: string[] } }>().data.enabled;
  const program = async (session: SessionHandle) =>
    (
      await app.inject({
        url: "/v1/loyalty/program",
        headers: browserRead(session),
      })
    ).statusCode;
  const notices = (session: SessionHandle) =>
    getPrisma().tenantNotification.findMany({
      where: {
        tenantId: session.tenantId,
        kind: { in: ["FEATURE_ENABLED", "FEATURE_DISABLED"] },
      },
      orderBy: { occurredAt: "asc" },
      select: { kind: true, payload: true, readAt: true },
    });

  beforeAll(async () => {
    app = await buildApp();
    await assertDisposableTarget();
    env.ADMIN_EMAILS = ADMIN;
    ana = await registerBusiness(app, "flag-ana");
    bia = await registerBusiness(app, "flag-bia");
    const link = await createAccessLink(ADMIN);
    const entered = await app.inject({
      method: "POST",
      url: "/v1/admin/auth/set-password",
      headers: { origin: env.ADMIN_ORIGIN },
      payload: { token: link!.split("#")[1], password: PASSWORD },
    });
    admin = {
      cookie: cookieValue(entered, ADMIN_COOKIE_NAME),
      csrf: csrfTokenValue(entered),
    };
  });
  beforeEach(async () => {
    vi.restoreAllMocks();
    env.ADMIN_EMAILS = ADMIN;
    projected = [];
    vi.spyOn(PlatformSources.prototype, "setLoyaltyAccess").mockImplementation(
      async (tenantId, feature, enabled) => {
        projected.push([tenantId, feature, enabled]);
      },
    );
    for (const { tenantId } of [ana, bia]) {
      await getPrisma().tenantFeature.deleteMany({ where: { tenantId } });
      await getPrisma().tenantNotification.deleteMany({ where: { tenantId } });
    }
    await getPrisma().platformAdminAction.deleteMany({
      where: { adminEmail: ADMIN },
    });
  });
  afterAll(async () => {
    if (!app) return;
    env.ADMIN_EMAILS = "";
    await getPrisma().platformAdmin.deleteMany({ where: { email: ADMIN } });
    await getPrisma().platformAdminAction.deleteMany({
      where: { adminEmail: ADMIN },
    });
    await cleanupBusinesses([ana, bia]);
    await app.close();
  });

  it("conta nova nasce sem a função, e as rotas dela não existem", async () => {
    expect(await enabledFor(ana)).toEqual([]);
    expect(await program(ana)).toBe(404);
  });

  it("liga para uma conta só: o app dela muda na hora, a vizinha fica igual", async () => {
    expect(await change([ana.userId], true)).toEqual({
      status: 200,
      data: { changed: [ana.userId], unchanged: [], failed: [] },
    });
    expect(await enabledFor(ana)).toEqual(["LOYALTY"]);
    expect(await enabledFor(bia)).toEqual([]);
    // Passou da trava: sem agenda no teste, quem falha é a leitura dela.
    expect(await program(ana)).toBe(502);
    expect(await program(bia)).toBe(404);
    expect(projected).toEqual([[ana.tenantId, "LOYALTY", true]]);
  });

  // Pedido do usuário (D-250): cartão e indicação ligam e desligam separados.
  it("cartão e indicação são funções separadas; prêmio vale com qualquer uma", async () => {
    const reach = async () =>
      Promise.all(
        ["/v1/loyalty/program", "/v1/loyalty/referral-program", "/v1/loyalty/overview"].map(
          async (url) =>
            (await app.inject({ url, headers: browserRead(ana) })).statusCode !== 404,
        ),
      );
    expect(await reach()).toEqual([false, false, false]);
    await change([ana.userId], true, "REFERRAL");
    expect([await enabledFor(ana), await reach()]).toEqual([
      ["REFERRAL"],
      [false, true, true],
    ]);
    await change([ana.userId], true);
    expect(await reach()).toEqual([true, true, true]);
    await change([ana.userId], false, "REFERRAL");
    expect(await reach()).toEqual([true, false, true]);
    await change([ana.userId], false);
    expect(await reach()).toEqual([false, false, false]);
  });

  it("dois toques juntos valem um, e liga-desliga junto não deixa os dois lados diferentes", async () => {
    vi.spyOn(PlatformSources.prototype, "setLoyaltyAccess").mockImplementation(
      async (tenantId, feature, enabled) => {
        // Agenda lenta: sem trava, as respostas se cruzavam.
        await new Promise((resolve) => setTimeout(resolve, enabled ? 120 : 20));
        projected.push([tenantId, feature, enabled]);
      },
    );
    await Promise.all([1, 2, 3].map(() => change([ana.userId], true)));
    expect(projected).toHaveLength(1);
    expect(await notices(ana)).toHaveLength(1);
    await Promise.all([change([ana.userId], false), change([ana.userId], true)]);
    const last = projected.at(-1)?.[2];
    expect((await enabledFor(ana)).includes("LOYALTY")).toBe(last);
  });

  it("várias de uma vez; repetir não muda nem avisa de novo", async () => {
    await change([ana.userId], true);
    const both = await change([ana.userId, bia.userId, bia.userId], true);
    expect(both.data).toEqual({
      changed: [bia.userId],
      unchanged: [ana.userId],
      failed: [],
    });
    expect(await notices(ana)).toHaveLength(1);
    expect(await notices(bia)).toHaveLength(1);
  });

  it("cada mudança vira um aviso não lido na central dela", async () => {
    await change([ana.userId], true);
    await change([ana.userId], false);
    await change([ana.userId], true);
    expect(await notices(ana)).toEqual(
      ["FEATURE_ENABLED", "FEATURE_DISABLED", "FEATURE_ENABLED"].map(
        (kind) => ({ kind, payload: { feature: "LOYALTY" }, readAt: null }),
      ),
    );
    const list = await app.inject({
      url: "/v1/notifications",
      headers: browserRead(ana),
    });
    expect(list.statusCode).toBe(200);
    expect(list.body).toContain("FEATURE_DISABLED");
    expect(await enabledFor(ana)).toEqual(["LOYALTY"]);
  });

  // Dizer que desligou com a IA ainda falando do cartão seria mentira.
  it("sem a agenda responder, nada muda, e as outras contas seguem", async () => {
    vi.spyOn(PlatformSources.prototype, "setLoyaltyAccess").mockImplementation(
      async (tenantId) => {
        if (tenantId === ana.tenantId) throw new Error("fora do ar");
      },
    );
    const result = await change([ana.userId, bia.userId, "nao-existe"], true);
    expect(result.data).toEqual({
      changed: [bia.userId],
      unchanged: [],
      failed: [ana.userId, "nao-existe"],
    });
    expect(await enabledFor(ana)).toEqual([]);
    expect(await notices(ana)).toEqual([]);
  });

  // A resposta da agenda é `{ ok: true }`, sem envelope: a simulação de
  // 2026-12-29 mostrou a função que nunca ligava, com os dois lados testados
  // separados e os dois verdes.
  it("fala com a agenda pelo contrato de verdade", async () => {
    vi.restoreAllMocks();
    const seen: unknown[] = [];
    vi.stubGlobal("fetch", async (url: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(url as RequestInfo, init);
      seen.push([
        `${request.method} ${new URL(request.url).pathname}`,
        await request.json(),
      ]);
      return Response.json({ ok: true });
    });
    try {
      expect((await change([ana.userId], true)).data?.changed).toEqual([
        ana.userId,
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(seen).toEqual([
      [
        "PUT /internal/platform/loyalty-access",
        { tenantId: ana.tenantId, feature: "LOYALTY", enabled: true },
      ],
    ]);
  });

  // Quem envia é a IA (D-284): sem configuração dela, nada foi ligado.
  it("horários em botões vão para a IA, e sem IA configurada a tela não diz que ligou", async () => {
    const seen: unknown[] = [];
    vi.stubGlobal("fetch", async (url: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(url as RequestInfo, init);
      const body = (await request.json()) as { tenantId: string };
      seen.push([`${request.method} ${new URL(request.url).pathname}`, body]);
      return Response.json({ ok: true, applied: body.tenantId === ana.tenantId });
    });
    try {
      expect(
        (await change([ana.userId, bia.userId], true, "TIME_BUTTONS")).data,
      ).toEqual({
        changed: [ana.userId],
        unchanged: [],
        failed: [bia.userId],
      });
    } finally {
      vi.unstubAllGlobals();
    }
    expect(seen[0]).toEqual([
      "PUT /internal/platform/time-buttons",
      { tenantId: ana.tenantId, enabled: true },
    ]);
    expect(projected).toEqual([]);
    expect(await enabledFor(ana)).toEqual(["TIME_BUTTONS"]);
    expect(await enabledFor(bia)).toEqual([]);
  });

  it("a administração vê quem tem, quem mudou e quando", async () => {
    await change([ana.userId], true);
    const read = (url: string) =>
      app
        .inject({ url, headers: { cookie: `${ADMIN_COOKIE_NAME}=${admin.cookie}` } })
        .then((response) => response.json<{ data: Record<string, unknown> }>().data);
    const list = (await read("/v1/admin/features")) as {
      accounts: Array<{ userId: string; enabled: string[] }>;
    };
    const of = (session: SessionHandle) =>
      list.accounts.find((item) => item.userId === session.userId)?.enabled;
    expect([of(ana), of(bia)]).toEqual([["LOYALTY"], []]);
    expect(await read(`/v1/admin/users/${ana.userId}`)).toMatchObject({
      features: [
        { feature: "LOYALTY", enabled: true, changedBy: ADMIN },
        { feature: "REFERRAL", enabled: false, changedBy: null },
        { feature: "RECAP", enabled: false, changedBy: null },
        { feature: "TIME_BUTTONS", enabled: false, changedBy: null },
      ],
      actions: [{ action: "feature.enabled", detail: "LOYALTY" }],
    });
    expect(await read(`/v1/admin/users/${bia.userId}`)).toMatchObject({
      features: [
        { enabled: false, changedAt: null },
        { enabled: false, changedAt: null },
        { enabled: false, changedAt: null },
        { enabled: false, changedAt: null },
      ],
    });
  });

  it("função desconhecida e lista vazia são recusadas; a profissional não muda a própria", async () => {
    expect((await change([ana.userId], true, "TURBO")).status).toBe(400);
    expect((await change([], true)).status).toBe(400);
    const own = await app.inject({
      method: "POST",
      url: "/v1/admin/features/LOYALTY",
      headers: browserMutation(ana),
      payload: { userIds: [ana.userId], enabled: true },
    });
    expect([401, 403]).toContain(own.statusCode);
    expect(await enabledFor(ana)).toEqual([]);
  });
});
