import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Revisão de 2026-12-25: o cadastro gravava telefone que não existe ("119999",
 * "00 99999-9999") e transformava "+1 415 555 0100" em "+5514155550100", o
 * número de outra pessoa. As rotas da profissional só aceitam número do Brasil
 * com DDD; o Scheduling, que também recebe o WhatsApp e a importação, segue
 * aceitando o que sempre aceitou.
 */

vi.stubEnv("INTERNAL_SERVICE_TOKEN", "root-internal-secret-with-32-chars-min-ph");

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

vi.mock("../src/modules/whatsapp/instance-link.js", () => ({
  findLinkedInstance: async () => null,
}));

const { registerV1CustomerRoutes } = await import(
  "../src/modules/customers/routes.js"
);

const upstream = vi.fn();
let app: FastifyInstance;

beforeEach(async () => {
  upstream.mockReset();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input as RequestInfo, init);
      upstream(await request.json());
      return new Response(
        JSON.stringify({
          data: { id: "cus-1", name: "Ana", phone: null },
          requestId: "up-1",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }),
  );
  app = Fastify({ logger: false });
  await registerV1CustomerRoutes(app);
  await app.ready();
});

afterEach(async () => {
  await app.close();
  vi.unstubAllGlobals();
});

function send(method: "PATCH" | "POST", payload: Record<string, unknown>) {
  return app.inject({
    method,
    url: method === "POST" ? "/v1/customers" : "/v1/customers/cus-1",
    payload,
  });
}

describe("telefone do cadastro da profissional", () => {
  it.each([
    "119999",
    "111234567",
    "00 99999-9999",
    "11 81000-00000",
    "+1 415 555 0100",
    "+351 912 345 678",
    "abcdefg",
  ])("%s é recusado ao criar e ao editar, sem chegar ao Scheduling", async (phone) => {
    for (const method of ["POST", "PATCH"] as const) {
      const response = await send(method, { name: "Ana", phone });
      expect(response.statusCode).toBe(400);
    }
    expect(upstream).not.toHaveBeenCalled();
  });

  it.each(["11981000000", "+55 (11) 98100-0000", "(11) 3333-4444", "1181000000"])(
    "%s é aceito",
    async (phone) => {
      await send("POST", { name: "Ana", phone });
      await send("PATCH", { phone });
      expect(upstream).toHaveBeenCalledTimes(2);
    },
  );

  it("sem telefone, ou tirando o telefone, continua valendo", async () => {
    await send("POST", { name: "Pedro", phone: null });
    await send("PATCH", { name: "Pedro" });
    await send("PATCH", { phone: null });
    expect(upstream).toHaveBeenCalledTimes(3);
  });
});
