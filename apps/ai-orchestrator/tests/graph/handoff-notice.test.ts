import { describe, expect, it, vi } from "vitest";

import { InboundMessageProcessor } from "../../src/modules/channel/InboundMessageProcessor.js";

/**
 * Bateria de conversas de 2026-12-25: a IA chamava request_human_handoff, a
 * pausa criada pela própria ferramenta encerrava o turno e a cliente que
 * pediu uma pessoa, ou reclamou, ficava sem nenhuma resposta.
 */
function subject(input: { handoffCall: boolean }) {
  let paused = false;
  let step = 0;
  const automation = {
    handleIncomingText: vi.fn(),
    handleBufferedText: vi.fn(),
    markOutboundMessageSent: vi.fn(),
    markOutboundDelivery: vi.fn().mockResolvedValue(undefined),
    recordManualOutboundText: vi.fn(),
    recordInboundText: vi.fn().mockResolvedValue({
      conversationId: "conversation-1",
      messageRecordId: "inbound-1",
    }),
    prepareGraphTurn: vi.fn().mockResolvedValue({
      conversationId: "conversation-1",
      tenantId: "tenant-1",
      channelId: "channel-1",
      turns: [],
    }),
    invokeGraphAgent: vi.fn().mockImplementation(async (session: unknown) => ({
      session,
      response: {
        id: `model-${++step}`,
        text: step === 1 ? "" : "Vou chamar a profissional, tá?",
        toolCalls:
          step === 1
            ? [
                {
                  id: "call-1",
                  name: input.handoffCall
                    ? "request_human_handoff"
                    : "list_services",
                  args: { reason: "human_requested" },
                },
              ]
            : [],
        continuation: null,
      },
    })),
    executeGraphTools: vi.fn().mockImplementation(async (session, calls) => {
      paused = true;
      return {
        session,
        toolResults: [
          {
            toolCallId: calls[0].id,
            toolName: calls[0].name,
            content: JSON.stringify({ ok: true, data: {} }),
          },
        ],
      };
    }),
    advanceGraphTurn: vi
      .fn()
      .mockImplementation((session, response, toolResults) => ({
        ...session,
        turns: [...session.turns, { response, toolResults }],
      })),
    completeGraphTurn: vi.fn().mockResolvedValue({
      text: "Vou chamar a profissional, tá?",
      conversationId: "conversation-1",
      messageRecordId: "outbound-1",
    }),
    failGraphTurn: vi.fn(),
  };
  const provider = {
    sendText: vi
      .fn()
      .mockResolvedValue({
        provider: "evolution-go",
        messageId: "sent-1",
        raw: {},
      }),
  };
  const processor = new InboundMessageProcessor(
    automation as never,
    provider as never,
    { remember: vi.fn().mockResolvedValue(true) } as never,
    {
      isBotPaused: vi.fn().mockImplementation(async () => paused),
      isBotOutboundMessage: vi.fn().mockResolvedValue(false),
      getBotPauseContext: vi.fn().mockResolvedValue(null),
      pauseForHuman: vi.fn(),
      pauseIndefinitely: vi.fn(),
      resumeBot: vi.fn(),
    } as never,
    undefined,
    {
      debounce: false,
      runtime: {
        resolveConversationId: vi.fn().mockResolvedValue("conversation-1"),
        loadTenantConfig: vi.fn().mockResolvedValue({
          channelConnected: true,
          tenantConfig: {
            aiEnabled: true,
            tone: "BALANCED",
            promptVersion: "x",
          },
        }),
        loadConversation: vi.fn().mockImplementation(async () => ({
          status: paused ? "HUMAN_HANDOFF" : "ACTIVE",
          humanHandoff: paused,
          externalContactId: "5511999999999",
        })),
        loadToolResults: vi.fn().mockResolvedValue([]),
      },
    } as never,
  );
  return { automation, processor, provider };
}

const message = {
  provider: "evolution-go",
  tenantId: "tenant-1",
  channelId: "channel-1",
  userId: "user-1",
  requestId: "request-1",
  instanceId: "instance-1",
  messageId: "message-1",
  chatId: "5511999999999@s.whatsapp.net",
  customerPhone: "5511999999999",
  fromMe: false,
  isGroup: false,
  kind: "text",
  text: "quero falar com uma pessoa de verdade",
  raw: {},
} as const;

describe("aviso para a cliente depois de chamar a profissional", () => {
  it("a pausa criada pelo próprio pedido não cala o aviso", async () => {
    const { processor, provider } = subject({ handoffCall: true });
    await processor.handleInboundMessage(message as never);
    expect(provider.sendText).toHaveBeenCalledTimes(1);
  });

  it("a profissional que assume no meio do turno continua calando a IA", async () => {
    const { processor, provider } = subject({ handoffCall: false });
    await processor.handleInboundMessage(message as never);
    expect(provider.sendText).not.toHaveBeenCalled();
  });
});
