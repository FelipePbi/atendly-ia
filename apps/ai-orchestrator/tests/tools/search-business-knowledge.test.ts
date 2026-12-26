import { describe, expect, it, vi } from "vitest";

import type { PrismaClient } from "../../src/generated/prisma/client.js";
import type { KnowledgeSearchInput } from "../../src/modules/knowledge/knowledge-vector-store.js";
import { DEFAULT_BUSINESS_CONTEXT } from "../../src/modules/tenant-config/business-context.js";
import { AssistantToolRegistry } from "../../src/modules/tools/assistant-tools.js";

/** Revisão de 2026-12-25: o que a profissional escreve em Perguntas
 * frequentes precisa chegar à IA pela ferramenta de busca. */
function cenario(state: unknown) {
  const buscas: KnowledgeSearchInput[] = [];
  const registry = new AssistantToolRegistry(
    {
      conversation: { findUnique: vi.fn().mockResolvedValue({ state }) },
    } as unknown as PrismaClient,
    {} as never,
    {
      indexDocument: vi.fn(),
      search: async (input) => {
        buscas.push(input);
        return [];
      },
    },
  );
  const busca = (query: string) =>
    registry.execute(
      { id: "call-1", name: "search_business_knowledge", args: { query } },
      {
        conversationId: "conversation-1",
        tenantId: "tenant-1",
        channelId: "channel-1",
        userId: "user-1",
        requestId: "request-1",
        turnId: "turn-1",
        phone: "5511999999999",
        businessContext: DEFAULT_BUSINESS_CONTEXT,
        aiRunId: "run-1",
      },
    );
  return { busca, buscas };
}

describe("search_business_knowledge", () => {
  it("leva o serviço em foco, para achar a resposta ligada a ele", async () => {
    const { busca, buscas } = cenario({
      appointmentDraft: { services: [{ serviceId: "alongamento" }] },
    });
    await busca("quanto tempo dura");
    expect(buscas[0]?.focusServiceIds).toEqual(["alongamento"]);
  });

  it("sem serviço em foco, busca só o que é geral", async () => {
    const { busca, buscas } = cenario({});
    await busca("quanto tempo dura");
    expect(buscas[0]?.focusServiceIds).toEqual([]);
  });

  it.each([
    "politica para cancelar em cima da hora",
    "taxa de cancelamento do agendamento",
    "tolerância de atraso no horário",
    "valor da multa",
  ])("deixa buscar a política cadastrada: %s", async (query) => {
    const { busca, buscas } = cenario({});
    expect(await busca(query)).toMatchObject({ ok: true });
    expect(buscas).toHaveLength(1);
  });

  it.each(["quanto custa a manicure", "horário livre amanhã", "quero remarcar"])(
    "agenda e preço continuam vindo só do cadastro: %s",
    async (query) => {
      const { busca, buscas } = cenario({});
      expect(await busca(query)).toMatchObject({
        ok: false,
        error: { code: "KNOWLEDGE_QUERY_NOT_ALLOWED" },
      });
      expect(buscas).toHaveLength(0);
    },
  );
});
