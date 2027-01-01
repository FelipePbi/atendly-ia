/**
 * Roteamento por kind para imagem, documento, video e sticker (Goal013/WU-04).
 *
 * Antes deste Goal, toda midia nao textual caia na mesma resposta generica.
 * Estes testes provam a divisao por kind: imagem com IA elegivel vira handoff
 * deterministico sem chamar o modelo e sem interpretar a legenda; documento e
 * video confirmam o recebimento sem modelo nem handoff, mas a legenda do
 * documento segue como texto normal do contato; sticker, GIF e kind
 * desconhecido nao respondem, nao renovam sessao e nao geram handoff.
 */
import { describe, expect, it, vi } from "vitest";

import { asksForOwnPhoto } from "../../src/modules/assistant/reply-review.js";
import type { ChannelInboundMessage } from "../../src/modules/channel/domain/ChannelMessage.js";
import { InboundMessageProcessor } from "../../src/modules/channel/InboundMessageProcessor.js";
import type { GraphRuntimePort } from "../../src/modules/graph/graph-runtime.js";
import { HandoffService } from "../../src/modules/handoff/HandoffService.js";
import type { SessionSnapshot } from "../../src/modules/session/SessionService.js";
import { createFakePrisma } from "../session/support/fake-prisma.js";

function baseMessage(
  overrides: Partial<ChannelInboundMessage> = {},
): ChannelInboundMessage {
  return {
    provider: "evolution-go",
    tenantId: "tenant-1",
    channelId: "channel-1",
    userId: "user-1",
    requestId: "request-1",
    instanceId: "instance-1",
    messageId: "message-1",
    chatId: "5511999999999@s.whatsapp.net",
    customerPhone: "5511999999999",
    customerName: "Maria",
    fromMe: false,
    isGroup: false,
    kind: "text",
    text: "Oi, quero agendar",
    raw: {},
    ...overrides,
  };
}

function snapshot(overrides: Partial<SessionSnapshot> = {}): SessionSnapshot {
  return {
    contactId: "contact-1",
    sessionId: "session-1",
    externalContactId: "5511999999999",
    ignored: false,
    aiPaused: false,
    category: "UNCLASSIFIED",
    categorySource: "AUTOMATIC",
    humanHandling: false,
    inboundVersion: 4,
    startedAt: new Date("2026-09-13T10:00:00.000Z").toISOString(),
    expiresAt: new Date("2026-09-14T10:00:00.000Z").toISOString(),
    contextResetAt: null,
    ...overrides,
  };
}

