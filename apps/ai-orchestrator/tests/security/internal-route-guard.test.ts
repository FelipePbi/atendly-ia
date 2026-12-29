import net from "node:net";

import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.stubEnv("INTERNAL_SERVICE_TOKEN", "root-internal-secret-with-32-chars-min");
vi.stubEnv("EVOLUTION_WEBHOOK_TOKEN", "webhook-only-token");

const [
  { registerInternalRoutes },
  { registerPlatformRoutes },
  { registerEvolutionWebhookRoutes },
] = await Promise.all([
  import("../../src/modules/internal/routes.js"),
  import("../../src/modules/platform/routes.js"),
  import("../../src/modules/channel/routes/evolutionWebhook.routes.js"),
]);

/**
 * Auditoria de 2026-12-29 (D-246): o guarda comparava o texto da URL, e o
 * roteador decodifica. `/%69nternal/` e a URL absoluta entravam sem credencial,
 * com o negócio que quisessem no cabeçalho.
 */
describe("guarda das rotas internas", () => {
  let app: FastifyInstance;
  const routes: { method: string; url: string }[] = [];

  beforeAll(async () => {
    app = Fastify();
    app.addHook("onRoute", ({ method, url }) => {
      for (const item of [method].flat()) routes.push({ method: item, url });
    });
    // Qualquer toque no banco é falha: a recusa vem antes.
    const prisma = new Proxy(
      {},
      {
        get: (_target, key) => {
          if (key === "then") return undefined;
          throw new Error(`database reached: ${String(key)}`);
        },
      },
    ) as never;
    const stub = new Proxy({}, { get: () => vi.fn() }) as never;
    await registerEvolutionWebhookRoutes(app, prisma, { inbox: stub });
    await registerInternalRoutes(app, prisma, {
      inbox: stub,
      sessions: stub,
      knowledgeDocuments: stub,
      customerMemory: stub,
      customerSummary: stub,
      suggestions: stub,
      media: stub,
      activationTest: stub,
    });
    registerPlatformRoutes(app, prisma, stub);
    await app.listen({ host: "127.0.0.1", port: 0 });
  });

  afterAll(() => app.close());

  /** Linha crua: `fetch` e `inject` normalizam a URL antes de enviar. */
  function request(method: string, target: string): Promise<number> {
    const { port } = app.server.address() as net.AddressInfo;
    return new Promise((resolve, reject) => {
      const socket = net.connect(port, "127.0.0.1", () =>
        socket.write(
          `${method} ${target} HTTP/1.1\r\nHost: ia\r\nConnection: close\r\nx-tenant-id: outro\r\nx-user-id: outro\r\nContent-Length: 0\r\n\r\n`,
        ),
      );
      let received = "";
      socket.on("data", (chunk) => (received += String(chunk)));
      socket.on("error", reject);
      socket.on("end", () => resolve(Number(received.split(" ")[1])));
    });
  }

  it.each([
    ["como registrada", (url: string) => url],
    ["com letra codificada", (url: string) => url.replace("/i", "/%69")],
    ["em URL absoluta", (url: string) => `http://ia${url}`],
  ])(
    "toda rota %s recusa quem não tem credencial",
    async (_label, disguise) => {
      const internal = routes.filter(({ url }) => url.startsWith("/internal/"));
      expect(internal.length).toBeGreaterThan(50);
      const open: string[] = [];
      for (const { method, url } of internal) {
        const status = await request(
          method,
          disguise(url.replace(/:\w+/gu, "x")),
        );
        if (status < 401 || status > 404)
          open.push(`${method} ${url} ${status}`);
      }
      expect(open).toEqual([]);
    },
  );

  it("o webhook recusa sem o token, antes de ler o corpo", async () => {
    expect(await request("POST", "/webhooks/evolution")).toBe(401);
    expect(await request("POST", "/webhooks/evolution?token=errado")).toBe(401);
  });
});
