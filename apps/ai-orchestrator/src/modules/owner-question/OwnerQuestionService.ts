import type { PrismaClient } from "../../generated/prisma/client.js";
import {
  type DiagnosticLogger,
  noopDiagnosticLogger,
} from "../../lib/diagnostic-log.js";
import { AppError, toErrorMessage } from "../../lib/errors.js";
import { EvolutionProvider } from "../channel/adapters/evolution/EvolutionProvider.js";
import { ChannelConnectionService } from "../channel/ChannelConnectionService.js";
import type { ReturnProviderFactory } from "../customer-return/ReturnDeliveryService.js";
import {
  composedMessageLayout,
  dispatchMessage,
  storedBodyParts,
} from "../outbox/message-dispatch.js";
import { classifySendFailure } from "../outbox/outbox-policy.js";
import { OutboxStore } from "../outbox/OutboxStore.js";
import type { OwnerQuestionPromptItem } from "../prompts/owner-question.js";
import { tenantSandboxGate } from "../sandbox/SandboxGate.js";
import { loadTenantExecutionContext } from "../tenant-config/tenant-execution-context.js";

/**
 * Pergunta da IA a profissional e a resposta dela (D-237).
 *
 * A resposta sai para a cliente **sem nova chamada ao modelo**: a pergunta ja
 * trouxe os dois textos prontos, a profissional ve o que vai sair e pode
 * reescrever antes de enviar. O que a cliente responder depois cai na conversa normal, e a IA
 * le o desfecho no contexto (`buildOwnerQuestionPrompt`).
 */

const DAY_MS = 86_400_000;
/** Pergunta sem resposta deixa de incomodar depois disso. */
const OPEN_DAYS = 3;
/** Por quanto tempo a resposta segue no contexto da conversa. */
const CONTEXT_DAYS = 14;

export interface OpenOwnerQuestion {
  id: string;
  conversationId: string;
  /** Nome do contato, ou `null`. Nunca o telefone (Goal022, criterio 5). */
  contactName: string | null;
  topic: string;
  question: string;
  requestedDate: string | null;
  requestedTime: string | null;
  replyYes: string;
  replyNo: string;
  createdAt: Date;
}

export interface AnswerOwnerQuestionInput {
  tenantId: string;
  id: string;
  answer: "NO" | "YES";
  /** O que a cliente recebe: o texto que a profissional viu, e pode ter reescrito. */
  text: string;
  grant?: { date: string; id: string; time: string };
  answeredBy: string;
}

type QuestionPrisma = Pick<
  PrismaClient,
  | "aiTenantConfig"
  | "channelConnection"
  | "conversation"
  | "message"
  | "ownerQuestion"
>;

export class OwnerQuestionService {
  constructor(
    private readonly prisma: QuestionPrisma,
    private readonly deps: {
      channels?: Pick<ChannelConnectionService, "resolveChannelCredential">;
      logger?: DiagnosticLogger;
      now?: () => Date;
      outbox?: Pick<OutboxStore, "markSent" | "markUndelivered">;
      providerFactory?: ReturnProviderFactory;
      sleep?: (ms: number) => Promise<void>;
    } = {},
  ) {}

  /**
   * As perguntas que ainda esperam a profissional, da mais antiga para a mais
   * nova. Sai da lista, sem gravar nada, a que perdeu o sentido: passou do
   * prazo, o dia pedido ja foi, ou ela mesma respondeu a cliente na conversa.
   */
  async listOpen(
    tenantId: string,
    today: string,
    limit: number,
  ): Promise<OpenOwnerQuestion[]> {
    const rows = await this.prisma.ownerQuestion.findMany({
      where: {
        tenantId,
        status: "PENDING",
        createdAt: { gte: new Date(this.now().getTime() - OPEN_DAYS * DAY_MS) },
        OR: [{ requestedDate: null }, { requestedDate: { gte: today } }],
      },
      orderBy: { createdAt: "asc" },
      take: limit,
    });
    const open: OpenOwnerQuestion[] = [];
    for (const row of rows) {
      const conversation = await this.prisma.conversation.findFirst({
        where: { tenantId, id: row.conversationId },
        select: {
          customerName: true,
          messages: {
            where: { source: "OWNER", createdAt: { gt: row.createdAt } },
            select: { id: true },
            take: 1,
          },
        },
      });
      if (!conversation || conversation.messages.length > 0) continue;
      open.push({
        id: row.id,
        conversationId: row.conversationId,
        contactName: conversation.customerName?.trim() || null,
        topic: row.topic,
        question: row.question,
        requestedDate: row.requestedDate,
        requestedTime: row.requestedTime,
        replyYes: row.replyYes,
        replyNo: row.replyNo,
        createdAt: row.createdAt,
      });
    }
    return open;
  }

