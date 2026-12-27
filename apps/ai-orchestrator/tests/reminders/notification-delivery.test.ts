import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it, vi } from "vitest";

import { AppError } from "../../src/lib/errors.js";
import {
  NotificationDeliveryService,
  type NotificationSettlementPort,
} from "../../src/modules/reminders/NotificationDeliveryService.js";
import type {
  ClaimedNotificationIntent,
  NotificationFacts,
} from "../../src/modules/scheduling-service/types.js";
import type { SessionSnapshot } from "../../src/modules/session/SessionService.js";

const CORRELATION_ID = "notify:appointment-a:REMINDER:FIRST:v3";

function facts(overrides: Partial<NotificationFacts> = {}): NotificationFacts {
  return {
    kind: "REMINDER",
    appointmentStatus: "CONFIRMED",
    customerId: "customer-a",
    customerName: "Ana",
    customerPhone: "5511999999999",
    services: ["Corte"],
    title: null,
    timezone: "America/Sao_Paulo",
    date: "2026-09-16",
    time: "14:30",
    startAt: "2026-09-16T17:30:00.000Z",
    price: null,
    confirmationRequested: true,
    ...overrides,
  };
}

function intent(
  overrides: Partial<ClaimedNotificationIntent> = {},
): ClaimedNotificationIntent {
  return {
    id: "intent-a",
    tenantId: "tenant-a",
    appointmentId: "appointment-a",
    kind: "REMINDER",
    slot: "FIRST",
    appointmentVersion: 3,
    dueAt: "2026-09-15T17:30:00.000Z",
    attemptCount: 0,
    leaseToken: "lease-1",
    leaseExpiresAt: "2026-09-15T17:32:00.000Z",
    // Deterministico a partir da identidade da intencao: e o dono quem o
    // deriva, e ele nao muda entre duas reivindicacoes da mesma intencao.
    correlationId: CORRELATION_ID,
    facts: facts(),
    ...overrides,
  };
}

interface StoredMessage {
  id: string;
  tenantId: string;
  channelId: string;
  conversationId: string;
  correlationId: string | null;
  externalMessageId: string | null;
  direction: string;
  source: string | null;
  role: string;
  body: string;
  bodyParts?: string[];
  deliveryState: string | null;
  deliveryDetail: string | null;
  deliveryAttempts: number;
  deliveryPartsSent?: number;
}

interface HarnessOptions {
  channelStatus?: string;
  credentialProvisioned?: boolean;
  aiEnabled?: boolean;
  tone?: string;
  /** Como as mensagens saem (D-208). Nesta suite, uma so, salvo pedido. */
  messageDelivery?: "PARTS" | "SINGLE";
  ignored?: boolean;
  humanHandling?: boolean;
  send?: (input: {
    text: string;
    correlationId?: string;
  }) => Promise<{ messageId?: string; raw: unknown }>;
  settle?: NotificationSettlementPort["settleNotificationIntent"];
  seedMessages?: StoredMessage[];
  /** Modo sandbox (D-199); `"unreadable"` faz a leitura falhar. */
  sandbox?: { enabled: boolean; exceptionPhones: string[] } | "unreadable";
  /** Chaves de conversas que ja existem no canal. */
  existingConversations?: string[];
}

