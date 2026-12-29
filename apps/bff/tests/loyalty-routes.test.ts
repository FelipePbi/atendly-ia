import { LOYALTY_DEFAULTS } from "@avenly-ia/public-api-contract";
import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Fidelidade (D-247): só a conta em teste enxerga as rotas, e o BFF repassa ao
 * Scheduling com o negócio da sessão. Sem PostgreSQL.
 */
vi.stubEnv("INTERNAL_SERVICE_TOKEN", "root-internal-secret-with-32-chars-min-247");

let email = "dona@studio.com";
vi.mock("../src/lib/tenant-context.js", () => ({
  requireTenantContext: async (request: FastifyRequest) => {
    request.tenantContext = {
      userId: "user-1",
      tenantId: "tenant-session",
      role: "OWNER",
    };
    request.user = { id: "user-1", email } as FastifyRequest["user"];
  },
  currentTenantContext: (request: FastifyRequest) => request.tenantContext,
}));

const { env } = await import("../src/config/env.js");
const { registerV1LoyaltyRoutes } =
  await import("../src/modules/loyalty/routes.js");
const { registerResponseContractCheck } =
  await import("../src/lib/response-contract.js");
const { AppError } = await import("../src/lib/errors.js");

const input = {
  ...LOYALTY_DEFAULTS,
  reward: { kind: "DISCOUNT", amount: 20 },
  eligibleServiceIds: [],
  cardColor: "#993556",
};
const program = {
  ...input,
  id: "program-1",
  reward: {
    kind: "DISCOUNT",
    serviceId: null,
    name: "Desconto de R$ 20",
    amount: 20,
  },
  activatedAt: "2026-12-30T12:00:00.000Z",
};

let app: FastifyInstance;
let calls: Array<{ body: unknown; path: string; tenant: string | null }>;

beforeEach(async () => {
  email = "dona@studio.com";
  env.LOYALTY_ACCOUNT_EMAILS = " Dona@Studio.com , outra@x.com";
  calls = [];
  vi.stubGlobal("fetch", async (url: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(url as RequestInfo, init);
    const { pathname, search } = new URL(request.url);
    const text = await request.text();
    calls.push({
      body: text ? (JSON.parse(text) as unknown) : null,
      path: `${request.method} ${pathname}${search}`,
      tenant: request.headers.get("x-tenant-id"),
    });
    const data = pathname.endsWith("/area-link")
      ? { code: "codigo-da-ana" }
      : pathname.endsWith("/appointments")
      ? []
      : request.method === "PUT"
        ? program
        : request.method === "DELETE"
          ? { openCards: 12 }
          : { program: null, openCards: 0 };
    return new Response(JSON.stringify({ data, requestId: "up" }), {
      headers: { "content-type": "application/json" },
      status: 200,
    });
  });
  app = Fastify();
  registerResponseContractCheck(app);
  app.setErrorHandler((error, _request, reply) =>
    error instanceof AppError
      ? reply.code(error.statusCode).send({ error: { code: error.code } })
      : reply.code(500).send({ error: { code: (error as Error).message } }),
  );
  await registerV1LoyaltyRoutes(app);
});
afterEach(async () => {
  await app.close();
  env.LOYALTY_ACCOUNT_EMAILS = "";
  vi.unstubAllGlobals();
});

const access = async () =>
  (await app.inject({ url: "/v1/loyalty/access" })).json<{
    data: { enabled: boolean };
  }>().data.enabled;

describe("trava da conta em teste", () => {
  it("libera só quem está na lista, sem ligar para maiúscula nem espaço", async () => {
    expect(await access()).toBe(true);
    email = "vizinha@studio.com";
    expect(await access()).toBe(false);
    env.LOYALTY_ACCOUNT_EMAILS = "*";
    expect(await access()).toBe(true);
    env.LOYALTY_ACCOUNT_EMAILS = "";
    expect(await access()).toBe(false);
  });

  it("fora da lista, toda rota responde 404 e nada chega à agenda", async () => {
    email = "vizinha@studio.com";
    for (const [method, url] of [
      ["GET", "/v1/loyalty/program"],
      ["PUT", "/v1/loyalty/program"],
      ["DELETE", "/v1/loyalty/program"],
      ["GET", "/v1/loyalty/overview"],
      ["GET", "/v1/loyalty/customers/c1"],
      ["POST", "/v1/loyalty/customers/c1/adjustments"],
      ["PUT", "/v1/loyalty/customers/c1/participation"],
      ["POST", "/v1/loyalty/customers/c1/area-link"],
      ["POST", "/v1/loyalty/rewards/r1/use"],
      ["POST", "/v1/loyalty/rewards/r1/undo"],
      ["GET", "/v1/loyalty/appointments?ids=a1"],
    ] as const) {
      const response = await app.inject({ method, url, payload: undefined });
      expect([url, response.statusCode]).toEqual([url, 404]);
    }
    expect(calls).toEqual([]);
  });
});

describe("rotas da profissional", () => {
  it("grava a regra com o negócio da sessão", async () => {
    const response = await app.inject({
      method: "PUT",
      url: "/v1/loyalty/program",
      payload: input,
    });
    expect(response.statusCode).toBe(200);
    expect(calls).toEqual([
      {
        body: input,
        path: "PUT /internal/loyalty/program",
        tenant: "tenant-session",
      },
    ]);
  });

  it("recusa regra impossível antes de chamar a agenda", async () => {
    for (const change of [
      { stampsRequired: 2 },
      { reward: { kind: "DISCOUNT", amount: 0 } },
      { reward: { kind: "PRODUCT", name: "Esmalte" } },
      { cardColor: "red" },
    ]) {
      const response = await app.inject({
        method: "PUT",
        url: "/v1/loyalty/program",
        payload: { ...input, ...change },
      });
      expect(response.statusCode).toBe(400);
    }
    const adjust = await app.inject({
      method: "POST",
      url: "/v1/loyalty/customers/c1/adjustments",
      payload: { quantity: 1, reason: "  " },
    });
    expect(adjust.statusCode).toBe(400);
    expect(calls).toEqual([]);
  });

  it("desliga e diz quantos cartões ainda podem completar", async () => {
    const response = await app.inject({
      method: "DELETE",
      url: "/v1/loyalty/program",
    });
    expect(response.json()).toMatchObject({ data: { openCards: 12 } });
  });

  // Depois do `#` o navegador não manda o código a servidor nenhum.
  it("devolve o link pessoal com o código fora do endereço enviado", async () => {
    env.FRONTEND_ORIGIN = "https://app.exemplo.com/";
    const response = await app.inject({
      method: "POST",
      url: "/v1/loyalty/customers/c1/area-link",
      payload: { rotate: true },
    });
    expect(response.json()).toMatchObject({
      data: { url: "https://app.exemplo.com/c#codigo-da-ana" },
    });
    expect(calls).toEqual([
      {
        body: { rotate: true },
        path: "POST /internal/loyalty/customers/c1/area-link",
        tenant: "tenant-session",
      },
    ]);
  });

  it("etiquetas da agenda: até 100 atendimentos, sem repetir", async () => {
    await app.inject({ url: "/v1/loyalty/appointments?ids=a1,a2,a1" });
    expect(calls[0].path).toBe("GET /internal/loyalty/appointments?ids=a1%2Ca2");
    const many = Array.from({ length: 101 }, (_, index) => `a${index}`).join();
    expect(
      (await app.inject({ url: `/v1/loyalty/appointments?ids=${many}` }))
        .statusCode,
    ).toBe(400);
  });
});
