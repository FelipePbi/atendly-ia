/**
 * O que sai para a OpenAI, lido no pedido HTTP: o LangChain descarta a opção de
 * raciocínio dos modelos que não conhece, e o `gpt-transcribe` trocou o nome do
 * campo de idioma (2026-12-27).
 */
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

function stubOpenAi(variables: Record<string, string>) {
  vi.resetModules();
  vi.stubEnv("OPENAI_API_KEY", "test-api-key");
  vi.stubEnv("OPENAI_BASE_URL", "https://openai.test/v1");
  for (const [name, value] of Object.entries(variables)) {
    vi.stubEnv(name, value);
  }
}

async function modelRequest(variables: Record<string, string>) {
  stubOpenAi(variables);
  const bodies: Record<string, unknown>[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: unknown, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      return Response.json({ error: { message: "teste" } }, { status: 400 });
    }),
  );
  const { LangChainModelProvider } =
    await import("../../src/modules/model/model-provider.js");
  await expect(
    new LangChainModelProvider().invoke({
      instructions: "Atenda.",
      messages: [{ role: "user", content: "oi" }],
      turns: [],
      tools: [],
    }),
  ).rejects.toThrow();
  return bodies[0];
}

describe("pedido ao modelo", () => {
  it.each(["gpt-6-luna", "gpt-5.4-mini"])(
    "%s responde sem raciocínio, com o teto de tokens",
    async (model) => {
      expect(await modelRequest({ OPENAI_MODEL: model })).toMatchObject({
        max_output_tokens: 600,
        model,
        reasoning: { effort: "none" },
      });
    },
  );

  it("sem valor, vale o padrão do modelo", async () => {
    const body = await modelRequest({
      OPENAI_MODEL: "gpt-6-luna",
      OPENAI_REASONING_EFFORT: "",
    });
    expect(body).toBeDefined();
    expect(body?.reasoning).toBeUndefined();
  });
});

describe("pedido de transcrição", () => {
  async function transcriptionForm(model?: string) {
    stubOpenAi(model ? { OPENAI_TRANSCRIPTION_MODEL: model } : {});
    let form = new FormData();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: unknown, init: RequestInit) => {
        form = init.body as FormData;
        return Response.json({ languages: [{ code: "pt" }], text: "oi" });
      }),
    );
    const { OpenAiTranscriptionProvider } =
      await import("../../src/modules/media/openai-transcription-provider.js");
    const result = await new OpenAiTranscriptionProvider().transcribe({
      audio: { data: Buffer.from("audio"), mimetype: "audio/ogg" },
    });
    expect(result.text).toBe("oi");
    return form;
  }

  it("o padrão é o gpt-transcribe, com a lista de idiomas", async () => {
    const form = await transcriptionForm();
    expect(form.get("model")).toBe("gpt-transcribe");
    expect(form.getAll("languages[]")).toEqual(["pt"]);
    expect(form.has("language")).toBe(false);
  });

  it("modelo anterior continua com um idioma só", async () => {
    const form = await transcriptionForm("gpt-4o-mini-transcribe");
    expect(form.get("language")).toBe("pt");
    expect(form.has("languages[]")).toBe(false);
  });
});