function buildSubject(
  options: { handoff?: HandoffService; session?: SessionSnapshot } = {},
) {
  let inboundCounter = 0;
  const automation = {
    handleIncomingText: vi.fn(),
    markOutboundMessageSent: vi.fn().mockResolvedValue(undefined),
    markOutboundDelivery: vi.fn().mockResolvedValue(undefined),
    recordManualOutboundText: vi.fn().mockResolvedValue({
      conversationId: "conversation-1",
      messageRecordId: "manual-1",
    }),
    recordInboundText: vi.fn().mockImplementation(async () => {
      inboundCounter += 1;
      return {
        conversationId: "conversation-1",
        messageRecordId: `inbound-${inboundCounter}`,
      };
    }),
    handleBufferedText: vi.fn(),
    prepareGraphTurn: vi.fn().mockResolvedValue({
      conversationId: "conversation-1",
      tenantId: "tenant-1",
      channelId: "channel-1",
    }),
    invokeGraphAgent: vi.fn().mockImplementation(async (session: unknown) => ({
      session,
      response: { id: "model-1", text: "ok", toolCalls: [], continuation: null },
    })),
    executeGraphTools: vi.fn(),
    advanceGraphTurn: vi.fn(),
    completeGraphTurn: vi.fn().mockResolvedValue({
      text: "Resposta",
      conversationId: "conversation-1",
      messageRecordId: "outbound-1",
    }),
    failGraphTurn: vi.fn().mockResolvedValue(undefined),
  };
  const knowledge = { search: vi.fn().mockResolvedValue([]) };
  const provider = {
    sendText: vi.fn().mockResolvedValue({
      provider: "evolution-go",
      messageId: "sent-1",
      raw: {},
    }),
  };
  const idempotency = { remember: vi.fn().mockResolvedValue(true) };
  const handoff = {
    isBotPaused: vi.fn().mockResolvedValue(false),
    isBotOutboundMessage: vi.fn().mockResolvedValue(false),
    getBotPauseContext: vi.fn().mockResolvedValue(null),
    pauseForHuman: vi.fn().mockResolvedValue(undefined),
    pauseIndefinitely: vi.fn().mockResolvedValue(undefined),
    resumeBot: vi.fn().mockResolvedValue(undefined),
  };
  const current = options.session ?? snapshot();
  const sessions = {
    resolveContext: vi.fn().mockResolvedValue(current),
    recordContactMessage: vi.fn().mockResolvedValue(current),
    evaluate: vi.fn().mockResolvedValue({ reason: null }),
    assumeHumanControl: vi.fn().mockResolvedValue(current),
    setContactAiPaused: vi.fn().mockResolvedValue(undefined),
    releaseToAi: vi.fn().mockResolvedValue({ ...current, humanHandling: false }),
  };
  const runtime: GraphRuntimePort = {
    resolveConversationId: vi.fn().mockResolvedValue("conversation-1"),
    loadTenantConfig: vi.fn().mockResolvedValue({
      channelConnected: true,
      tenantConfig: {
        aiEnabled: true,
        tone: "BALANCED",
        promptVersion: "scheduling_v1.0.0",
      },
    }),
    loadConversation: vi.fn().mockResolvedValue({
      status: "ACTIVE",
      humanHandoff: false,
      externalContactId: "5511999999999",
      contactId: "contact-1",
    }),
    loadToolResults: vi.fn().mockResolvedValue([]),
  };

  return {
    automation,
    knowledge,
    provider,
    idempotency,
    handoff,
    sessions,
    processor: new InboundMessageProcessor(
      automation as never,
      provider,
      idempotency,
      options.handoff ?? handoff,
      undefined,
      {
        debounce: false,
        runtime,
        knowledge: knowledge as never,
        sessions,
      },
    ),
  };
}

describe("imagem: handoff deterministico sem modelo", () => {
  it("gera handoff com reason proprio e resposta fixa, sem chamar o modelo", async () => {
    const subject = buildSubject();

    await expect(
      subject.processor.handleInboundMessage(
        baseMessage({ kind: "image", text: undefined }),
      ),
    ).resolves.toMatchObject({ action: "unsupported_handoff" });

    expect(subject.handoff.pauseIndefinitely).toHaveBeenCalledWith(
      "5511999999999",
      "image_received",
      expect.any(String),
    );
    expect(subject.provider.sendText).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "5511999999999",
        text: expect.stringContaining("imagem"),
      }),
    );
    expect(subject.automation.prepareGraphTurn).not.toHaveBeenCalled();
    expect(subject.automation.invokeGraphAgent).not.toHaveBeenCalled();
    expect(subject.automation.handleIncomingText).not.toHaveBeenCalled();
  });

  it("nao interpreta a legenda da imagem como pedido", async () => {
    const subject = buildSubject();

    await expect(
      subject.processor.handleInboundMessage(
        baseMessage({
          kind: "image",
          text: "quero agendar amanha as 10h, é urgente",
        }),
      ),
    ).resolves.toMatchObject({ action: "unsupported_handoff" });

    expect(subject.handoff.pauseIndefinitely).toHaveBeenCalledWith(
      "5511999999999",
      "image_received",
      expect.any(String),
    );
    expect(subject.automation.prepareGraphTurn).not.toHaveBeenCalled();
    expect(subject.automation.handleIncomingText).not.toHaveBeenCalled();
  });

  it("em atendimento humano so persiste a imagem, sem handoff nem resposta", async () => {
    const subject = buildSubject({
      session: snapshot({ humanHandling: true }),
    });

    await expect(
      subject.processor.handleInboundMessage(
        baseMessage({ kind: "image", text: undefined }),
      ),
    ).resolves.toMatchObject({ action: "paused_conversation" });

    expect(subject.handoff.pauseIndefinitely).not.toHaveBeenCalled();
    expect(subject.provider.sendText).not.toHaveBeenCalled();
  });

  it("contato ignorado persiste a imagem sem handoff nem resposta", async () => {
    const subject = buildSubject({ session: snapshot({ ignored: true }) });

    await expect(
      subject.processor.handleInboundMessage(
        baseMessage({ kind: "image", text: undefined }),
      ),
    ).resolves.toMatchObject({ action: "ignored_contact" });

    expect(subject.handoff.pauseIndefinitely).not.toHaveBeenCalled();
    expect(subject.provider.sendText).not.toHaveBeenCalled();
  });
});

