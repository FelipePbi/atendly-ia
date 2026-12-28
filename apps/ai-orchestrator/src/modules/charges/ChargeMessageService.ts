import type { PrismaClient } from "../../generated/prisma/client.js";
import {
  type DiagnosticLogger,
  maskPhone,
  noopDiagnosticLogger,
} from "../../lib/diagnostic-log.js";
import { AppError, toErrorMessage } from "../../lib/errors.js";
import { EvolutionProvider } from "../channel/adapters/evolution/EvolutionProvider.js";
import { ChannelConnectionService } from "../channel/ChannelConnectionService.js";
import {
  resolveChannelConversation,
  resolveContactKeyForPhone,
} from "../channel/conversation-resolution.js";
import {
  returnDestinationDigits,
  type ReturnProviderFactory,
} from "../customer-return/ReturnDeliveryService.js";
import { replyAllowedForPhone } from "../graph/message-graph.js";
import {
  dispatchMessage,
  storedBodyParts,
} from "../outbox/message-dispatch.js";
import { classifySendFailure } from "../outbox/outbox-policy.js";
import { OutboxStore } from "../outbox/OutboxStore.js";
import { CHARGE_CORRELATION_PREFIX } from "../prompts/charge.js";
import { tenantSandboxGate, wasHeldBySandbox } from "../sandbox/SandboxGate.js";

/**
 * Mensagem de cobranca (D-244). A profissional escolhe a cliente, ve o texto e
 * manda; a IA so entrega e conduz o que a cliente responder.
 *
 * O texto chega pronto, sem modelo no meio: valor de divida nunca e composto
 * pela IA. A saida e gravada antes do transporte com `correlationId` por
 * cobranca e tentativa, entao dois toques no botao nao viram duas mensagens.
 */

const MIN_CONTACT_DIGITS = 10;
/** Por quanto tempo um envio sem resposta do WhatsApp ainda pode ter saido. */
const UNCERTAIN_MS = 10 * 60_000;

export type ChargeMessageOutcome =
  /** Chegou ao WhatsApp. */
  | "SENT"
  /** Retida pelo modo sandbox do negocio (D-199). */
  | "HELD"
  /** O numero esta fora da lista que pode receber (`AI_REPLY_ONLY_PHONES`). */
  | "NOT_ALLOWED"
  | "FAILED";

export interface SendChargeMessageInput {
  tenantId: string;
  chargeId: string;
  /** Quantas mensagens desta cobranca ja sairam. */
  sequence: number;
  customerName: string | null;
  phone: string;
  text: string;
}

type ChargePrisma = Pick<
  PrismaClient,
  "aiTenantConfig" | "channelConnection" | "contact" | "conversation" | "message"
>;

export class ChargeMessageService {
  constructor(
    private readonly prisma: ChargePrisma,
    private readonly deps: {
      channels?: Pick<ChannelConnectionService, "resolveChannelCredential">;
      logger?: DiagnosticLogger;
      outbox?: Pick<OutboxStore, "markSent" | "markUndelivered">;
      providerFactory?: ReturnProviderFactory;
      replyAllowList?: string;
      sleep?: (ms: number) => Promise<void>;
    } = {},
  ) {}