function harness(options: HarnessOptions = {}) {
  const messages = new Map<string, StoredMessage>(
    (options.seedMessages ?? []).map((message) => [message.id, message]),
  );
  const conversations = new Map<
    string,
    { id: string; customerName: string | null }
  >(
    (options.existingConversations ?? []).map((key) => [
      key,
      { id: `conversation-${key}`, customerName: null },
    ]),
  );
  // Ordem real das chamadas: e assim que "a saida existe antes do transporte"
  // deixa de ser uma afirmacao e vira observacao.
  const trace: string[] = [];
  let sequence = 0;

  const prisma = {
    channelConnection: {
      findUnique: async () => ({
        id: "channel-a",
        tenantId: "tenant-a",
        provider: "EVOLUTION_GO",
        externalInstanceId: "instance-a",
        status: options.channelStatus ?? "ACTIVE",
        credentialCipher: "sealed",
        credentialVersion: 1,
      }),
    },
    aiTenantConfig: {
      findUnique: async (args?: { select?: Record<string, boolean> }) => {
        if (args?.select?.sandboxEnabled) {
          if (options.sandbox === "unreadable") {
            throw new Error('column "sandboxEnabled" does not exist');
          }
          return {
            sandboxEnabled: options.sandbox?.enabled ?? false,
            sandboxExceptionPhones: options.sandbox?.exceptionPhones ?? [],
            sandboxUpdatedAt: null,
          };
        }
        return {
          enabled: options.aiEnabled ?? true,
          tone: options.tone ?? "BALANCED",
          settings: {},
          messageDelivery: options.messageDelivery ?? "SINGLE",
        };
      },
    },
    conversation: {
      findMany: async (args: {
        where: { externalContactId: { in: string[] } };
      }) =>
        args.where.externalContactId.in
          .filter((key) => conversations.has(key))
          .map((key) => ({ externalContactId: key })),
      upsert: vi.fn(
        async (args: {
          where: {
            tenantId_channelId_externalContactId: {
              tenantId: string;
              channelId: string;
              externalContactId: string;
            };
          };
          create: { customerName: string | null };
        }) => {
          trace.push("conversation.upsert");
          const key =
            args.where.tenantId_channelId_externalContactId.externalContactId;
          const existing = conversations.get(key);
          if (existing) return { ...existing, externalContactId: key };
          const created = {
            id: "conversation-a",
            customerName: args.create.customerName,
          };
          conversations.set(key, created);
          return { ...created, externalContactId: key };
        },
      ),
    },
    message: {
      // Resolvedor de LID do sandbox: nenhum telefone aqui e LID.
      findMany: async () => [],
      findUnique: async (args: {
        where: {
          tenantId_channelId_correlationId: { correlationId: string };
        };
      }) => {
        const correlationId =
          args.where.tenantId_channelId_correlationId.correlationId;
        for (const message of messages.values()) {
          if (message.correlationId === correlationId) return message;
        }
        return null;
      },
      create: async (args: { data: Record<string, unknown> }) => {
        trace.push("message.create");
        const data = args.data as unknown as StoredMessage;
        for (const message of messages.values()) {
          if (message.correlationId === data.correlationId) {
            throw new AppError("Unique constraint failed.", {
              code: "P2002",
            });
          }
        }
        sequence += 1;
        const created: StoredMessage = {
          ...data,
          id: `message-${sequence}`,
          deliveryAttempts: 0,
          deliveryDetail: null,
        };
        messages.set(created.id, created);
        return created;
      },
    },
  };

  const outbox = {
    markSent: vi.fn(async (input: { messageRecordId: string }) => {
      const message = messages.get(input.messageRecordId);
      if (message) {
        message.deliveryState = "SENT";
        message.deliveryDetail = null;
      }
    }),
    markUndelivered: vi.fn(
      async (input: {
        messageRecordId: string;
        state: string;
        detail: string;
      }) => {
        const message = messages.get(input.messageRecordId);
        if (message) {
          message.deliveryState = input.state;
          message.deliveryDetail = input.detail;
          message.deliveryAttempts += 1;
        }
      },
    ),
  };

  const snapshot: SessionSnapshot = {
    contactId: "contact-a",
    sessionId: "session-a",
    externalContactId: "5511999999999",
    ignored: options.ignored ?? false,
    aiPaused: false,
    category: "UNCLASSIFIED",
    categorySource: "AUTOMATIC",
    humanHandling: options.humanHandling ?? false,
    inboundVersion: 0,
    startedAt: "2026-09-15T00:00:00.000Z",
    expiresAt: "2026-09-16T00:00:00.000Z",
    contextResetAt: null,
  };
  const sessions = {
    resolveContext: vi.fn(async () => {
      trace.push("sessions.resolveContext");
      return snapshot;
    }),
  };

  // Transporte duble em toda a suite: nenhuma mensagem sai para um numero
  // real, e o gate operacional deste Goal continua declarado.
  const send =
    options.send ?? (async () => ({ messageId: "wa-1", raw: { ok: true } }));
  const sendText = vi.fn(
    async (input: {
      text: string;
      correlationId?: string;
      typingDelayMs?: number;
    }) => {
      trace.push("provider.sendText");
      return send(input);
    },
  );
  const recordPartsSent = vi.fn(
    async (input: { messageRecordId: string; partsSent: number }) => {
      const message = messages.get(input.messageRecordId);
      if (message) message.deliveryPartsSent = input.partsSent;
    },
  );

  const settleNotificationIntent = vi.fn(
    options.settle ?? (async () => ({ applied: true })),
  );

  const service = new NotificationDeliveryService({
    prisma: prisma as never,
    settlement: { settleNotificationIntent },
    sessions,
    channels: {
      resolveChannelCredential: () => {
        if (options.credentialProvisioned === false) {
          throw new AppError("Channel credential is not provisioned.", {
            statusCode: 409,
            code: "CHANNEL_CREDENTIAL_NOT_PROVISIONED",
          });
        }
        return "wa_credential";
      },
    },
    outbox,
    progress: {
      readPartsSent: async (id) => messages.get(id)?.deliveryPartsSent ?? 0,
      recordPartsSent,
    },
    // Sem espera real entre as partes (D-208).
    sleep: async () => undefined,
    // Como o adapter do canal (D-199): o gate do sandbox que a entrega
    // passa decide antes do transporte duble.
    providerFactory: ({ sandbox }) => ({
      sendText: async (input) =>
        (await sandbox.intercept(input)) ??
        ((await sendText(input)) as never),
    }),
  });

  return {
    service,
    messages,
    trace,
    outbox,
    sessions,
    sendText,
    recordPartsSent,
    settleNotificationIntent,
    prisma,
  };
}

