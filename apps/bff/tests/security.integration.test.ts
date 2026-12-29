/**
 * Proteções da auditoria de 2026-12-29 (D-246) que dependem do banco: limite de
 * tentativas por conta, cota de e-mail e o que a API responde a uma página
 * hostil. O isolamento entre negócios é provado, com os três serviços de pé, em
 * `scripts/tenant-isolation-rehearsal.mjs`.
 */
import { createHash, randomBytes } from "node:crypto";

import type { FastifyInstance } from "fastify";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { buildApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { CURRENT_LEGAL_VERSIONS } from "../src/config/legal-versions.js";
import { getPrisma } from "../src/lib/prisma.js";

const RUN = process.env.BFF_RUN_INTEGRATION_TESTS === "true";
const ORIGIN = env.FRONTEND_ORIGIN;
const PASSWORD = "Integration-only-123";
const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const emails: string[] = [];
let app: FastifyInstance;
let address = 0;

/** Cada chamada sai de um IP: o limite por IP nunca é o que barra aqui. */
function post(url: string, payload: object, cookie?: string) {
  address += 1;
  return app.inject({
    method: "POST",
    url,
    remoteAddress: `198.51.${address >> 8}.${address & 255}`,
    headers: { origin: ORIGIN, ...(cookie ? { cookie } : {}) },
    payload,
  });
}

async function account(label: string): Promise<string> {
  const email = `security-${label}-${suffix}@example.invalid`;
  emails.push(email);
  const response = await post("/v1/auth/register", {
    email,
    name: "Pessoa de Teste",
    password: PASSWORD,
    termsAccepted: true,
    ...CURRENT_LEGAL_VERSIONS,
  });
  expect(response.statusCode).toBe(201);
  return email;
}

const login = (email: string, password: string, cookie?: string) =>
  post("/v1/auth/login", { email, password }, cookie);

describe.skipIf(!RUN)("proteções da API", { timeout: 30_000 }, () => {
  beforeAll(async () => {
    if (env.DATABASE_URL !== process.env.BFF_TEST_DATABASE_URL?.trim()) {
      throw new Error("DATABASE_URL must be the disposable test database.");
    }
    app = await buildApp();
    await app.ready();
  });

  afterEach(() => vi.unstubAllGlobals());

  afterAll(async () => {
    if (!app) return;
    const users = await getPrisma().user.findMany({
      where: { email: { in: emails } },
      select: { id: true, tenantMemberships: { select: { tenantId: true } } },
    });
    await getPrisma().tenant.deleteMany({
      where: {
        id: {
          in: users.flatMap((user) =>
            user.tenantMemberships.map((m) => m.tenantId),
          ),
        },
      },
    });
    await getPrisma().user.deleteMany({ where: { email: { in: emails } } });
    await app.close();
  });

  it("senha errada de muitos IPs bloqueia a conta por pouco tempo, sem trancar a dona", async () => {
    const email = await account("brute");
    const entered = await login(email, PASSWORD);
    expect(entered.statusCode).toBe(200);
    const device = entered.cookies.find(
      (cookie) => cookie.name === "avenly_device",
    );
    expect(device?.httpOnly).toBe(true);

    for (let index = 0; index < 10; index += 1) {
      expect((await login(email, `errada-${index}`)).statusCode).toBe(401);
    }
    const blocked = await login(email, PASSWORD);
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error.code).toBe("RATE_LIMITED");

    // O aparelho que já entrou tem contagem própria: o ataque não o tranca.
    const owner = await login(
      email,
      PASSWORD,
      `avenly_device=${device?.value}`,
    );
    expect(owner.statusCode).toBe(200);

    // Um cookie inventado, ou o de outra conta, não escapa do bloqueio.
    const forged = `${device?.value.split(".")[0]}.${"A".repeat(43)}`;
    expect(
      (await login(email, PASSWORD, `avenly_device=${forged}`)).statusCode,
    ).toBe(429);

    const [row] = await getPrisma().authThrottle.findMany({
      where: { kind: "login", blockedUntil: { gt: new Date() } },
    });
    expect(JSON.stringify(row)).not.toContain(email);
    const minutes = ((row.blockedUntil?.getTime() ?? 0) - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(0);
    expect(minutes).toBeLessThanOrEqual(15);

    await getPrisma().authThrottle.update({
      where: { key: row.key },
      data: { blockedUntil: new Date(Date.now() - 1_000) },
    });
    expect((await login(email, PASSWORD)).statusCode).toBe(200);
  });

  it("redefinir a senha pelo e-mail libera a conta na hora", async () => {
    const email = await account("reset");
    for (let index = 0; index < 10; index += 1) await login(email, "errada");
    expect((await login(email, PASSWORD)).statusCode).toBe(429);

    const token = randomBytes(32).toString("base64url");
    const { id } = await getPrisma().user.findUniqueOrThrow({
      where: { email },
    });
    await getPrisma().passwordResetToken.create({
      data: {
        userId: id,
        tokenHash: createHash("sha256").update(token).digest("hex"),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const newPassword = "Nova-senha-789";
    const reset = () => post("/v1/auth/reset-password", { token, newPassword });
    expect((await reset()).statusCode).toBe(200);
    // Uso único.
    expect((await reset()).statusCode).toBe(400);
    expect((await login(email, newPassword)).statusCode).toBe(200);
  });

  it("e-mail sem conta recebe as mesmas respostas, inclusive o bloqueio", async () => {
    const unknown = `security-ninguem-${suffix}@example.invalid`;
    const first = await login(unknown, "qualquer");
    expect(first.statusCode).toBe(401);
    expect(first.json().error.message).toBe("Invalid credentials.");
    for (let index = 1; index < 10; index += 1)
      await login(unknown, "qualquer");
    expect((await login(unknown, "qualquer")).statusCode).toBe(429);
  });

  it("tentativas simultâneas também são contadas", async () => {
    const email = await account("parallel");
    const statuses = await Promise.all(
      Array.from({ length: 30 }, (_, index) =>
        login(email, `errada-${index}`).then((response) => response.statusCode),
      ),
    );
    expect(statuses.filter((status) => status === 401)).toHaveLength(10);
    expect(statuses.filter((status) => status === 429)).toHaveLength(20);
  });

  it("a sessão aberta não serve para adivinhar a senha atual", async () => {
    const email = await account("session");
    const session = await login(email, PASSWORD);
    const cookie = session.cookies
      .map(({ name, value }) => `${name}=${value}`)
      .join("; ");
    const change = (currentPassword: string) =>
      app.inject({
        method: "PATCH",
        url: "/v1/auth/password",
        headers: {
          origin: ORIGIN,
          cookie,
          [env.CSRF_HEADER_NAME]: String(session.headers[env.CSRF_HEADER_NAME]),
        },
        payload: {
          currentPassword,
          newPassword: "Outra-senha-456",
          confirmPassword: "Outra-senha-456",
        },
      });
    for (let index = 0; index < 10; index += 1) {
      expect((await change(`errada-${index}`)).statusCode).toBe(401);
    }
    expect((await change(PASSWORD)).statusCode).toBe(429);
  });

  it("recuperar senha responde na hora e manda no máximo três e-mails por hora", async () => {
    const email = await account("forgot");
    const original = [
      env.RESEND_API_KEY,
      env.EMAIL_FROM,
      env.RESEND_API_URL,
    ] as const;
    env.RESEND_API_KEY = "re_integration_only";
    env.EMAIL_FROM = "Avenly <nao-responda@example.invalid>";
    env.RESEND_API_URL = "http://127.0.0.1:9/emails";
    const sent: string[] = [];
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
      sent.push(String(init.body));
      // A entrega nunca termina: a resposta não pode depender dela.
      return new Promise(() => {});
    });
    try {
      const bodies = new Set<string>();
      for (let index = 0; index < 6; index += 1) {
        const response = await post("/v1/auth/forgot-password", { email });
        expect(response.statusCode).toBe(200);
        bodies.add(response.json().data.message);
      }
      const nobody = await post("/v1/auth/forgot-password", {
        email: `security-sem-conta-${suffix}@example.invalid`,
      });
      bodies.add(nobody.json().data.message);
      expect(bodies.size).toBe(1);
      await vi.waitFor(() => expect(sent).toHaveLength(3));
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(sent).toHaveLength(3);
    } finally {
      [env.RESEND_API_KEY, env.EMAIL_FROM, env.RESEND_API_URL] = original;
    }
  });

  it("toda resposta proíbe moldura, script, adivinhação de tipo e cache", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/v1/auth/session",
    });
    expect(response.statusCode).toBe(401);
    expect(response.headers).toMatchObject({
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
    });
    expect(response.headers["content-security-policy"]).toContain(
      "default-src 'none'",
    );
  });

  it.each([
    "/v1/admin/overview",
    "/v1/%61dmin/overview",
    "/V1/%61DMIN/overview",
  ])("a origem do app nunca lê a área administrativa em %s", async (url) => {
    const response = await app.inject({
      method: "GET",
      url,
      headers: { origin: ORIGIN },
    });
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("corpo que o Fastify recusa é erro de quem chamou, não falha interna", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/auth/login",
      headers: { origin: ORIGIN, "content-type": "application/json" },
      payload: "{",
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });
});
