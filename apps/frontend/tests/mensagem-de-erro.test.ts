import { describe, expect, test } from "vitest";

import { shownMessage } from "@/data/http/shownMessage";
import {
  handoffReasonCopy,
  handoffReasonLabel,
} from "@/features/conversations/conversationState";
import { waitingReasonLabel } from "@/features/conversations/format";

/**
 * Revisão da área logada de 2026-12-25: várias telas mostravam a mensagem do
 * servidor, escrita em inglês para quem desenvolve, e o código do motivo com
 * que a IA passa a conversa.
 */
describe("o que o servidor escreve em inglês não chega à tela", () => {
  test.each([
    [500, "Internal server error."],
    [502, "scheduling-service request failed."],
    [503, "Service Unavailable"],
    [409, "Time block overlaps an existing appointment."],
    [404, "Service was not found."],
    [401, "Authentication required."],
    [400, "Invalid revenue query."],
    [400, ""],
  ])("%i %s", (status, message) => {
    const shown = shownMessage(status, message);
    expect(shown).not.toBe(message);
    expect(shown).toMatch(/[à-ú]|de novo/u);
    expect(shown).not.toMatch(/\b(the|not|error|failed|required)\b/i);
  });

  test("mensagem que já está em português passa como veio", () => {
    const message =
      "Muitas tentativas. Aguarde alguns minutos e tente novamente.";
    expect(shownMessage(429, message)).toBe(message);
  });
});

describe("motivo da conversa passada para a profissional", () => {
  // A lista de `apps/ai-orchestrator/src/modules/prompts/handoff.ts`.
  test.each([
    "complaint_or_sensitive",
    "discount",
    "human_requested",
    "low_confidence",
    "manual_handoff",
    "personal_contact",
    "spam",
    "supplier_or_partner",
  ])("%s vira frase", (code) => {
    expect(handoffReasonLabel(code)).toBeTruthy();
    for (const copy of [
      handoffReasonLabel(code),
      handoffReasonCopy(code),
      waitingReasonLabel(code),
    ]) {
      expect(copy).not.toBe(code);
      expect(copy).not.toContain("_");
    }
  });

  test("código que a tela não conhece não aparece; texto da IA aparece", () => {
    expect(handoffReasonLabel("novo_codigo_interno")).toBeNull();
    expect(handoffReasonCopy("novo_codigo_interno")).toBe(
      "A IA passou a conversa para você.",
    );
    expect(waitingReasonLabel("novo_codigo_interno")).toBeNull();
    expect(handoffReasonLabel("cliente quer orçamento de noiva")).toBe(
      "cliente quer orçamento de noiva",
    );
  });
});