describe("notification delivery", () => {
  it("dismisses the intent with a reason when the contact is ignored", async () => {
    const world = harness({ ignored: true });

    const outcome = await world.service.deliver(intent());

    expect(outcome.outcome).toBe("DISMISSED");
    expect(outcome.reason).toBe("CONTACT_IGNORED");
    expect(world.sendText).not.toHaveBeenCalled();
    expect(world.messages.size).toBe(0);
    expect(world.settleNotificationIntent).toHaveBeenCalledWith(
      expect.objectContaining({
        intentId: "intent-a",
        leaseToken: "lease-1",
        outcome: "DISMISSED",
        reason: "CONTACT_IGNORED",
      }),
    );
  });

  it("fails auditably with a reason when the tenant channel is not connected", async () => {
    const world = harness({ channelStatus: "DISCONNECTED" });

    const outcome = await world.service.deliver(intent());

    expect(outcome.outcome).toBe("FAILED");
    expect(outcome.reason).toBe("CHANNEL_NOT_CONNECTED");
    expect(outcome.detail).toBeTruthy();
    expect(world.sendText).not.toHaveBeenCalled();
  });

  it("treats a channel without a projected credential as not connected", async () => {
    const world = harness({ credentialProvisioned: false });

    const outcome = await world.service.deliver(intent());

    expect(outcome.outcome).toBe("FAILED");
    expect(outcome.reason).toBe("CHANNEL_NOT_CONNECTED");
  });

  it("dismisses the intent with a reason when the AI is not enabled", async () => {
    const world = harness({ aiEnabled: false });

    const outcome = await world.service.deliver(intent());

    expect(outcome.outcome).toBe("DISMISSED");
    expect(outcome.reason).toBe("AI_NOT_ENABLED");
    expect(world.sendText).not.toHaveBeenCalled();
    expect(world.messages.size).toBe(0);
  });

  it("dispensa por IA desligada mesmo sem canal, sem inventar falha operacional", async () => {
    // Goal025/WU-04: e o estado da conta cujo dono pediu a exclusao — a IA
    // desligada e o canal derrubado na mesma passada. A aptidao da IA e
    // avaliada primeiro, entao a intencao pendente termina DISMISSED com
    // AI_NOT_ENABLED, do vocabulario fechado vigente, e nao FAILED com
    // CHANNEL_NOT_CONNECTED — que viraria alerta REMINDER_FAILED na central
    // contra uma conta que esta desligada porque assim foi pedido.
    const world = harness({ aiEnabled: false, channelStatus: "DISCONNECTED" });

    const outcome = await world.service.deliver(intent());

    expect(outcome.outcome).toBe("DISMISSED");
    expect(outcome.reason).toBe("AI_NOT_ENABLED");
    expect(world.sendText).not.toHaveBeenCalled();
    expect(world.settleNotificationIntent).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: "DISMISSED",
        reason: "AI_NOT_ENABLED",
      }),
    );
  });

  it("writes the same factual body in the three styles", async () => {
    const bodies = new Map<string, string>();
    for (const tone of ["PROFESSIONAL", "BALANCED", "CASUAL"]) {
      const world = harness({ tone });
      await world.service.deliver(intent());
      const [message] = [...world.messages.values()];
      bodies.set(tone, message.body);
    }

    expect(bodies.size).toBe(3);
    for (const body of bodies.values()) {
      // Data e hora saem da intencao em portugues, iguais nos tres.
      expect(body).toContain("na quarta-feira, 16/09, às 14h30");
      expect(body).toContain("Corte");
    }
    expect(new Set(bodies.values()).size).toBe(3);
  });

  it("persists the outbound row before calling the transport", async () => {
    const world = harness();

    await world.service.deliver(intent());

    expect(world.trace.indexOf("message.create")).toBeGreaterThanOrEqual(0);
    expect(world.trace.indexOf("message.create")).toBeLessThan(
      world.trace.indexOf("provider.sendText"),
    );
    const [message] = [...world.messages.values()];
    expect(message.correlationId).toBe(CORRELATION_ID);
    expect(message.direction).toBe("OUTBOUND");
    expect(message.source).toBe("AI");
    expect(message.deliveryState).toBe("SENT");
  });

  it("does not produce a second message when the intent is claimed again after a failure before settlement", async () => {
    // Primeira volta: entrega acontece e a liquidacao cai — exatamente a
    // janela em que o processo morre depois de enviar.
    const first = harness({
      settle: async () => {
        throw new AppError("upstream is down", { statusCode: 503 });
      },
    });
    await first.service.deliver(intent());
    expect(first.sendText).toHaveBeenCalledTimes(1);
    expect(first.messages.size).toBe(1);

    // Segunda volta: o lease venceu, o dono devolveu a intencao e ela foi
    // reivindicada de novo — com o MESMO `correlationId` deterministico.
    const stored = [...first.messages.values()];
    const second = harness({ seedMessages: stored });
    const outcome = await second.service.deliver(intent());

    expect(second.sendText).not.toHaveBeenCalled();
    expect(second.messages.size).toBe(1);
    expect(outcome.deduplicated).toBe(true);
    expect(outcome.outcome).toBe("SENT");
    expect(outcome.correlationId).toBe(CORRELATION_ID);
  });

  it("does not resend when a previous attempt exists whose delivery cannot be asserted", async () => {
    const world = harness({
      seedMessages: [
        {
          id: "message-1",
          tenantId: "tenant-a",
          channelId: "channel-a",
          conversationId: "conversation-a",
          correlationId: CORRELATION_ID,
          externalMessageId: CORRELATION_ID,
          direction: "OUTBOUND",
          source: "AI",
          role: "assistant",
          body: "lembrete",
          deliveryState: "UNKNOWN",
          deliveryDetail: "transport_timeout",
          deliveryAttempts: 1,
        },
      ],
    });

    const outcome = await world.service.deliver(intent());

    expect(world.sendText).not.toHaveBeenCalled();
    expect(world.messages.size).toBe(1);
    expect(outcome.outcome).toBe("FAILED");
    expect(outcome.reason).toBe("TRANSPORT_UNKNOWN");
    // A tentativa continua la: nada foi apagado.
    expect(world.messages.get("message-1")?.deliveryState).toBe("UNKNOWN");
  });

  it("does not take human control of the session", async () => {
    const world = harness();

    await world.service.deliver(intent());

    const snapshot = await world.sessions.resolveContext();
    expect(snapshot.humanHandling).toBe(false);
    // A porta que a entrega recebe nao tem como assumir o atendimento.
    expect(Object.keys(world.sessions).includes("assumeHumanControl")).toBe(
      false,
    );
  });

  it("resolves contact and conversation through the inbound path", async () => {
    const world = harness();

    await world.service.deliver(intent());

    expect(world.prisma.conversation.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId_channelId_externalContactId: {
            tenantId: "tenant-a",
            channelId: "channel-a",
            externalContactId: "5511999999999",
          },
        },
      }),
    );
    expect(world.sessions.resolveContext).toHaveBeenCalledWith(
      expect.objectContaining({
        conversationId: "conversation-a",
        externalContactId: "5511999999999",
      }),
    );
    // A conversa e resolvida antes da sessao, como no processamento de entrada.
    expect(world.trace.indexOf("conversation.upsert")).toBeLessThan(
      world.trace.indexOf("sessions.resolveContext"),
    );
  });

  // 2026-10-18: o telefone da agenda com o 9o digito abria uma segunda
  // conversa com a cliente que o WhatsApp chama sem ele.
  it("reuses the conversation the customer already has without the ninth digit", async () => {
    const world = harness({ existingConversations: ["555599837958"] });

    await world.service.deliver(
      intent({ facts: facts({ customerPhone: "+55 (55) 99983-7958" }) }),
    );

    expect(world.prisma.conversation.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId_channelId_externalContactId: {
            tenantId: "tenant-a",
            channelId: "channel-a",
            externalContactId: "555599837958",
          },
        },
      }),
    );
    expect(world.sessions.resolveContext).toHaveBeenCalledWith(
      expect.objectContaining({
        conversationId: "conversation-555599837958",
        externalContactId: "555599837958",
      }),
    );
  });

  it("without a conversation yet, opens it with the key WhatsApp uses", async () => {
    // DDD 55: o WhatsApp nao usa o 9o digito.
    const south = harness();
    await south.service.deliver(
      intent({ facts: facts({ customerPhone: "5555999837958" }) }),
    );
    expect(south.sessions.resolveContext).toHaveBeenCalledWith(
      expect.objectContaining({ externalContactId: "555599837958" }),
    );
    // DDD 11: usa.
    const southeast = harness();
    await southeast.service.deliver(
      intent({ facts: facts({ customerPhone: "551199999999" }) }),
    );
    expect(southeast.sessions.resolveContext).toHaveBeenCalledWith(
      expect.objectContaining({ externalContactId: "5511999999999" }),
    );
  });

  it("classifies a refused transport as a failure and keeps the attempt", async () => {
    const world = harness({
      send: async () => {
        throw new AppError("Evolution refused the message.", {
          statusCode: 422,
          code: "EVOLUTION_SEND_FAILED",
        });
      },
    });

    const outcome = await world.service.deliver(intent());

    expect(outcome.outcome).toBe("FAILED");
    expect(outcome.reason).toBe("TRANSPORT_FAILED");
    expect(outcome.detail).toBe("transport_rejected_http_422");
    expect(world.outbox.markUndelivered).toHaveBeenCalledWith(
      expect.objectContaining({ state: "FAILED" }),
    );
    // A tentativa nao e apagada.
    const [message] = [...world.messages.values()];
    expect(message.deliveryState).toBe("FAILED");
    expect(message.deliveryDetail).toBe("transport_rejected_http_422");
  });

  it("classifies an unprovable transport outcome as unknown, never as delivered", async () => {
    const world = harness({
      send: async () => {
        throw new AppError("Evolution timed out.", {
          statusCode: 504,
          code: "EVOLUTION_SEND_TIMEOUT",
        });
      },
    });

    const outcome = await world.service.deliver(intent());

    expect(outcome.outcome).toBe("FAILED");
    expect(outcome.reason).toBe("TRANSPORT_UNKNOWN");
    const [message] = [...world.messages.values()];
    expect(message.deliveryState).toBe("UNKNOWN");
  });

  it("dismisses a customer phone that is not a dialable number", async () => {
    const world = harness();

    const outcome = await world.service.deliver(
      intent({ facts: facts({ customerPhone: "n/d" }) }),
    );

    expect(outcome.outcome).toBe("DISMISSED");
    expect(outcome.reason).toBe("CUSTOMER_WITHOUT_PHONE");
    expect(world.sendText).not.toHaveBeenCalled();
  });

  /**
   * O gate operacional declarado deste Goal: nenhuma mensagem sai para um
   * numero real. O transporte e sempre duble, e nenhuma suite afirma que o
   * WhatsApp recebeu coisa alguma.
   */
  it("never asserts that the real WhatsApp received a message", () => {
    for (const file of [
      "notification-delivery.test.ts",
      "notification-delivery-worker.test.ts",
      "notification-message.test.ts",
    ]) {
      const source = readFileSync(
        fileURLToPath(new URL(file, import.meta.url)),
        "utf8",
      );
      // Montados por concatenacao de proposito: escritos inteiros, eles
      // apareceriam neste proprio arquivo e a busca se acharia sozinha.
      for (const forbidden of [
        `Evolution${"Provider"}`,
        `EVOLUTION_${"BASE_URL"}`,
        `fetch${"("}`,
        `und${"ici"}`,
      ]) {
        expect(source).not.toContain(forbidden);
      }
    }
  });

  it("does not take the owner message path, which assumes human control", () => {
    // Sem comentarios: o servico **documenta** por que nao usa a rota da
    // profissional, e a documentacao nao pode reprovar a propria prova.
    const source = readFileSync(
      fileURLToPath(
        new URL(
          "../../src/modules/reminders/NotificationDeliveryService.ts",
          import.meta.url,
        ),
      ),
      "utf8",
    )
      .replace(/\/\*[\s\S]*?\*\//gu, "")
      .replace(/^\s*\/\/.*$/gmu, "");

    expect(source).not.toContain("assumeHumanControl");
    expect(source).not.toContain("/internal/conversations/");
    expect(source).not.toContain("HandoffService");
  });
});

