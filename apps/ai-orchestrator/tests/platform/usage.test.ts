import { describe, expect, it, vi } from "vitest";

import { usageCostUsd } from "../../src/modules/platform/model-prices.js";
import {
  meterUsage,
  usageErrorCode,
} from "../../src/modules/platform/usage-recorder.js";

describe("preço das chamadas", () => {
  it("cobra o token em cache pelo preço dele", () => {
    expect(
      usageCostUsd("openai", "gpt-6-luna", {
        inputTokens: 1_000_000,
        cachedInputTokens: 400_000,
        outputTokens: 1_000_000,
      }),
    ).toBeCloseTo(0.06 + 0.004 + 0.5, 8);
  });

  it("a versão datada tem o mesmo preço", () => {
    expect(
      usageCostUsd("openai", "gpt-6-luna-2026-10-01", { outputTokens: 2_000 }),
    ).toBeCloseTo(0.001, 8);
  });

  it("áudio é por minuto e o modelo local é de graça", () => {
    expect(
      usageCostUsd("openai", "gpt-transcribe", { audioSeconds: 30 }),
    ).toBeCloseTo(0.00225, 8);
    expect(usageCostUsd("ollama", "qualquer", { inputTokens: 9_999 })).toBe(0);
  });

  it("modelo sem preço não vira zero", () => {
    expect(usageCostUsd("openai", "gpt-7", { inputTokens: 10 })).toBeNull();
  });
});

describe("medição do consumo", () => {
  const scope = { tenantId: "t1", conversationId: "c1", kind: "REPLY" } as const;
  const call = { provider: "openai", model: "gpt-6-luna" };
  const store = (create = vi.fn().mockResolvedValue({})) => ({
    create,
    port: { aiUsageEvent: { create } } as never,
  });

  it("registra quem gastou, quanto e quanto demorou", async () => {
    const { create, port } = store();
    const result = await meterUsage(
      scope,
      call,
      async () => ({
        result: "oi",
        usage: { inputTokens: 1_000, outputTokens: 100 },
      }),
      port,
    );
    expect(result).toBe("oi");
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: "t1",
        conversationId: "c1",
        kind: "REPLY",
        status: "OK",
        inputTokens: 1_000,
        outputTokens: 100,
      }),
    });
    expect(create.mock.calls[0]![0].data.costUsd).toBeCloseTo(0.00015, 8);
  });

  it("registra a recusa por crédito e devolve o erro a quem chamou", async () => {
    const { create, port } = store();
    const failure = Object.assign(new Error("You exceeded your quota"), {
      code: "insufficient_quota",
    });
    await expect(
      meterUsage(scope, call, () => Promise.reject(failure), port),
    ).rejects.toBe(failure);
    expect(create.mock.calls[0]![0].data).toMatchObject({
      status: "ERROR",
      errorCode: "insufficient_quota",
      costUsd: 0,
    });
  });

  it("banco fora do ar não atrapalha a resposta", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { port } = store(vi.fn().mockRejectedValue(new Error("banco")));
    await expect(
      meterUsage(scope, call, async () => ({ result: 1, usage: {} }), port),
    ).resolves.toBe(1);
    await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce());
    warn.mockRestore();
  });

  it("sem dono, não registra", async () => {
    const { create, port } = store();
    await meterUsage(
      undefined,
      call,
      async () => ({ result: 1, usage: {} }),
      port,
    );
    expect(create).not.toHaveBeenCalled();
  });

  it("o código do erro nunca leva a mensagem do provedor", () => {
    expect(usageErrorCode({ status: 500, message: "texto da cliente" })).toBe(
      "http_500",
    );
    expect(usageErrorCode({ code: "texto com espaço", name: "Erro" })).toBe(
      "Erro",
    );
  });
});
