import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Conversas (revisão de 2026-12-25), sem banco: o tenant e a IA são dublês,
 * como em `conversation-unread.test.ts`.
 *
 * - "Ver anteriores" e "Mostrar mais" precisam chegar à IA, senão a tela volta
 *   a parar em 50 conversas e nas mensagens antigas;
 * - responder com o WhatsApp fora mostrava "WhatsApp is not connected." e um
 *   conflito genérico; agora a recusa tem código próprio e texto em português.
 */
vi.stubEnv("INTERNAL_SERVICE_TOKEN", "root-internal-secret-with-32-chars-min-p1");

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
  findLinkedInstance: async () => ({ status: "DISCONNECTED" }),
}));

const { registerV1ConversationRoutes } = await import(
  "../src/modules/conversations/routes.js"
);

const upstream: string[] = [];
let app: FastifyInstance;

beforeEach(async () => {
  upstream.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(new Request(input as RequestInfo, init).url);
      upstream.push(url.pathname + url.search);
      return new Response(JSON.stringify({ data: [], requestId: "up-1" }), {
        headers: { "content-type": "application/json" },
        status: 200,
      });
    }),
  );
  app = Fastify({ logger: false });
  await registerV1ConversationRoutes(app);
  await app.ready();
});

afterEach(async () => {
  await app.close();
  vi.unstubAllGlobals();
});

describe("paginação de Conversas", () => {
  it("repassa before e limit das mensagens", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/v1/conversations/conv-1/messages?before=msg-9&limit=200",
    });
    expect(response.statusCode).toBe(200);
    expect(upstream).toEqual([
      "/internal/conversations/conv-1/messages?before=msg-9&limit=200",
    ]);
  });

  it("aceita a lista maior que o Mostrar mais pede", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/v1/conversations?category=COMMERCIAL&limit=500",
    });
    expect(response.statusCode).toBe(200);
    expect(upstream[0]).toContain("limit=500");
  });
});

describe("responder com o WhatsApp desconectado", () => {
  it("recusa com código próprio, em português, sem chamar a IA", async () => {
    const response = await app.inject({
      method: "POST",
      payload: { text: "Oi, tudo certo?" },
      url: "/v1/conversations/conv-1/messages",
    });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({
      code: "WHATSAPP_DISCONNECTED",
      message: "O WhatsApp está desconectado. Reconecte para responder.",
    });
    expect(upstream).toEqual([]);
  });
});