describe("modo sandbox (D-199) no lembrete e no aviso de alteracao", () => {
  it.each(["REMINDER", "CHANGE_NOTICE"] as const)(
    "%s para cliente fora das excecoes: nao chama o transporte e diz que foi retida (D-239)",
    async (kind) => {
      const world = harness({
        sandbox: { enabled: true, exceptionPhones: ["5511912345678"] },
      });

      const outcome = await world.service.deliver(
        intent({ kind, facts: facts({ kind }) }),
      );

      expect(world.sendText).not.toHaveBeenCalled();
      expect(outcome).toMatchObject({
        outcome: "DISMISSED",
        reason: "AI_SANDBOX",
      });
      expect(world.outbox.markSent).toHaveBeenCalledWith({
        messageRecordId: outcome.messageRecordId,
        providerMessageId: `sandbox-${CORRELATION_ID}`,
        rawPayload: {
          avenlySandbox: expect.objectContaining({
            suppressed: true,
            reason: "not_exception",
          }),
        },
      });
      expect(world.settleNotificationIntent).toHaveBeenCalledWith(
        expect.objectContaining({
          outcome: "DISMISSED",
          reason: "AI_SANDBOX",
        }),
      );
    },
  );

  it("cliente que e excecao recebe de verdade", async () => {
    const world = harness({
      sandbox: { enabled: true, exceptionPhones: ["(11) 99999-9999"] },
    });

    const outcome = await world.service.deliver(intent());

    expect(world.sendText).toHaveBeenCalledTimes(1);
    expect(outcome.outcome).toBe("SENT");
    expect(world.outbox.markSent).toHaveBeenCalledWith(
      expect.objectContaining({ providerMessageId: "wa-1" }),
    );
  });

  it("estado ilegivel: nao envia, nao finge envio, falha com motivo", async () => {
    const world = harness({ sandbox: "unreadable" });

    const outcome = await world.service.deliver(intent());

    expect(world.sendText).not.toHaveBeenCalled();
    expect(outcome).toMatchObject({
      outcome: "FAILED",
      reason: "TRANSPORT_FAILED",
      detail: "sandbox_state_unavailable",
    });
    expect(world.outbox.markSent).not.toHaveBeenCalled();
  });
});