  /** Grava a resposta uma vez e manda o texto para a cliente. */
  async answer(body: AnswerOwnerQuestionInput): Promise<{
    conversationId: string;
    delivered: boolean;
    text: string;
  }> {
    const question = await this.prisma.ownerQuestion.findFirst({
      where: { tenantId: body.tenantId, id: body.id },
    });
    if (!question) {
      throw new AppError("Owner question was not found.", {
        statusCode: 404,
        code: "OWNER_QUESTION_NOT_FOUND",
      });
    }
    const alreadyAnswered = () =>
      new AppError("Owner question was already answered.", {
        statusCode: 409,
        code: "OWNER_QUESTION_ALREADY_ANSWERED",
      });
    if (question.status !== "PENDING") throw alreadyAnswered();

    const [conversation, connection, { aiSettings }] = await Promise.all([
      this.prisma.conversation.findFirst({
        where: { tenantId: body.tenantId, id: question.conversationId },
        select: { externalContactId: true, id: true },
      }),
      this.prisma.channelConnection.findFirst({
        where: { tenantId: body.tenantId, id: question.channelId },
      }),
      loadTenantExecutionContext(
        this.prisma as unknown as PrismaClient,
        body.tenantId,
      ),
    ]);
    const disconnected = () =>
      new AppError("The WhatsApp channel is not connected.", {
        statusCode: 409,
        code: "CHANNEL_NOT_CONNECTED",
      });
    if (!conversation || !connection || connection.status !== "ACTIVE") {
      throw disconnected();
    }
    const logger = this.deps.logger ?? noopDiagnosticLogger;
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
    // Sem sessao, nada e gravado: a pergunta continua esperando.
    if (provider.isLoggedIn && (await provider.isLoggedIn()) === false) {
      throw disconnected();
    }

    // Dois toques, ou duas telas abertas: so o primeiro responde.
    const claimed = await this.prisma.ownerQuestion.updateMany({
      where: { tenantId: body.tenantId, id: question.id, status: "PENDING" },
      data: {
        status: "ANSWERED",
        answer: body.answer,
        answerText: body.text,
        answeredAt: this.now(),
        answeredBy: body.answeredBy,
        bookingGrantId: body.grant?.id ?? null,
        grantedDate: body.grant?.date ?? null,
        grantedTime: body.grant?.time ?? null,
      },
    });
    if (claimed.count === 0) throw alreadyAnswered();

    const correlationId = `ownerq:${question.id}`;
    const layout = composedMessageLayout(aiSettings.messageDelivery ?? "PARTS");
    const message = await this.prisma.message.create({
      data: {
        tenantId: body.tenantId,
        channelId: question.channelId,
        conversationId: conversation.id,
        externalMessageId: correlationId,
        correlationId,
        direction: "OUTBOUND",
        source: "AI",
        role: "assistant",
        body: body.text,
        bodyParts: storedBodyParts(body.text, layout),
        deliveryState: "PENDING",
        deliveryUpdatedAt: this.now(),
      },
      select: { id: true },
    });
    const store = new OutboxStore(this.prisma as unknown as PrismaClient);
    const outbox = this.deps.outbox ?? store;
    try {
      const sent = await dispatchMessage(
        provider,
        {
          to: conversation.externalContactId,
          text: body.text,
          layout,
          correlationId,
          messageRecordId: message.id,
        },
        {
          progress: this.deps.outbox ? undefined : store,
          sleep: this.deps.sleep,
          typeFirstPart: true,
        },
      );
      if (sent.status === "stopped") {
        throw new Error(`owner answer stopped: ${sent.reason}`);
      }
      await outbox.markSent({
        messageRecordId: message.id,
        providerMessageId: sent.providerMessageId ?? correlationId,
        rawPayload: sent.raw,
      });
      return { conversationId: conversation.id, delivered: true, text: body.text };
    } catch (error) {
      const failure = classifySendFailure(error);
      await outbox.markUndelivered({
        messageRecordId: message.id,
        state: failure.state,
        detail: failure.detail,
      });
      logger.warn(
        {
          tenantId: body.tenantId,
          questionId: question.id,
          deliveryState: failure.state,
          err: toErrorMessage(error),
        },
        "Owner answer could not be confirmed as delivered",
      );
      // A mensagem fica na conversa com o estado real da entrega.
      return { conversationId: conversation.id, delivered: false, text: body.text };
    }
  }

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }
}

/** O que a conversa precisa saber das perguntas dela, e a liberacao vigente. */
export async function loadOwnerQuestions(
  prisma: Pick<PrismaClient, "ownerQuestion">,
  tenantId: string,
  conversationId: string,
  now = new Date(),
): Promise<{
  bookingGrantId: string | null;
  questions: OwnerQuestionPromptItem[];
}> {
  const rows = await prisma.ownerQuestion.findMany({
    where: {
      tenantId,
      conversationId,
      createdAt: { gte: new Date(now.getTime() - CONTEXT_DAYS * DAY_MS) },
    },
    orderBy: { createdAt: "desc" },
    take: 5,
  });
  return {
    // A Agenda e quem confere se a liberacao ainda vale.
    bookingGrantId: rows.find((row) => row.bookingGrantId)?.bookingGrantId ?? null,
    questions: rows.reverse().map((row) => ({
      question: row.question,
      answer:
        row.answer === "YES" || row.answer === "NO" ? row.answer : null,
      answerText: row.answerText,
      grantedDate: row.grantedDate,
      grantedTime: row.grantedTime,
    })),
  };
}
