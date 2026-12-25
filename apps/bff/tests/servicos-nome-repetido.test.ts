import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Revisao de 2026-12-25 da tela de Servicos: criar "manicure" com "Manicure"
 * ativa passava sem aviso (a tela tinha a frase para um codigo que ninguem
 * emitia), um preco maior que a coluna do banco virava erro interno, e um PATCH
 * sem `active` reativava um servico desativado. Sem PostgreSQL: tenant e
 * Scheduling sao dubles.
 */
vi.stubEnv("INTERNAL_SERVICE_TOKEN", "root-internal-secret-with-32-chars-min-225");

vi.mock("../src/lib/tenant-context.js", () => ({
  requireTenantContext: async (request: FastifyRequest) => {
    request.tenantContext = {
      userId: "user-1",
      tenantId: "tenant-1",
      role: "OWNER",
    };
  },
  currentTenantContext: (request: FastifyRequest) => request.tenantContext,
}));

const { patchSchema, registerV1ServiceRoutes, serviceSchema } = await import(
  "../src/modules/services/routes.js"
);

function service(id: string, name: string, active = true) {
  return {
    id,
    name,
    durationMinutes: 30,
    priceType: "FIXED",
    price: 50,
    active,
    needsReview: false,
    reviewOrigin: null,
    description: null,
    colorToken: "ROSE",
    bufferBeforeMinutes: 0,
    bufferAfterMinutes: 0,
    recurrenceIntervalDays: null,
  };
}

const created = {
  name: "Escova",
  durationMinutes: 30,
  priceType: "FIXED",
  price: 50,
  colorToken: "SKY",
};

let catalog: Array<ReturnType<typeof service>>;
let writes: Array<{ method: string; body: unknown }>;
let app: FastifyInstance;

beforeEach(async () => {
  catalog = [
    service("manicure", "Manicure"),
    service("antiga", "Pé e mão", false),
  ];
  writes = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input as RequestInfo, init);
      if (request.method !== "GET") {
        writes.push({ method: request.method, body: await request.json() });
      }
      return new Response(
        JSON.stringify({
          data: request.method === "GET" ? catalog : service("novo", "Novo"),
          requestId: "up",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }),
  );
  app = Fastify({ logger: false });
  await registerV1ServiceRoutes(app);
  await app.ready();
});

afterEach(async () => {
  await app.close();
  vi.unstubAllGlobals();
});

const create = (body: object) =>
  app.inject({
    method: "POST",
    url: "/v1/services",
    payload: { ...created, ...body },
  });
const patch = (id: string, payload: object) =>
  app.inject({ method: "PATCH", url: `/v1/services/${id}`, payload });

describe("nome repetido entre servicos ativos", () => {
  it.each(["Manicure", "manicure", "  MANICURE  "])(
    "recusa criar %j e nao grava",
    async (name) => {
      const response = await create({ name });
      expect(response.statusCode).toBe(409);
      expect(response.json().code).toBe("SERVICE_NAME_ALREADY_EXISTS");
      expect(writes).toEqual([]);
    },
  );

  it("aceita nome novo, nome de servico desativado e criar ja desativado", async () => {
    expect((await create({ name: "Escova" })).statusCode).toBe(201);
    expect((await create({ name: "Pé e mão" })).statusCode).toBe(201);
    expect(
      (await create({ name: "Manicure", active: false })).statusCode,
    ).toBe(201);
  });

  it("recusa renomear e reativar para um nome em uso", async () => {
    catalog.push(service("outra", "Escova"), service("copia", "manicure", false));
    expect((await patch("outra", { name: "Manicure" })).statusCode).toBe(409);
    expect((await patch("copia", { active: true })).statusCode).toBe(409);
    expect(writes).toEqual([]);
  });

  it("repetidos que ja existem (importacao) continuam editaveis", async () => {
    catalog.push(service("importada", "Manicure"));
    const response = await patch("importada", {
      name: "Manicure",
      active: true,
      price: 60,
    });
    expect(response.statusCode).toBe(200);
    expect(writes).toHaveLength(1);
  });
});

describe("PATCH e limites", () => {
  it("mudar so o preco nao manda active", async () => {
    expect((await patch("antiga", { price: 60 })).statusCode).toBe(200);
    expect(writes).toEqual([{ method: "PATCH", body: { price: 60 } }]);
    expect(patchSchema.safeParse({}).success).toBe(false);
  });

  it("preco acima do teto e recusado antes do Scheduling", () => {
    expect(
      serviceSchema.safeParse({ ...created, price: 999_999.99 }).success,
    ).toBe(true);
    expect(
      serviceSchema.safeParse({ ...created, price: 1_000_000 }).success,
    ).toBe(false);
  });
});
