import Fastify from "fastify";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { InternalHttpClient } from "../src/clients/internal-http-client.js";
import { requireAuth } from "../src/lib/auth.js";
import { isolatePrismaBatches } from "../src/lib/db-scope.js";
import { enforceRouteAccess } from "../src/lib/route-access.js";
import { sendUntrustedFile } from "../src/lib/safe-media.js";
import { trustedProxy } from "../src/lib/trusted-proxy.js";

describe("quem alcança cada rota", () => {
  it("recusa subir com rota sem guarda que não foi declarada pública", async () => {
    const app = Fastify();
    enforceRouteAccess(app);
    expect(() => app.get("/v1/esquecida", () => ({}))).toThrow(
      "Route GET /v1/esquecida has no access guard and is not declared public.",
    );
    app.get("/v1/protegida", { preHandler: requireAuth }, () => ({}));
    app.get("/health", () => ({}));
    expect(Object.fromEntries(app.routeAccess)).toEqual({
      "GET /v1/protegida": "SESSION",
      "GET /health": "PUBLIC",
    });
    await app.close();
  });
});

describe("arquivo recebido pelo WhatsApp", () => {
  async function serve(contentType: string, fileName?: string | null) {
    const app = Fastify();
    app.get("/", (_request, reply) =>
      sendUntrustedFile(reply, {
        body: Buffer.from("<script>alert(1)</script>"),
        contentType,
        fileName,
      }),
    );
    const response = await app.inject("/");
    await app.close();
    return {
      status: response.statusCode,
      type: response.headers["content-type"],
      disposition: String(response.headers["content-disposition"]),
    };
  }

  it.each([
    "text/html",
    "TEXT/HTML; charset=utf-8",
    "image/svg+xml",
    "application/xhtml+xml",
    "text/xml",
    "application/javascript",
    "",
    "image/png\r\nx-injetado: 1",
  ])(
    "tipo que o navegador executa ou desconhece (%j) só baixa",
    async (type) => {
      const file = await serve(type);
      expect(file.status).toBe(200);
      expect(file.type).toBe("application/octet-stream");
      expect(file.disposition).toMatch(/^attachment; filename="arquivo"/u);
    },
  );

  it.each([
    "image/jpeg",
    "audio/ogg; codecs=opus",
    "video/mp4",
    "application/pdf",
  ])("%s continua abrindo na tela", async (type) => {
    const file = await serve(type, "foto da cliente.jpg");
    expect(file.type).toBe(type);
    expect(file.disposition).toBe(
      `inline; filename="foto da cliente.jpg"; filename*=UTF-8''foto%20da%20cliente.jpg`,
    );
  });

  it("o nome do arquivo não fecha o cabeçalho nem muda de pasta", async () => {
    const file = await serve(
      "text/html",
      '../a"; filename="x.html\r\nSet-Cookie: a=b',
    );
    expect(file.status).toBe(200);
    expect(file.disposition).not.toMatch(/[\r\n]|x\.html"|\.\.\//u);
  });
});

describe("IP de quem chama", () => {
  it("só o proxy da rede interna diz quem é o cliente", () => {
    const trust = trustedProxy(1);
    if (!trust) throw new Error("expected a trust function");
    expect(trust("10.0.3.2", 0)).toBe(true);
    expect(trust("::ffff:172.18.0.4", 0)).toBe(true);
    // Direto da internet, X-Forwarded-For não vale; nem o segundo salto.
    expect(trust("203.0.113.7", 0)).toBe(false);
    expect(trust("10.0.3.2", 1)).toBe(false);
    expect(trust("nao-e-ip", 0)).toBe(false);
    expect(trustedProxy(0)).toBe(false);
  });
});

describe("caminho das rotas internas", () => {
  it.each(["..", "%2e%2e", ".", "%2E."])(
    "ID %s não troca de rota",
    async (id) => {
      const fetched = vi.fn();
      vi.stubGlobal("fetch", fetched);
      try {
        await expect(
          new InternalHttpClient(
            "http://interno.invalid",
            "ai-orchestrator",
          ).request({
            method: "GET",
            path: `/internal/customers/${id}/memory`,
            schema: z.unknown(),
          }),
        ).rejects.toMatchObject({ statusCode: 404 });
        expect(fetched).not.toHaveBeenCalled();
      } finally {
        vi.unstubAllGlobals();
      }
    },
  );
});

describe("contexto do banco", () => {
  it("recusa subir se o Prisma mudar a parte interna de que o isolamento depende", () => {
    expect(() => isolatePrismaBatches({})).toThrow(
      "Prisma changed its request loader",
    );
  });
});
