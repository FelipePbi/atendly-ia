import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Área da cliente (D-247): rota pública. O código vai no corpo, a agenda diz de
 * quem é, e o BFF acrescenta o negócio. Sem PostgreSQL.
 */
const ROOT = "root-internal-secret-with-32-chars-min-247";
vi.stubEnv("INTERNAL_SERVICE_TOKEN", ROOT);

const owner = { email: "dona@studio.com", suspendedAt: null as Date | null };
let phoneNumber: string | null;
const scopes: string[] = [];
vi.mock("../src/lib/db-scope.js", async (original) => ({
  ...(await original<object>()),
  withDbScope: (tenantId: string, work: () => unknown) => {
    scopes.push(tenantId);
    return work();
  },
}));
vi.mock("../src/lib/prisma.js", () => ({
  getPrisma: () => ({
    tenantMember: { findFirst: async () => ({ user: owner }) },
    businessProfile: {
      findUnique: async () => ({ businessName: "Studio Bella" }),
    },
    whatsAppInstance: { findUnique: async () => ({ phoneNumber }) },
  }),
}));

const { env } = await import("../src/config/env.js");
const { registerV1CustomerAreaRoutes } =
  await import("../src/modules/customer-area/routes.js");
const { registerResponseContractCheck } =
  await import("../src/lib/response-contract.js");
const { enforceRouteAccess } = await import("../src/lib/route-access.js");
const { deriveInternalToken } =
  await import("../src/lib/internal-credentials.js");
const { AppError } = await import("../src/lib/errors.js");

const area = {
  tenantId: "tenant-ana",
  customerName: "Ana",
  cardColor: "#993556",
  card: null,
  rewards: [],
  upcoming: [
    { date: "2027-01-15", time: "17:30", services: ["Cílios"], person: null },
  ],
  history: [],
};

let app: FastifyInstance;
let upstream: { body: unknown; status: number };
let calls: Array<{ auth: string | null; body: unknown; url: string }>;

beforeEach(async () => {
  Object.assign(owner, { email: "dona@studio.com", suspendedAt: null });
  phoneNumber = "5551999998888:12@s.whatsapp.net";
  env.LOYALTY_ACCOUNT_EMAILS = "dona@studio.com";
  scopes.length = 0;
  calls = [];
  upstream = { status: 200, body: { data: area, requestId: "up" } };
  vi.stubGlobal("fetch", async (url: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(url as RequestInfo, init);
    calls.push({
      auth: request.headers.get("authorization"),
      body: JSON.parse(await request.text()) as unknown,
      url: `${request.method} ${new URL(request.url).pathname}`,
    });
    return new Response(JSON.stringify(upstream.body), {
      headers: { "content-type": "application/json" },
      status: upstream.status,
    });
  });
  app = Fastify();
  enforceRouteAccess(app);
  registerResponseContractCheck(app);
  app.setErrorHandler((error, _request, reply) =>
    error instanceof AppError
      ? reply
          .code(error.statusCode)
          .send({ error: { code: error.code, message: error.message } })
      : reply.code(500).send({ error: { code: (error as Error).message } }),
  );
  await registerV1CustomerAreaRoutes(app);
});
afterEach(async () => {
  await app.close();
  env.LOYALTY_ACCOUNT_EMAILS = "";
  vi.unstubAllGlobals();
});

const open = (payload: unknown = { token: "codigo" }) =>
  app.inject({
    method: "POST",
    url: "/v1/customer-area",
    payload: payload as object,
  });

describe("área da cliente", () => {
  it("abre sem sessão, com a credencial que só lê esta página", async () => {
    expect(app.routeAccess.get("POST /v1/customer-area")).toBe("PUBLIC");
    const response = await open();
    expect(response.statusCode).toBe(200);
    const { tenantId, ...shown } = area;
    // O número do negócio aparece; o id do negócio não.
    expect(response.json<{ data: unknown }>().data).toEqual({
      ...shown,
      businessName: "Studio Bella",
      whatsappNumber: "5551999998888",
    });
    expect(calls).toEqual([
      {
        auth: `Bearer ${deriveInternalToken(ROOT, "bff", "scheduling-service", "customer-area")}`,
        body: { token: "codigo" },
        url: "POST /internal/customer-area",
      },
    ]);
    expect(scopes).toEqual([tenantId]);
  });

  it("sem número conhecido, a página ainda abre", async () => {
    phoneNumber = null;
    expect((await open()).json()).toMatchObject({
      data: { whatsappNumber: null },
    });
  });

  // Resposta diferente contaria a quem tenta códigos o que existe do outro lado.
  it("código inválido, conta fora do teste e conta suspensa respondem igual", async () => {
    const bodies: string[] = [];
    const record = async (payload?: unknown) => {
      const response = await open(payload);
      expect(response.statusCode).toBe(404);
      bodies.push(response.body);
    };
    await record({});
    await record({ token: "x".repeat(200) });
    env.LOYALTY_ACCOUNT_EMAILS = "outra@studio.com";
    await record();
    env.LOYALTY_ACCOUNT_EMAILS = "*";
    owner.suspendedAt = new Date();
    await record();
    upstream = {
      status: 404,
      body: { error: { code: "CUSTOMER_AREA_NOT_FOUND", message: "x" } },
    };
    await record();
    expect(new Set(bodies).size).toBe(1);
  });

  it("agenda fora do ar não vira link inválido", async () => {
    upstream = { status: 500, body: { error: { code: "X", message: "x" } } };
    expect((await open()).statusCode).toBe(502);
  });
});