  async remind(body: SendChargeMessageInput): Promise<{
    conversationId: string | null;
    outcome: ChargeMessageOutcome;
  }> {
    const logger = this.deps.logger ?? noopDiagnosticLogger;
    const phone = returnDestinationDigits(body.phone);
    if (phone.length < MIN_CONTACT_DIGITS) {
      throw new AppError("The customer has no valid phone.", {
        statusCode: 409,
        code: "CHARGE_INVALID_PHONE",
      });
    }
    if (!replyAllowedForPhone(phone, this.deps.replyAllowList)) {
      return { conversationId: null, outcome: "NOT_ALLOWED" };
    }

    const connection = await this.prisma.channelConnection.findUnique({
      where: {
        tenantId_provider: {
          tenantId: body.tenantId,
          provider: "EVOLUTION_GO",
        },
      },
    });
    const disconnected = () =>
      new AppError("The WhatsApp channel is not connected.", {
        statusCode: 409,
        code: "CHANNEL_NOT_CONNECTED",
      });
    if (!connection || connection.status !== "ACTIVE") throw disconnected();
    const channels =
      this.deps.channels ??
      new ChannelConnectionService(this.prisma as unknown as PrismaClient);
    const providerFactory: ReturnProviderFactory =
      this.deps.providerFactory ??
      ((args) =>
        new EvolutionProvider(
          args.logger,
          args.credential,
          args.externalInstanceId,
          args.sandbox,
        ));
    const provider = providerFactory({
      credential: channels.resolveChannelCredential(connection),
      externalInstanceId: connection.externalInstanceId,
      logger,
      sandbox: tenantSandboxGate({
        prisma: this.prisma,
        tenantId: body.tenantId,
        logger,
      }),
    });
    // Sem sessao, nada e gravado: a cobranca segue como se nada tivesse saido.
    if (provider.isLoggedIn && (await provider.isLoggedIn()) !== true) {
      throw disconnected();
    }

    const externalContactId = await resolveContactKeyForPhone(this.prisma, {
      tenantId: body.tenantId,
      channelId: connection.id,
      phone,
    });
    const conversation = await resolveChannelConversation(this.prisma, {
      tenantId: body.tenantId,
      channelId: connection.id,
      externalContactId,
      customerName: body.customerName,
    });
    const base = `${CHARGE_CORRELATION_PREFIX}${body.chargeId}:${body.sequence}`;
    const attempts = () =>
      this.prisma.message.findMany({
        where: {
          tenantId: body.tenantId,
          channelId: connection.id,
          correlationId: { startsWith: base },
        },
        orderBy: { createdAt: "asc" },
        select: { createdAt: true, deliveryState: true, rawPayload: true },
      });
    const settled = (row: {
      deliveryState: string | null;
      rawPayload: unknown;
    }): { conversationId: string; outcome: ChargeMessageOutcome } => ({
      conversationId: conversation.id,
      outcome: wasHeldBySandbox(row.rawPayload)
        ? "HELD"
        : row.deliveryState === "SENT"
          ? "SENT"
          : "FAILED",
    });
    // Retida ou falhada de vez pode ir de novo. A que saiu, ou que ainda pode
    // ter saido, nao: melhor nao repetir do que cobrar duas vezes.
    const prior = await attempts();
    const last = prior.at(-1);
    if (last) {
      const outcome = settled(last);
      const retryable =
        outcome.outcome === "HELD" ||
        last.deliveryState === "FAILED" ||
        (outcome.outcome === "FAILED" &&
          Date.now() - last.createdAt.getTime() > UNCERTAIN_MS);
      if (!retryable) return outcome;
    }
    const correlationId = prior.length ? `${base}.${prior.length}` : base;
    // Recado curto e so um: cobranca em varias mensagens soa insistente.
    const layout = "SINGLE" as const;
    let messageRecordId: string;
    try {
      messageRecordId = (
        await this.prisma.message.create({
          data: {
            tenantId: body.tenantId,
            channelId: connection.id,
            conversationId: conversation.id,
            externalMessageId: correlationId,
            correlationId,
            direction: "OUTBOUND",
            source: "AI",
            role: "assistant",
            body: body.text,
            bodyParts: storedBodyParts(body.text, layout),
            deliveryState: "PENDING",
            deliveryUpdatedAt: new Date(),
          },
          select: { id: true },
        })
      ).id;
    } catch (error) {
      const raced = (await attempts()).at(prior.length);
      if (raced) return settled(raced);
      throw error;
    }

    const store = new OutboxStore(this.prisma as unknown as PrismaClient);
    const outbox = this.deps.outbox ?? store;
    try {
      const sent = await dispatchMessage(
        provider,
        {
          to: externalContactId,
          text: body.text,
          layout,
          correlationId,
          messageRecordId,
        },
        {
          progress: this.deps.outbox ? undefined : store,
          sleep: this.deps.sleep,
          typeFirstPart: true,
        },
      );
      if (sent.status === "stopped") {
        throw new Error(`charge message stopped: ${sent.reason}`);
      }
      await outbox.markSent({
        messageRecordId,
        providerMessageId: sent.providerMessageId ?? correlationId,
        rawPayload: sent.raw,
      });
      return {
        conversationId: conversation.id,
        outcome: wasHeldBySandbox(sent.raw) ? "HELD" : "SENT",
      };
    } catch (error) {
      const failure = classifySendFailure(error);
      await outbox.markUndelivered({
        messageRecordId,
        state: failure.state,
        detail: failure.detail,
      });
      logger.warn(
        {
          tenantId: body.tenantId,
          chargeId: body.chargeId,
          to: maskPhone(externalContactId),
          deliveryState: failure.state,
          err: toErrorMessage(error),
        },
        "Charge message could not be confirmed as delivered",
      );
      return { conversationId: conversation.id, outcome: "FAILED" };
    }
  }
}
