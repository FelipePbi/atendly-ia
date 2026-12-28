import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Cobranças (D-244): o BFF junta a dívida, que mora no Scheduling, com a
 * mensagem, que sai pela IA. Sem PostgreSQL: os dois são dublês HTTP.
 */
vi.stubEnv("INTERNAL_SERVICE_TOKEN", "root-internal-secret-with-32-chars-min-244");

vi.mock("../src/lib/tenant-context.js", () => ({
  requireTenantContext: async (request: FastifyRequest) => {
    request.tenantContext = {
      userId: "user-1",
      tenantId: "tenant-session",
      role: "OWNER",
    };
  },
  currentTenantContext: (request: FastifyRequest) => request.tenantContext,
}));

const { registerV1ChargeRoutes } =
  await import("../src/modules/charges/routes.js");
const { registerResponseContractCheck } =
  await import("../src/lib/response-contract.js");
const { AppError } = await import("../src/lib/errors.js");

const charge = {
  id: "charge-1",
  customerId: "customer-1",
  customerName: "Ana Paula",
  customerPhone: "11999990000",
  appointmentId: "apt-1",
  appointmentDate: "2026-12-21",
  services: ["Manicure"],
  amount: 80,
  paidAmount: 0,
  remaining: 80,
  dueDate: null,
  note: null,
  status: "OPEN",
  settledAt: null,
  lastRemindedAt: null,
  remindCount: 2,
  createdAt: "2026-12-21T12:00:00.000Z",
};

let app: FastifyInstance;
let current: Record<string, unknown>;
let outcome: string;
let calls: Array<{ body: unknown; path: string; tenant: string | null }>;

beforeEach(async () => {
  current = { ...charge };
  outcome = "SENT";
  calls = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input as RequestInfo, init);
    const { pathname } = new URL(request.url);
    const text = await request.text();
    calls.push({
      body: text ? (JSON.parse(text) as unknown) : null,
      path: `${request.method} ${pathname}`,
      tenant: request.headers.get("x-tenant-id"),
    });
    const data = pathname.endsWith("/charges/messages")
      ? { conversationId: "conv-1", outcome }
      : pathname.endsWith("/reminded")
        ? { ...current, remindCount: 3 }
        : pathname === "/internal/charges" && request.method === "GET"
          ? { today: "2026-12-27", total: 1, items: [current] }
          : current;
    return new Response(JSON.stringify({ data, requestId: "up" }), {
      headers: { "content-type": "application/json" },
      status: 200,
    });
  });
  app = Fastify();
  registerResponseContractCheck(app);
  app.setErrorHandler((error, _request, reply) =>
    error instanceof AppError
      ? reply
          .code(error.statusCode)
          .send({ error: { code: error.code, details: error.details } })
      : reply.code(500).send({ error: { code: (error as Error).message } }),
  );
  await registerV1ChargeRoutes(app);
});
afterEach(async () => {
  await app.close();
  vi.unstubAllGlobals();
});

const send = () =>
  app.inject({
    method: "POST",
    url: "/v1/charges/charge-1/message",
    payload: { text: "Oi, Ana!" },
  });
const paths = () => calls.map((call) => call.path);

describe("mensagem de cobrança", () => {
  it("relê a dívida, manda pela IA e só então conta como lembrada", async () => {
    const response = await send();
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      data: { outcome: "SENT", charge: { remindCount: 3 } },
    });
    expect(paths()).toEqual([
      "GET /internal/charges/charge-1",
      "POST /internal/charges/messages",
      "POST /internal/charges/charge-1/reminded",
    ]);
    expect(calls[1]).toMatchObject({
      tenant: "tenant-session",
      body: { phone: "11999990000", sequence: 2, text: "Oi, Ana!" },
    });
  });

  it.each(["HELD", "NOT_ALLOWED", "FAILED"])("%s não conta como lembrada", async (value) => {
    outcome = value;
    expect((await send()).json()).toMatchObject({
      data: { outcome: value, charge: { remindCount: 2 } },
    });
    expect(paths()).not.toContain("POST /internal/charges/charge-1/reminded");
  });

  it("quem já pagou ou não tem telefone não recebe nada", async () => {
    for (const [change, code] of [
      [{ status: "PAID" }, "CHARGE_NOT_OPEN"],
      [{ customerPhone: null }, "CHARGE_INVALID_PHONE"],
    ] as const) {
      current = { ...charge, ...change };
      const response = await send();
      expect(response.statusCode).toBe(409);
      expect(response.json()).toMatchObject({
        error: { details: { upstreamCode: code } },
      });
    }
    expect(paths()).not.toContain("POST /internal/charges/messages");
  });
});

describe("lista e cadastro", () => {
  it("lista no negócio da sessão e recusa filtro e corpo fora do contrato", async () => {
    const list = await app.inject({ url: "/v1/charges?customerId=customer-1" });
    expect(list.json()).toMatchObject({ data: { total: 1 } });
    expect(calls[0]?.tenant).toBe("tenant-session");
    calls = [];
    expect((await app.inject({ url: "/v1/charges?status=x" })).statusCode).toBe(400);
    const bad = await app.inject({
      method: "POST",
      url: "/v1/charges",
      payload: { amount: 10, customerId: "c", tenantId: "outro" },
    });
    expect(bad.statusCode).toBe(400);
    expect(calls).toEqual([]);
  });
});