/** Conversa ja reconhecida como de cliente. */
const customer = snapshot({ category: "COMMERCIAL" });

// 31/12/2026: um parente da profissional mandou um video, sem nunca ter falado
// com o negocio, e a IA ja saiu pedindo para ele escrever o que precisava.
describe("sem certeza de que e cliente, a profissional e chamada em silencio (D-282)", () => {
  it.each(["video", "document"] as const)(
    "%s de quem nao esta no cadastro",
    async (kind) => {
      const subject = buildSubject();
      const isRegisteredCustomer = vi.fn().mockResolvedValue(false);
      Object.assign(subject.automation, { isRegisteredCustomer });

      await expect(
        subject.processor.handleInboundMessage(
          baseMessage({ kind, text: undefined }),
        ),
      ).resolves.toMatchObject({ action: "handed_off_silently" });

      expect(isRegisteredCustomer).toHaveBeenCalledTimes(1);
      expect(subject.handoff.pauseIndefinitely).toHaveBeenCalledWith(
        "5511999999999",
        "media_from_unknown",
        expect.any(String),
      );
      expect(subject.provider.sendText).not.toHaveBeenCalled();
      expect(subject.automation.recordInboundText).toHaveBeenCalledTimes(1);
    },
  );

  it("video de quem esta no cadastro segue com a confirmacao", async () => {
    const subject = buildSubject();
    Object.assign(subject.automation, {
      isRegisteredCustomer: vi.fn().mockResolvedValue(true),
    });

    await expect(
      subject.processor.handleInboundMessage(
        baseMessage({ kind: "video", text: undefined }),
      ),
    ).resolves.toMatchObject({ action: "unsupported_message" });
    expect(subject.handoff.pauseIndefinitely).not.toHaveBeenCalled();
  });
});

// 31/12/2026: a IA disse que nao tinha acesso, ofereceu foto de trabalhos e
// depois disse que tambem nao tinha; a profissional teve de assumir.
describe("pedido de foto dela (D-282)", () => {
  it("chama a profissional sem modelo e sem resposta", async () => {
    const subject = buildSubject({ session: customer });

    await expect(
      subject.processor.handleInboundMessage(
        baseMessage({ text: "Tem alguma foto dos meus cílios?" }),
      ),
    ).resolves.toMatchObject({ action: "handed_off_silently" });

    expect(subject.handoff.pauseIndefinitely).toHaveBeenCalledWith(
      "5511999999999",
      "photo_requested",
      expect.any(String),
    );
    expect(subject.automation.invokeGraphAgent).not.toHaveBeenCalled();
    expect(subject.provider.sendText).not.toHaveBeenCalled();
  });

  it.each([
    "me manda a foto da minha sobrancelha",
    "vc consegue me passar as fotos que você tirou?",
    "tirou foto do meu cabelo?",
  ])("pede: %s", (text) => expect(asksForOwnPhoto(text)).toBe(true));
  it.each([
    "tem foto dos trabalhos?",
    "posso te mandar uma foto da minha unha?",
    "te mandei a foto do meu cílio",
    "como troco a foto da minha página?",
    "quero marcar meu horário",
  ])("nao pede: %s", (text) => expect(asksForOwnPhoto(text)).toBe(false));
});

