import type { FastifyInstance, LightMyRequestResponse } from "fastify";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { buildApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { DEVICE_COOKIE_NAME } from "../src/lib/auth-throttle.js";
import { withDbScope } from "../src/lib/db-scope.js";
import { getPrisma } from "../src/lib/prisma.js";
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

/** Senha temporária de suporte (D-259) contra PostgreSQL real. */
const ADMIN = "suporte@example.invalid";
const created: SessionHandle[] = [];
let app: FastifyInstance;
let admin: { cookie: string; csrf: string };
let owner: SessionHandle;
let other: SessionHandle;

const adminHeaders = () => ({
  cookie: `${ADMIN_COOKIE_NAME}=${admin.cookie}`,
  origin: env.ADMIN_ORIGIN,
  [env.CSRF_HEADER_NAME]: admin.csrf,
});
const adminPost = (path: string, payload: object = {}) =>
  app.inject({
    method: "POST",
    url: `/v1/admin/users/${path}`,
    headers: adminHeaders(),
    payload,
  });
// Um IP por entrada: o limite por IP tem teste próprio.
let address = 0;
const signIn = (email: string, password: string) =>
  app.inject({
    method: "POST",
    remoteAddress: `10.0.0.${++address}`,
    url: "/v1/auth/login",
    headers: { origin: ALLOWED_ORIGIN },
    payload: { email, password },
  });

async function generate(target = owner, reason?: string): Promise<string> {
  const response = await adminPost(`${target.userId}/support-password`, {
    reason,
  });
  expect(response.statusCode).toBe(200);
  return response.json().data.password as string;
}

function handle(response: LightMyRequestResponse): SessionHandle {
  expect(response.statusCode).toBe(200);
  return {
    ...owner,
    sessionCookie: cookieValue(response, env.SESSION_COOKIE_NAME),
    csrfToken: csrfTokenValue(response),
  };
}
const enter = async () => handle(await signIn(owner.email, await generate()));
const session = (as: SessionHandle) =>
  app.inject({ url: "/v1/auth/session", headers: browserRead(as) });

describe.skipIf(!RUN_INTEGRATION)("senha temporária de suporte", () => {
  beforeAll(async () => {
    app = await buildApp();
    await assertDisposableTarget();
    env.ADMIN_EMAILS = ADMIN;
    owner = await registerBusiness(app, "support-owner");
    other = await registerBusiness(app, "support-other");
    created.push(owner, other);
    const link = await createAccessLink(ADMIN);
    const response = await app.inject({
      method: "POST",
      url: "/v1/admin/auth/set-password",
      headers: { origin: env.ADMIN_ORIGIN },
      payload: {
        token: link!.split("#")[1],
        password: "Somente-integracao-123",
      },
    });
    admin = {
      cookie: cookieValue(response, ADMIN_COOKIE_NAME),
      csrf: csrfTokenValue(response),
    };
  });

  beforeEach(() => {
    env.ADMIN_EMAILS = ADMIN;
  });

  afterAll(async () => {
    if (!app) return;
    env.ADMIN_EMAILS = "";
    await getPrisma().platformAdmin.deleteMany({ where: { email: ADMIN } });
    await getPrisma().platformAdminAction.deleteMany({
      where: { adminEmail: ADMIN },
    });
    await cleanupBusinesses(created);
    await app.close();
  });

  it("só a administração gera, e a conta não recebe a senha de volta", async () => {
    const url = `/v1/admin/users/${owner.userId}/support-password`;
    const anonymous = await app.inject({
      method: "POST",
      url,
      headers: { origin: env.ADMIN_ORIGIN },
      payload: {},
    });
    expect(anonymous.statusCode).toBe(401);
    const asOwner = await app.inject({
      method: "POST",
      url,
      headers: browserMutation(owner),
      payload: {},
    });
    expect(asOwner.statusCode).toBe(401);
    const withoutCsrf = await app.inject({
      method: "POST",
      url,
      headers: { ...adminHeaders(), [env.CSRF_HEADER_NAME]: "" },
      payload: {},
    });
    expect(withoutCsrf.statusCode).toBe(403);
    expect((await adminPost("nao-existe/support-password")).statusCode).toBe(
      404,
    );
    expect(await getPrisma().supportAccess.count()).toBe(0);
  });

  it("guarda só o hash e responde o que a tela mostra", async () => {
    const response = await adminPost(`${owner.userId}/support-password`, {
      reason: "Agenda não abre",
    });
    const { data } = response.json();
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(data).toMatchObject({ email: owner.email, sessionMinutes: 60 });
    expect(data.password).toMatch(/^([2-9A-HJ-NP-Z]{4}-){3}[2-9A-HJ-NP-Z]{4}$/u);
    const minutes = (Date.parse(data.expiresAt) - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(14);
    expect(minutes).toBeLessThanOrEqual(15);
    const rows = JSON.stringify([
      await getPrisma().supportAccess.findMany(),
      await getPrisma().platformAdminAction.findMany(),
    ]);
    expect(rows).toContain("Agenda não abre");
    expect(rows).not.toContain(data.password);
    expect(rows).not.toContain(data.password.replaceAll("-", ""));
  });

  it("entra na conta por uma hora, marcada, e vale uma vez", async () => {
    const password = await generate();
    const first = await signIn(
      owner.email,
      ` ${password.toLowerCase().replaceAll("-", " ")} `,
    );
    const support = handle(first);
    // O aparelho da administração não vira aparelho conhecido da dona.
    expect(cookieValue(first, DEVICE_COOKIE_NAME)).toBe("");

    const read = (await session(support)).json().data;
    expect(read.tenant.id).toBe(owner.tenantId);
    const minutes =
      (Date.parse(read.supportAccess.expiresAt) - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(59);
    expect(minutes).toBeLessThanOrEqual(60);

    expect((await signIn(owner.email, password)).statusCode).toBe(401);
    // A dona segue com a sessão e a senha dela, sem marca nenhuma.
    expect((await session(owner)).json().data.supportAccess).toBeNull();
    expect((await signIn(owner.email, owner.password)).statusCode).toBe(200);
  });

  it("duas entradas ao mesmo tempo: só uma passa", async () => {
    const password = await generate();
    const codes = (
      await Promise.all([1, 2, 3].map(() => signIn(owner.email, password)))
    ).map((response) => response.statusCode);
    expect(codes.sort()).toEqual([200, 401, 401]);
  });

  it("não abre outra conta", async () => {
    const password = await generate(owner);
    expect((await signIn(other.email, password)).statusCode).toBe(401);
    expect((await signIn(owner.email, password)).statusCode).toBe(200);
  });

  it("vencida, substituída ou cancelada não entra", async () => {
    const expired = await generate();
    await getPrisma().supportAccess.updateMany({
      where: { userId: owner.userId, usedAt: null },
      data: { expiresAt: new Date(Date.now() - 1_000) },
    });
    expect((await signIn(owner.email, expired)).statusCode).toBe(401);

    const replaced = await generate();
    const current = await generate();
    expect((await signIn(owner.email, replaced)).statusCode).toBe(401);
    expect((await signIn(owner.email, current)).statusCode).toBe(200);

    const cancelled = await generate(other);
    await adminPost(`${other.userId}/sign-out`);
    expect((await signIn(other.email, cancelled)).statusCode).toBe(401);
  });

  it("sair da lista de administradores encerra o acesso na hora", async () => {
    const support = await enter();
    const unused = await generate();
    expect((await session(support)).statusCode).toBe(200);
    env.ADMIN_EMAILS = "outra@example.invalid";
    expect((await session(support)).statusCode).toBe(401);
    expect((await signIn(owner.email, unused)).statusCode).toBe(401);
  });

  it("não troca a senha, não derruba a dona e não mexe na exclusão", async () => {
    const support = await enter();
    const attempts = [
      ["PATCH", "/v1/auth/password"],
      ["PATCH", "/v1/auth/p%61ssword"],
      ["POST", "/v1/auth/logout-all"],
      ["POST", "/v1/account/deletion"],
      ["DELETE", "/v1/account/deletion"],
    ] as const;
    for (const [method, url] of attempts) {
      const response = await app.inject({
        method,
        url,
        headers: browserMutation(support),
        ...(method === "DELETE" ? {} : { payload: {} }),
      });
      expect(response.statusCode, `${method} ${url}`).toBe(403);
      expect(response.json().error.message).toContain("acesso de suporte");
    }
    // O resto do app funciona, e sair encerra só a sessão do suporte.
    const rename = await app.inject({
      method: "PATCH",
      url: "/v1/account/profile",
      headers: browserMutation(support),
      payload: { name: "Nome corrigido" },
    });
    expect(rename.statusCode).toBe(200);
    await app.inject({
      method: "POST",
      url: "/v1/auth/logout",
      headers: browserMutation(support),
    });
    expect((await session(support)).statusCode).toBe(401);
    expect((await session(owner)).statusCode).toBe(200);
  });

  it("fica nos dois registros e não conta como uso da pessoa", async () => {
    const quiet = await registerBusiness(app, "support-quiet");
    created.push(quiet);
    const password = await generate(quiet, "Conferir lembretes");
    const support = handle(await signIn(quiet.email, password));
    expect((await session(support)).statusCode).toBe(200);
    expect(
      await getPrisma().userActivityHour.count({
        where: { userId: quiet.userId },
      }),
    ).toBe(0);

    const actions = await getPrisma().platformAdminAction.findMany({
      where: { targetUserId: quiet.userId },
      orderBy: { createdAt: "asc" },
    });
    expect(actions.map((row) => [row.adminEmail, row.action])).toEqual([
      [ADMIN, "user.support_password_created"],
      [ADMIN, "user.support_entered"],
    ]);
    const log = JSON.stringify(
      await withDbScope(quiet.tenantId, async () =>
        getPrisma().activityLog.findMany({
          where: { tenantId: quiet.tenantId },
          omit: { sequence: true },
        }),
      ),
    );
    expect(log).toContain("account.support_entered");
    // Quem entrou e por quê ficam com a administração.
    expect(log).not.toContain(ADMIN);
    expect(log).not.toContain("Conferir lembretes");
  });

  it("conta inativa não gera, e inativar cancela a senha pronta", async () => {
    vi.spyOn(PlatformSources.prototype, "setSuspended").mockResolvedValue();
    const target = await registerBusiness(app, "support-suspended");
    created.push(target);
    const password = await generate(target);
    await adminPost(`${target.userId}/suspend`, { reason: "teste" });
    expect((await signIn(target.email, password)).statusCode).toBe(401);
    expect(
      (await adminPost(`${target.userId}/support-password`)).statusCode,
    ).toBe(409);
    await adminPost(`${target.userId}/reactivate`);
    expect((await signIn(target.email, password)).statusCode).toBe(401);
  });
});