describe("lembrete em varias mensagens curtas (D-208)", () => {
  it("envia cada parte em ordem, com digitando, ids -p<n> e a ultima com o correlationId", async () => {
    const world = harness({ messageDelivery: "PARTS" });

    const outcome = await world.service.deliver(
      intent({ facts: facts({ price: 80 }) }),
    );

    const sent = world.sendText.mock.calls.map(([input]) => input);
    expect(sent.map((input) => input.text)).toEqual([
      "Oi, Ana!",
      "Tudo bem?",
      "Passando para lembrar do seu atendimento de Corte na quarta-feira, 16/09, às 14h30.",
      "Valor: R$ 80,00.",
      "Você confirma sua presença? É só responder sim ou não.",
    ]);
    expect(sent.map((input) => input.correlationId)).toEqual([
      `${CORRELATION_ID}-p1`,
      `${CORRELATION_ID}-p2`,
      `${CORRELATION_ID}-p3`,
      `${CORRELATION_ID}-p4`,
      CORRELATION_ID,
    ]);
    // Mensagem composta tem "digitando…" ja na primeira parte.
    for (const input of sent) expect(input.typingDelayMs).toBeGreaterThan(0);

    const [message] = [...world.messages.values()];
    expect(message.bodyParts).toEqual(sent.map((input) => input.text));
    expect(message.body).toBe(sent.map((input) => input.text).join("\n\n"));
    expect(message.deliveryPartsSent).toBe(5);
    // Liquidacao (e o aviso ao dono que nasce dela) uma vez so, no fim.
    expect(world.outbox.markSent).toHaveBeenCalledTimes(1);
    expect(world.settleNotificationIntent).toHaveBeenCalledTimes(1);
    expect(outcome.outcome).toBe("SENT");
  });

  it("aviso de alteracao em partes: o fato e a mesma frase de uma mensagem so", async () => {
    const changeFacts = facts({
      kind: "CHANGE_NOTICE",
      confirmationRequested: false,
    });
    const parts = harness({ messageDelivery: "PARTS" });
    await parts.service.deliver(
      intent({ kind: "CHANGE_NOTICE", facts: changeFacts }),
    );
    const single = harness({ messageDelivery: "SINGLE" });
    await single.service.deliver(
      intent({ kind: "CHANGE_NOTICE", facts: changeFacts }),
    );

    const partTexts = parts.sendText.mock.calls.map(([input]) => input.text);
    expect(partTexts).toEqual([
      "Oi, Ana!",
      "Tudo bem?",
      "Seu atendimento de Corte foi alterado e agora está marcado na quarta-feira, 16/09, às 14h30.",
      "Qualquer coisa, é só me chamar!",
    ]);
    expect(single.sendText).toHaveBeenCalledTimes(1);
    const [singleInput] = single.sendText.mock.calls[0];
    expect(singleInput.text).toContain(partTexts[2]);
    expect(singleInput.typingDelayMs).toBeUndefined();
    const [singleRow] = [...single.messages.values()];
    expect(singleRow.bodyParts).toEqual([]);
  });

  it("sandbox decide parte a parte: cliente fora das excecoes nao recebe nenhuma", async () => {
    const world = harness({
      messageDelivery: "PARTS",
      sandbox: { enabled: true, exceptionPhones: [] },
    });

    const outcome = await world.service.deliver(intent());

    expect(world.sendText).not.toHaveBeenCalled();
    expect(outcome.outcome).toBe("DISMISSED");
    expect(world.recordPartsSent).toHaveBeenCalledTimes(4);
    expect(world.outbox.markSent).toHaveBeenCalledWith(
      expect.objectContaining({
        providerMessageId: `sandbox-${CORRELATION_ID}`,
      }),
    );
  });

  it("falha no meio: as partes enviadas ficam contadas e a nova reivindicacao nao reenvia nenhuma", async () => {
    const first = harness({
      messageDelivery: "PARTS",
      send: async (input) => {
        if (input.correlationId === `${CORRELATION_ID}-p3`) {
          throw new AppError("Evolution Go send failed with HTTP 500", {
            statusCode: 500,
            code: "EVOLUTION_SEND_FAILED",
          });
        }
        return { messageId: input.correlationId, raw: null };
      },
    });
    const failed = await first.service.deliver(intent());
    expect(failed.outcome).toBe("FAILED");
    expect(first.sendText).toHaveBeenCalledTimes(3);
    const [row] = [...first.messages.values()];
    expect(row.deliveryPartsSent).toBe(2);
    expect(first.outbox.markSent).not.toHaveBeenCalled();

    const second = harness({
      messageDelivery: "PARTS",
      seedMessages: [...first.messages.values()],
    });
    const again = await second.service.deliver(intent());
    expect(second.sendText).not.toHaveBeenCalled();
    expect(again.deduplicated).toBe(true);
  });
});
