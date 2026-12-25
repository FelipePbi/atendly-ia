import { describe, expect, it } from "vitest";

import { buildSystemPrompt, promptFacts } from "../../src/modules/prompts/system.js";

/**
 * As regras do prompt têm exemplos com valor e hora. As conferências da
 * resposta os aceitavam como prova, e um preço inventado passava (evals das
 * conversas simuladas, 25/12/2026).
 */
describe("fatos do prompt", () => {
  const { text } = buildSystemPrompt({
    aiSettings: { aiEnabled: true, tone: "CASUAL" },
    businessHours: "terça a sexta das 9h às 18h",
    groupedMessages: "quanto custa a nail art?",
    otherInfo: "Aceitamos Pix. Taxa de deslocamento de R$ 25.",
    state: { appointmentDraft: { totalPrice: 80 } },
  });

  it("ficam o que é do negócio e da conversa", () => {
    const facts = promptFacts(text);
    expect(facts).toContain("Taxa de deslocamento de R$ 25");
    expect(facts).toContain("terça a sexta das 9h às 18h");
    expect(facts).toContain("quanto custa a nail art?");
    expect(facts).toContain('"totalPrice": 80');
  });

  it("saem as regras, com os exemplos delas", () => {
    expect(text).toContain("custa R$ 120");
    const facts = promptFacts(text);
    expect(facts).not.toContain("R$ 120");
    expect(facts).not.toContain("REGRAS PRINCIPAIS");
  });
});
