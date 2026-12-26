import { describe, expect, it } from "vitest";

import { HandoffService } from "../../src/modules/handoff/HandoffService.js";

/**
 * Revisão de 2026-12-25: a conversa que a IA passava para a profissional por
 * falha do turno ou por mídia que ela não trata abria a espera e não aparecia
 * em Atividade.
 */
function subject(openHandoff: boolean) {
  const activity: Array<Record<string, unknown>> = [];
  const prisma = {
    conversation: {
      upsert: async () => ({
        id: "conv-1",
        customerName: "Ana Souza",
        externalContactId: "5511999990000",
      }),
    },
    handoff: {
      findFirst: async () => (openHandoff ? { id: "handoff-1" } : null),
      create: async () => ({ id: "handoff-2" }),
    },
    contact: { findFirst: async () => null },
    activityLog: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        activity.push(data);
        return data;
      },
    },
  };
  return {
    activity,
    handoff: new HandoffService(prisma as never, {
      tenantId: "tenant-1",
      channelId: "channel-1",
    }),
  };
}

describe("conversa passada pela IA em Atividade", () => {
  it("registra o fato e o motivo, sem o detalhe interno", async () => {
    const { activity, handoff } = subject(false);
    await handoff.pauseIndefinitely(
      "5511999990000",
      "image_received",
      "detalhe interno",
    );
    expect(activity).toEqual([
      expect.objectContaining({
        tenantId: "tenant-1",
        actorType: "AI",
        action: "conversation.handoff_requested",
        entityId: "conv-1",
        entityLabel: "Ana Souza",
        details: { reason: "image_received" },
      }),
    ]);
  });

  it("não repete quando a conversa já esperava pela profissional", async () => {
    const { activity, handoff } = subject(true);
    await handoff.pauseIndefinitely("5511999990000", "image_received");
    expect(activity).toEqual([]);
  });

  it("comando da própria profissional não vira ato da IA", async () => {
    const { activity, handoff } = subject(false);
    await handoff.pauseIndefinitely("5511999990000", "comando", undefined, {
      byOwner: true,
    });
    expect(activity).toEqual([]);
  });
});
