import { describe, expect, it } from "vitest";

import { buildKnowledgePrompt } from "../../src/modules/prompts/knowledge.js";

// Decisao do dono de 2026-12-26: a resposta ligada a um servico vale antes de a
// cliente escolher, mas so para o servico dela.
describe("resposta ligada a um servico", () => {
  const answer = {
    documentId: "d1",
    chunkId: "c1",
    type: "FAQ" as const,
    serviceId: "alongamento",
    title: "Quanto dura?",
    source: "manual",
    version: "1",
    content: "De 20 a 30 dias.",
    metadata: null,
    score: 0.9,
  };
  const prompt = (outOfFocus: boolean) =>
    buildKnowledgePrompt({
      requested: true,
      results: [outOfFocus ? { ...answer, outOfFocus } : answer],
    }).join("\n");

  it("fora de foco, diz de qual servico e", () => {
    expect(prompt(true)).toContain("vale somente para o servico alongamento");
    expect(prompt(true)).not.toContain("| regra do servico em foco");
  });

  it("em foco, continua como antes", () => {
    expect(prompt(false)).toContain("| regra do servico em foco");
  });
});