describe("documento: aparece sem interpretacao", () => {
  it("sem legenda responde com confirmacao fixa e nao chama o modelo", async () => {
    const subject = buildSubject({ session: customer });

    await expect(
      subject.processor.handleInboundMessage(
        baseMessage({ kind: "document", text: undefined }),
      ),
    ).resolves.toMatchObject({ action: "unsupported_message" });

    expect(subject.provider.sendText).toHaveBeenCalledWith(
      expect.objectContaining({ text: expect.stringContaining("documento") }),
    );
    expect(subject.automation.prepareGraphTurn).not.toHaveBeenCalled();
    expect(subject.handoff.pauseIndefinitely).not.toHaveBeenCalled();
  });

  it("legenda vira texto do contato e o arquivo fica fora do modelo", async () => {
    const subject = buildSubject({ session: customer });

    await expect(
      subject.processor.handleInboundMessage(
        baseMessage({
          kind: "document",
          text: "quanto custa o servico de manutencao?",
        }),
      ),
    ).resolves.toMatchObject({ action: "replied" });

    expect(subject.automation.prepareGraphTurn).toHaveBeenCalledWith(
      expect.objectContaining({
        text: "quanto custa o servico de manutencao?",
      }),
    );
  });
});

describe("video: aparece sem interpretacao", () => {
  it("responde com confirmacao fixa e nao chama o modelo, mesmo com legenda", async () => {
    const subject = buildSubject({ session: customer });

    await expect(
      subject.processor.handleInboundMessage(
        baseMessage({ kind: "video", text: "olha esse video" }),
      ),
    ).resolves.toMatchObject({ action: "unsupported_message" });

    expect(subject.provider.sendText).toHaveBeenCalledWith(
      expect.objectContaining({ text: expect.stringContaining("vídeo") }),
    );
    expect(subject.automation.prepareGraphTurn).not.toHaveBeenCalled();
    expect(subject.handoff.pauseIndefinitely).not.toHaveBeenCalled();
  });
});

describe("gif: video que nao decide nada", () => {
  it("persiste sem resposta, sem handoff e sem renovar sessao", async () => {
    const subject = buildSubject();

    await expect(
      subject.processor.handleInboundMessage(
        baseMessage({
          kind: "video",
          text: undefined,
          media: {
            mimetype: "video/mp4",
            hasBase64: true,
            hasMediaUrl: false,
            tooLarge: false,
            gifPlayback: true,
          },
        }),
      ),
    ).resolves.toMatchObject({ action: "unsupported_media_kind" });

    expect(subject.provider.sendText).not.toHaveBeenCalled();
    expect(subject.handoff.pauseIndefinitely).not.toHaveBeenCalled();
    expect(subject.sessions.recordContactMessage).not.toHaveBeenCalled();
    expect(subject.automation.prepareGraphTurn).not.toHaveBeenCalled();
    // Persistido como qualquer outra mensagem do contato: o que muda e a
    // decisao, nao a visibilidade na inbox.
    expect(subject.automation.recordInboundText).toHaveBeenCalledTimes(1);
  });

  it("video comum (sem gifPlayback) continua confirmando o recebimento", async () => {
    const subject = buildSubject({ session: customer });

    await expect(
      subject.processor.handleInboundMessage(
        baseMessage({
          kind: "video",
          text: undefined,
          media: {
            mimetype: "video/mp4",
            hasBase64: true,
            hasMediaUrl: false,
            tooLarge: false,
          },
        }),
      ),
    ).resolves.toMatchObject({ action: "unsupported_message" });

    expect(subject.provider.sendText).toHaveBeenCalledWith(
      expect.objectContaining({ text: expect.stringContaining("vídeo") }),
    );
    expect(subject.sessions.recordContactMessage).toHaveBeenCalled();
  });
});

describe("sticker e kind desconhecido: nao decidem nada", () => {
  it.each(["sticker", "unknown"] as const)(
    "persiste sem handoff, sem resposta e sem renovar sessao para kind %s",
    async (kind) => {
      const subject = buildSubject();

      await expect(
        subject.processor.handleInboundMessage(
          baseMessage({ kind, text: undefined }),
        ),
      ).resolves.toMatchObject({ action: "unsupported_media_kind" });

      expect(subject.handoff.pauseIndefinitely).not.toHaveBeenCalled();
      expect(subject.provider.sendText).not.toHaveBeenCalled();
      expect(subject.sessions.recordContactMessage).not.toHaveBeenCalled();
      expect(subject.automation.prepareGraphTurn).not.toHaveBeenCalled();
    },
  );
});

