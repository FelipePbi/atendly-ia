/**
 * Reserva local da OpenAI (2026-12-27). O credito acabou em 25/12/2026 e a IA
 * parou de responder; com a reserva, quem atende e o modelo do Ollama.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { AIMessage } from "@langchain/core/messages";
import { tool } from "@langchain/core/tools";
import { APIError } from "openai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import {
  FallbackModelProvider,
  isCreditExhausted,
} from "../../src/modules/model/fallback-model-provider.js";
import type {
  ModelProvider,
  ModelRequest,
  ModelResponse,
} from "../../src/modules/model/model-provider.js";

const request: ModelRequest = {
  instructions: "Voce atende o Studio Bela.",
  messages: [{ role: "user", content: "Quanto custa manicure?" }],
  turns: [],
  tools: [],
};

const reply = (text: string): ModelResponse => ({
  id: text,
  text,
  toolCalls: [],
  continuation: null,
});

const apiError = (status: number, code: string) =>
  APIError.generate(
    status,
    { error: { code, message: code, type: "billing" } },
    code,
    new Headers(),
  );

const provider = (answer: () => Promise<ModelResponse>) => ({
  invoke: vi.fn<ModelProvider["invoke"]>(answer),
});

describe("reserva por falta de credito", () => {
  it.each(["credit_balance_exhausted", "insufficient_quota"])(
    "%s leva a mensagem para o modelo local",
    async (code) => {
      const openai = provider(() => Promise.reject(apiError(429, code)));
      const local = provider(() => Promise.resolve(reply("local")));
      const result = await new FallbackModelProvider(openai, local).invoke(
        request,
      );
      expect(result.text).toBe("local");
      expect(local.invoke).toHaveBeenCalledWith(request);
    },
  );

  it("com credito, o modelo local nao e chamado", async () => {
    const openai = provider(() => Promise.resolve(reply("openai")));
    const local = provider(() => Promise.resolve(reply("local")));
    const result = await new FallbackModelProvider(openai, local).invoke(
      request,
    );
    expect(result.text).toBe("openai");
    expect(local.invoke).not.toHaveBeenCalled();
  });

  it.each([
    [429, "rate_limit_exceeded"],
    [401, "invalid_api_key"],
    [500, "server_error"],
  ])("erro %i %s continua aparecendo", async (status, code) => {
    const error = apiError(status, code);
    const local = provider(() => Promise.resolve(reply("local")));
    await expect(
      new FallbackModelProvider(
        provider(() => Promise.reject(error)),
        local,
      ).invoke(request),
    ).rejects.toBe(error);
    expect(local.invoke).not.toHaveBeenCalled();
  });

  it("pausa a OpenAI e volta para ela quando o prazo passa", async () => {
    let now = 0;
    const openai = provider(() =>
      Promise.reject(apiError(429, "credit_balance_exhausted")),
    );
    const fallback = new FallbackModelProvider(
      openai,
      provider(() => Promise.resolve(reply("local"))),
      undefined,
      () => now,
    );
    await fallback.invoke(request);
    now = 299_000;
    await fallback.invoke(request);
    expect(openai.invoke).toHaveBeenCalledTimes(1);

    openai.invoke.mockResolvedValue(reply("openai"));
    now = 300_000;
    expect((await fallback.invoke(request)).text).toBe("openai");
  });

  it("reconhece o erro embrulhado por outra camada", () => {
    const error = new Error("falhou", {
      cause: apiError(429, "credit_balance_exhausted"),
    });
    expect(isCreditExhausted(error)).toBe(true);
    expect(isCreditExhausted(new Error("credit_balance_exhausted"))).toBe(
      false,
    );
  });
});

describe("modelo local pelo Ollama", () => {
  let server: Server | undefined;

  afterEach(() => {
    server?.close();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  async function ollama(status: number, body: unknown) {
    const received: Array<Record<string, unknown>> = [];
    server = createServer((incoming, outgoing) => {
      let raw = "";
      incoming.on("data", (chunk) => (raw += chunk));
      incoming.on("end", () => {
        received.push({ url: incoming.url, ...JSON.parse(raw) });
        outgoing.writeHead(status).end(JSON.stringify(body));
      });
    });
    await new Promise<void>((done) => {
      server?.listen(0, "127.0.0.1", done);
    });
    const { port } = server.address() as AddressInfo;
    vi.resetModules();
    vi.stubEnv("OLLAMA_BASE_URL", `http://127.0.0.1:${port}/`);
    vi.stubEnv("OLLAMA_MODEL", "local-test");
    const { OllamaModelProvider } =
      await import("../../src/modules/model/ollama-model-provider.js");
    return { provider: new OllamaModelProvider(), received };
  }

  const services = tool(async () => "", {
    name: "list_services",
    description: "Lista servicos",
    schema: z.object({ query: z.string() }),
  });

  it("manda prompt, janela e ferramentas, e le a chamada de ferramenta", async () => {
    const { provider: local, received } = await ollama(200, {
      message: {
        role: "assistant",
        content: "",
        tool_calls: [
          { function: { name: "list_services", arguments: { query: "gel" } } },
          { function: { name: "list_services", arguments: { query: "pe" } } },
        ],
      },
    });
    const result = await local.invoke({ ...request, tools: [services] });

    expect(result.toolCalls).toEqual([
      { id: expect.any(String), name: "list_services", args: { query: "gel" } },
    ]);
    expect(result.servedBy).toEqual({
      provider: "ollama",
      model: "local-test",
    });
    expect(received[0]).toMatchObject({
      url: "/api/chat",
      model: "local-test",
      stream: false,
      think: false,
      options: { num_ctx: 16_384 },
      messages: [
        { role: "system", content: request.instructions },
        { role: "user", content: "Quanto custa manicure?" },
      ],
      tools: [{ type: "function", function: { name: "list_services" } }],
    });
  });

  it("continua um turno que a OpenAI comecou", async () => {
    const { provider: local, received } = await ollama(200, {
      message: { role: "assistant", content: " Custa R$ 30. " },
    });
    const result = await local.invoke({
      ...request,
      turns: [
        {
          response: {
            id: "resp_1",
            text: "",
            toolCalls: [
              { id: "c1", name: "list_services", args: { query: "manicure" } },
            ],
            continuation: new AIMessage("mensagem da OpenAI"),
          },
          toolResults: [
            { toolCallId: "c1", toolName: "list_services", content: "R$ 30" },
          ],
        },
      ],
    });
    expect(result.text).toBe("Custa R$ 30.");
    expect(received[0]?.messages).toEqual([
      { role: "system", content: request.instructions },
      { role: "user", content: "Quanto custa manicure?" },
      {
        role: "assistant",
        content: "",
        tool_calls: [
          {
            function: {
              name: "list_services",
              arguments: { query: "manicure" },
            },
          },
        ],
      },
      { role: "tool", content: "R$ 30", tool_name: "list_services" },
    ]);
  });

  // "XML syntax error on line 6": chamada mal formada pelo modelo local, que
  // derrubava o turno para a profissional (2026-12-27).
  it("tenta de novo uma vez quando o Ollama devolve 500", async () => {
    const { provider: local, received } = await ollama(500, {
      error: "XML syntax error",
    });
    await expect(local.invoke(request)).rejects.toThrow("500");
    expect(received).toHaveLength(2);
  });

  // O modelo local chamava `send_message` como ferramenta, ouvia a recusa ate o
  // limite de voltas e a conversa caia na profissional (2026-12-27).
  it("resposta final chamada como ferramenta vira texto", async () => {
    const { provider: local } = await ollama(200, {
      message: {
        role: "assistant",
        content: "",
        tool_calls: [
          {
            function: {
              name: "send_message",
              arguments: { messages: ["Prontinho!"], confidence: 0.9 },
            },
          },
        ],
      },
    });
    const result = await local.invoke({ ...request, tools: [services] });
    expect(result.toolCalls).toEqual([]);
    expect(JSON.parse(result.text)).toEqual({
      action: "send_message",
      confidence: 0.9,
      messages: ["Prontinho!"],
    });
  });

  it("ferramenta desconhecida sem texto continua sendo recusada pelo assistente", async () => {
    const { provider: local } = await ollama(200, {
      message: {
        role: "assistant",
        content: "",
        tool_calls: [{ function: { name: "delete_all", arguments: {} } }],
      },
    });
    const result = await local.invoke({ ...request, tools: [services] });
    expect(result.toolCalls.map((call) => call.name)).toEqual(["delete_all"]);
  });

  it("erro do Ollama nao vira resposta vazia", async () => {
    const { provider: local } = await ollama(404, { error: "model not found" });
    await expect(local.invoke(request)).rejects.toThrow("Ollama answered 404");
  });
});