describe("despacho da resposta da IA recusa destino de grupo (Goal034)", () => {
  it("chatId de grupo chegando ao despacho recusa o envio em vez de mandar", async () => {
    // `isGroup: false` reproduz o estado impossivel: a entrada nao marcou o
    // jid como grupo, mas o chatId e um jid de grupo (mesmo predicado do
    // mapper). O despacho e o backstop, nao a primeira linha de defesa.
    const subject = buildSubject();

    await expect(
      subject.processor.handleInboundMessage(
        baseMessage({
          chatId: "120363012345678901@g.us",
          isGroup: false,
          kind: "text",
          text: "quero agendar",
        }),
      ),
    ).resolves.toMatchObject({ action: "send_refused_group" });

    expect(subject.provider.sendText).not.toHaveBeenCalled();
    expect(subject.automation.markOutboundDelivery).toHaveBeenCalledWith(
      expect.objectContaining({ state: "FAILED" }),
    );
  });
});

// Revisão de 2026-12-25: a cliente recebia "Recebi seu áudio, mas não
// consegui entender" ou "Recebi sua imagem" e a conversa do app não mostrava
// nada. Sem linha, o eco do WhatsApp também não era reconhecido: entrava como
// mensagem da profissional e a IA parava de atender aquela cliente.
describe("resposta fixa e gravada antes de sair e o eco dela nao pausa a IA", () => {
  const scope = { tenantId: "tenant-1", channelId: "channel-1" };

  it.each([
    ["image", "imagem"],
    ["document", "documento"],
    ["video", "vídeo"],
    ["audio", "por texto"],
  ] as const)("%s", async (kind, trecho) => {
    const { prisma, store } = createFakePrisma();
    const subject = buildSubject({
      handoff: new HandoffService(prisma, scope),
      session: customer,
    });

    await subject.processor.handleInboundMessage(
      baseMessage({ kind, messageId: `midia-${kind}`, text: undefined }),
    );

    expect(store.message.rows).toHaveLength(1);
    const [row] = store.message.rows;
    expect(row).toMatchObject({
      ...scope,
      conversationId: "conversation-1",
      deliveryState: "PENDING",
      direction: "OUTBOUND",
      source: "AI",
    });
    expect(row?.body).toContain(trecho);
    // O id da linha viaja no envio: é por ele que o eco e o recibo casam.
    expect(subject.provider.sendText).toHaveBeenCalledWith(
      expect.objectContaining({ correlationId: row?.correlationId }),
    );
    expect(subject.automation.markOutboundDelivery).toHaveBeenCalledWith(
      expect.objectContaining({ messageRecordId: row?.id, state: "SENT" }),
    );

    await expect(
      subject.processor.handleInboundMessage(
        baseMessage({
          fromMe: true,
          messageId: String(row?.correlationId),
          text: String(row?.body),
        }),
      ),
    ).resolves.toMatchObject({ action: "ignored_bot_outbound" });
    expect(subject.sessions.assumeHumanControl).not.toHaveBeenCalled();
    expect(subject.automation.recordManualOutboundText).not.toHaveBeenCalled();
  });

  it("o retry do mesmo turno reusa a linha em vez de criar outra", async () => {
    const { prisma, store } = createFakePrisma();
    const handoff = new HandoffService(prisma, scope);
    const input = {
      conversationId: "conversation-1",
      layout: "SINGLE" as const,
      text: "Recebi sua imagem",
      turnId: "channel-1:mensagem-1",
    };

    const first = await handoff.recordPlatformReply(input);
    const again = await handoff.recordPlatformReply(input);

    expect(again).toEqual(first);
    expect(store.message.rows).toHaveLength(1);
    expect(first.correlationId).toMatch(/^ai-[0-9a-f-]{36}$/u);
  });
});
