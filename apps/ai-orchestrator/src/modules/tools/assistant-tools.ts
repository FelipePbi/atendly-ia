import type { StructuredToolInterface } from "@langchain/core/tools";
import { tool } from "@langchain/core/tools";
import { z } from "zod";

import { env } from "../../config/env.js";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import {
  dayLabel,
  localDateOf,
  localHourOf,
  mentionsDate,
  weekdayIndexOf,
} from "../../lib/business-calendar.js";
import {
  addDays,
  instantFromZonedDateTime,
  minutesFromTime,
  todayInTimeZone,
} from "../../lib/dates.js";
import {
  type DiagnosticLogger,
  noopDiagnosticLogger,
} from "../../lib/diagnostic-log.js";
import { AppError, InfrastructureError } from "../../lib/errors.js";
import { AI_ACTOR } from "../activity/activity-log.js";
import {
  clipActivityText,
  recordConversationActivity,
} from "../activity/orchestrator-activity.js";
import {
  askedService,
  asksForDiscount,
  asksForException,
  asksToCancel,
  asksToReschedule,
  confirmsWithChange,
  dateAfterSkipping,
  dateSaid,
  dayOfMonthSaid,
  factTopic,
  hoursText,
  isClearConfirmation,
  isNotAConfirmation,
  isOffered,
  isStillDeciding,
  isThanksOnly,
  looksLikeCustomerRequest,
  mayWantToCancel,
  mentionsPerson,
  mentionsTwoPeople,
  namedService,
  namesAnyDay,
  onlyAsks,
  periodSaid,
  priceText,
  reais,
  saysOnlyTime,
  saysTwoDays,
  serviceMismatch,
  spelledOut,
  swapsChoice,
  timeSaid,
  wantsSoonest,
  weekdayBesideDate,
  weekdaySaid,
  weeklyHoursText,
  writesYear,
  writtenDate,
} from "../assistant/reply-review.js";
import { resolveFocusServiceIds } from "../graph/graph-runtime.js";
import {
  isOperationalKnowledgeQuery,
  type KnowledgeVectorStore,
} from "../knowledge/knowledge-vector-store.js";
import {
  customerAreaUrl,
  referralInviteUrl,
} from "../loyalty/customer-area-link.js";
import {
  inviteCodeIn,
  referrerNameIn,
  saidName,
  saysReferred,
  shareCodesIn,
  speaksOfCode,
  speaksOfReferral,
} from "../loyalty/referral-claim.js";
import {
  OFFER_MAX_DAYS,
  OFFER_SLOTS_PER_DAY,
  SchedulingClient,
  type SchedulingGateway,
  spreadSlotsAcrossDays,
  type WeeklyHoursRange,
} from "../scheduling-service/client.js";
import {
  APPOINTMENT_HOLD_EXPIRED,
  type ConversationLoyalty,
  type ConversationRecap,
  type ConversationReferral,
  CUSTOMER_CHANGE_OUTSIDE_POLICY,
  type CustomerHistory,
  type LoyaltyRewardOption,
  PRESENCE_CONFIRMATION_NOT_ENABLED,
  type ReferralRegistration,
  type SchedulingAppointment,
  type SchedulingCustomerCandidate,
  type SchedulingCustomerDependent,
  type SchedulingHold,
  type SchedulingRequestContext,
} from "../scheduling-service/types.js";
import type { BusinessContext } from "../tenant-config/business-context.js";
export interface ToolExecutionContext {
  conversationId: string;
  tenantId: string;
  channelId: string;
  userId: string;
  requestId: string;
  /**
   * Turno de entrada em que esta execucao acontece (`deriveTurnId`).
   *
   * E o que torna "confirmacao explicita" uma regra de codigo e nao de
   * prompt: o rascunho guarda o turno em que nasceu e a tool com efeito
   * recusa agir enquanto esse turno for o turno atual.
   */
  turnId: string;
  phone: string;
  customerName?: string | null;
  businessContext: BusinessContext;
  aiRunId: string;
  toolCallId: string;
  idempotencyKey: string;
  /** Horario que a profissional liberou para esta cliente (D-237). */
  bookingGrantId?: string | null;
  /** Cartao fidelidade de quem escreve (D-247); vazio esconde as tools dele. */
  loyalty?: ConversationLoyalty[];
  /** Indicacao de quem escreve (D-249); nula em negocio que nao a ligou. */
  referral?: ConversationReferral | null;
}

export type ToolBindingContext = Omit<
  ToolExecutionContext,
  "idempotencyKey" | "toolCallId"
>;

export interface AssistantToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

interface ToolResultContext {
  requestId: string;
  tenantId: string;
  aiRunId: string;
  toolCallId: string;
  idempotencyKey: string;
}

export type StructuredToolResult<T> =
  | (ToolResultContext & { ok: true; data: T })
  | (ToolResultContext & {
      ok: false;
      error: { code: string; message: string; details?: unknown };
    });

/**
 * Confirmar no mesmo turno de entrada em que o rascunho foi preparado
 * significa confirmar sem ter perguntado: a cliente nao teve turno nenhum
 * para dizer sim. Codigo proprio porque o modelo precisa distinguir isto de
 * "nao ha nada para confirmar" — aqui ele deve **perguntar e parar**, nao
 * preparar de novo.
 */
/** Resposta da IA que da um horario como gravado: o assunto anterior acabou. */
const RECORDED_REPLY =
  /\b(remarcad|(?<!n[ãa]o (?:est[áa]|ficou|foi) )marcad[oa]\b|confirmad|cancelad|agendad|agendei|marquei|remarquei|remarcei)/iu;

export const CONFIRMATION_SAME_TURN = "CONFIRMATION_REQUIRED_SAME_TURN";
/** Confirmar sem rascunho: nao ha o que confirmar, e nada tem efeito. */
export const CONFIRMATION_WITHOUT_DRAFT = "NO_PENDING_CONFIRMATION";
/** Confirmacao pedida pela tool errada: ha rascunho, mas de outro tipo. */
export const CONFIRMATION_OF_ANOTHER_KIND = "CONFIRM_WITH_ANOTHER_TOOL";

const TOOL_OF_PENDING: Partial<Record<PendingAction["type"], string>> = {
  cancel: "cancel_appointment",
  reschedule: "reschedule_appointment",
  schedule: "create_appointment",
};
/** A resposta da cliente e pergunta, duvida ou recusa: nada tem efeito. */
export const CONFIRMATION_NOT_CLEAR = "CONFIRMATION_NOT_CLEAR";
/**
 * Motivo da proposta quando o contato está vinculado a um dependente
 * confirmado do número (Goal142): a última pessoa atendida por ele. É
 * pergunta, nunca certeza — "Seria para o Pedro novamente?".
 */
export const LAST_BOOKED_FOR_DEPENDENT = "LAST_BOOKED_FOR_DEPENDENT";
/**
 * `customerId` escrito pelo modelo que não é de nenhuma das pessoas do número
 * (Goal143): os candidatos do telefone e os dependentes confirmados deles. A
 * recusa vem antes de ler a pessoa ou de criar qualquer efeito (D-005).
 */
export const CUSTOMER_NOT_OF_THIS_NUMBER = "CUSTOMER_NOT_OF_THIS_NUMBER";
/**
 * Confirmar a série para uma pessoa diferente da que foi preparada (Goal143):
 * a pessoa da série é a do rascunho, nunca a do argumento do turno.
 */
export const RECURRING_CUSTOMER_MISMATCH = "RECURRING_CUSTOMER_MISMATCH";

/**
 * Pessoa que a IA pode agendar por este número (Goal142). `scheduledBy` é o
 * responsável confirmado que usa o número quando o candidato é dependente
 * dele; `null` para quem é candidato só pelo próprio telefone.
 */
interface CustomerCandidate {
  customerId: string;
  name: string | null;
  scheduledBy: { customerId: string; name: string | null } | null;
}

/** Premio que a cliente quer usar no proximo horario (D-247). */
type ChosenReward = Pick<
  LoyaltyRewardOption,
  "amount" | "expiresOn" | "id" | "kind" | "name" | "serviceId"
>;
/** Escolha esquecida nao vale para outro assunto, dias depois. */
const CHOSEN_REWARD_MS = 2 * 86_400_000;

type PendingAction =
  | {
      type: "schedule";
      serviceId: string;
      serviceIds?: string[];
      services?: ServiceSummary[];
      date: string;
      startTime: string;
      endTime?: string;
      totalDurationMinutes?: number;
      totalPrice?: number | null;
      totalPriceType?: AgreementTotalType;
      customerName: string;
      customerPhone: string;
      /** Pessoa resolvida. Ausente => o cadastro nasce na confirmacao. */
      customerId?: string | null;
      /** Candidato unico proposto: precisa de confirmacao da pessoa. */
      proposedCustomerId?: string | null;
      /**
       * Hold criado ao propor o horario (Goal008): o rascunho carrega a
       * reserva, e a confirmacao a consome. Nulo quando a fonte da agenda
       * nao suporta hold (agenda externa) ou em rascunho anterior a este
       * Goal — nesses casos a confirmacao revalida a disponibilidade
       * normalmente, como antes.
       */
      holdId?: string | null;
      holdExpiresAt?: string | null;
      /** Premio combinado para este horario (D-247). */
      reward?: ChosenReward | null;
      idempotencyKey: string;
      /**
       * Turno de entrada em que o rascunho nasceu. Ausente em rascunho
       * gravado antes deste Goal: confirmar um desses segue permitido, porque
       * derrubar conversa em andamento no deploy seria pior do que aceitar o
       * ultimo rascunho legado.
       */
      preparedInTurnId?: string;
    }
  | {
      type: "cancel";
      appointmentId: string;
      idempotencyKey: string;
      preparedInTurnId?: string;
    }
  | {
      type: "reschedule";
      appointmentId: string;
      date: string;
      startTime: string;
      /** Hold do NOVO horario; o original segue ocupado ate a confirmacao. */
      holdId?: string | null;
      holdExpiresAt?: string | null;
      idempotencyKey: string;
      preparedInTurnId?: string;
    }
  | {
      // Serie recorrente (Goal009): a confirmacao global tambem e efeito, e
      // tambem precisa de um turno de conversa entre a proposta e o sim.
      type: "recurring";
      holdIds: string[];
      serviceIds: string[];
      intervalDays?: number;
      /**
       * Pessoa da série (Goal143); `null` quando não informada. Ausente em
       * rascunho gravado antes deste Goal: a confirmação confere o
       * `customerId` do argumento contra as pessoas do número.
       */
      customerId?: string | null;
      idempotencyKey: string;
      preparedInTurnId?: string;
    };

type ServicePriceType = "FIXED" | "STARTING_AT" | "ON_REQUEST" | "NOT_INFORMED";

interface ServiceSummary {
  id: string;
  name: string;
  duration: number;
  priceType: ServicePriceType;
  price: number | null;
  /**
   * Intervalo de referencia para recorrencia (Goal007), em dias. Ausente em
   * `AvailabilityLookup` persistido antes deste Goal; nulo quando o servico
   * nao tem cadencia cadastrada. Nos dois casos a IA nao inventa intervalo.
   */
  recurrenceIntervalDays?: number | null;
}

interface AvailabilityLookup {
  service: {
    id: string;
    name: string;
    duration: number;
    priceType: ServicePriceType;
    price?: number | null;
  };
  services?: ServiceSummary[];
  totalDurationMinutes?: number;
  totalPrice?: number | null;
  totalPriceType?: AgreementTotalType;
  slots: Array<{
    date: string;
    startTime: string;
    endTime: string;
  }>;
  checkedAt: string;
}

const MAX_AVAILABILITY_LOOKUPS = 5;

const GET_AVAILABILITY_DESCRIPTION = [
  "Busca disponibilidade real para um ou mais serviceIds retornados por list_services. Multiplos servicos usam bloco continuo.",
  "startDate (AAAA-MM-DD) e days (1 a 14) delimitam o periodo que a cliente pediu: amanha e startDate de amanha com days 1; essa semana e startDate de hoje com days ate domingo; sem periodo pedido, omita os dois.",
  "Se a cliente disse uma hora (as 16h, 2 da tarde), envie preferredTime (HH:MM): requestedTime diz se essa hora esta livre e, se nao estiver, slots traz as mais proximas. Se ela disse um turno, envie period: morning (de manha), afternoon (a tarde) ou evening (a noite).",
  "Cada horario vem com day, o dia da semana e a data certos: copie, nunca calcule. Sem horario no dia pedido, dayStatus diz se o negocio nao atende nesse dia (CLOSED) ou se esta cheio (FULL), openingHours diz ate que horas atende e nextSlots traz o proximo dia livre.",
].join(" ");

const noArgsSchema = z.object({}).strict();
const listServicesSchema = z
  .object({ includePrices: z.boolean().optional().default(false) })
  .strict();
const availableSlotsSchema = z
  .object({
    serviceId: z.string().min(1).optional(),
    serviceIds: z.array(z.string().min(1)).min(1).max(10).optional(),
    startDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    days: z.number().int().min(1).max(14).optional(),
    preferredTime: z
      .string()
      .regex(/^\d{2}:\d{2}$/)
      .optional(),
    period: z.enum(["morning", "afternoon", "evening"]).optional(),
  })
  .strict()
  .refine((args) => Boolean(args.serviceId || args.serviceIds?.length), {
    message: "Informe serviceId ou serviceIds.",
  });
// Na confirmacao o modelo as vezes manda junto o que viu na preparacao. Sem
// efeito nenhum: a tool age sobre o rascunho gravado. O schema segue `strict`
// (override, desconto e encaixe continuam recusados), mas estas chaves nao
// derrubam a chamada (bateria de 2026-12-25).
const ignoredDraftKeys = {
  holdId: z.unknown().optional(),
  holdIds: z.unknown().optional(),
  intervalDays: z.unknown().optional(),
};
// Vazio vale como ausente: `customerId: ""` derrubou sete confirmacoes seguidas
// de um horario que a cliente ja tinha aceitado (bateria local de 2026-12-27).
const optionalCustomerId = z.string().nullable().optional();
const createAppointmentSchema = z
  .object({
    ...ignoredDraftKeys,
    action: z.enum(["prepare", "confirm"]),
    serviceId: z.string().min(1).nullable().optional(),
    serviceIds: z.array(z.string().min(1)).min(1).max(10).optional(),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    startTime: z
      .string()
      .regex(/^\d{2}:\d{2}$/)
      .optional(),
    // Vazio vale como ausente: entra o nome do contato.
    customerName: z.string().optional(),
    // Pessoa escolhida entre os candidatos do numero. O telefone do contato
    // nao prova de quem e o atendimento (D-005).
    customerId: optionalCustomerId,
  })
  .strict()
  .superRefine((args, context) => {
    if (args.action !== "prepare") return;
    if (!args.date) {
      context.addIssue({ code: "custom", message: "date is required" });
    }
    if (!args.startTime) {
      context.addIssue({ code: "custom", message: "startTime is required" });
    }
  });
// Recorrencia de atendimento (Goal009): serie finita, hold por ocorrencia.
// Sem `stepMinutes`/granularidade propria — a grade e sempre a do negocio.
const prepareRecurringAppointmentsSchema = z
  .object({
    serviceId: z.string().min(1).optional(),
    serviceIds: z.array(z.string().min(1)).min(1).max(10).optional(),
    occurrenceCount: z.number().int().min(1).max(52),
    // Ausente usa o intervalo padrao do servico.
    intervalDays: z.number().int().positive().max(3_650).optional(),
    firstDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    firstStartTime: z.string().regex(/^\d{2}:\d{2}$/),
    customerId: optionalCustomerId,
  })
  .strict()
  .refine((args) => Boolean(args.serviceId || args.serviceIds?.length), {
    message: "Informe serviceId ou serviceIds.",
  });
const confirmRecurringAppointmentsSchema = z
  .object({
    holdIds: z.array(z.string().min(1)).min(1).max(52),
    serviceId: z.string().min(1).optional(),
    serviceIds: z.array(z.string().min(1)).min(1).max(10).optional(),
    intervalDays: z.number().int().positive().max(3_650),
    customerName: z.string().min(1).optional(),
    customerId: optionalCustomerId,
  })
  .strict()
  .refine((args) => Boolean(args.serviceId || args.serviceIds?.length), {
    message: "Informe serviceId ou serviceIds.",
  });
const cancelAppointmentSchema = z
  .object({
    ...ignoredDraftKeys,
    action: z.enum(["prepare", "confirm"]),
    appointmentId: z.string().min(1).optional(),
  })
  .strict()
  .superRefine((args, context) => {
    if (args.action === "prepare" && !args.appointmentId) {
      context.addIssue({
        code: "custom",
        message: "appointmentId is required",
      });
    }
  });
const rescheduleAppointmentSchema = z
  .object({
    ...ignoredDraftKeys,
    action: z.enum(["prepare", "confirm"]),
    appointmentId: z.string().min(1).optional(),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    startTime: z
      .string()
      .regex(/^\d{2}:\d{2}$/)
      .optional(),
  })
  .strict()
  .superRefine((args, context) => {
    if (args.action !== "prepare") return;
    for (const [path, value] of [
      ["appointmentId", args.appointmentId],
      ["date", args.date],
      ["startTime", args.startTime],
    ] as const) {
      if (!value) {
        context.addIssue({
          code: "custom",
          message: `${path} is required`,
          path: [path],
        });
      }
    }
  });
/**
 * Confirmacao de presenca pela resposta ao lembrete (Goal021).
 *
 * **So o id, e nenhum booleano.** Nao ha como dizer "nao vem", "faltou" nem
 * "talvez" por esta tool: recusar, cancelar e remarcar continuam sendo as
 * tools com prepare/confirm, e resposta vaga nao tem representacao nenhuma
 * aqui. E o mesmo principio de `createHold` nao aceitar sobreposicao — o que
 * a IA nao consegue expressar ela nao faz por engano.
 */
const confirmPresenceSchema = z
  .object({ appointmentId: z.string().min(1) })
  .strict();
const answerReturnInvitationSchema = z
  .object({ answer: z.enum(["DECLINED", "STOPPED"]) })
  .strict();
const useLoyaltyRewardSchema = z
  .object({
    rewardId: z
      .string()
      .nullable()
      .describe("rewardId do cartao fidelidade; nulo quando ela desistiu."),
  })
  .strict();
const registerReferralSchema = z
  .object({
    referredBy: z
      .string()
      .min(2)
      .max(80)
      .describe("Nome de quem indicou, como a cliente escreveu."),
  })
  .strict();
const loyaltyParticipationSchema = z
  .object({ participates: z.boolean() })
  .strict();
const handoffSchema = z
  .object({
    reason: z
      .string()
      .min(3)
      .describe(
        "personal_contact | supplier_or_partner | spam | human_requested | complaint_or_sensitive | discount | low_confidence | manual_handoff",
      ),
    summary: z.string().optional(),
  })
  .strict();
const OWNER_QUESTION_DATE = /^\d{4}-\d{2}-\d{2}$/u;
const OWNER_QUESTION_TIME = /^([01]\d|2[0-3]):[0-5]\d$/u;
const BOOKING_QUESTION_TOPICS: ReadonlySet<string> = new Set([
  "HOLIDAY",
  "OUTSIDE_HOURS",
]);
const askOwnerSchema = z
  .object({
    topic: z.enum(["OUTSIDE_HOURS", "HOLIDAY", "PAYMENT", "OTHER"]),
    question: z
      .string()
      .trim()
      .min(8)
      .max(300)
      .describe(
        "Pergunta de sim ou nao para a profissional, em uma frase, sem o nome da cliente. Ex.: Atende depois do horário no dia 10/01, às 20h, para manicure?",
      ),
    date: z
      .string()
      .regex(OWNER_QUESTION_DATE)
      .optional()
      .describe("Dia pedido, YYYY-MM-DD, quando a cliente disse."),
    time: z
      .string()
      .regex(OWNER_QUESTION_TIME)
      .optional()
      .describe("Hora pedida, HH:MM, quando a cliente disse."),
    replyIfYes: z
      .string()
      .trim()
      .min(5)
      .max(400)
      .describe(
        "O que a cliente recebe se ela disser sim, no estilo da conversa. Com dia e hora, termine perguntando se pode marcar. Ex.: Consigo te atender no dia 10/01 às 20h, sim! Posso marcar?",
      ),
    replyIfNo: z
      .string()
      .trim()
      .min(5)
      .max(400)
      .describe(
        "O que a cliente recebe se ela disser nao, gentil e com uma alternativa. Ex.: Depois das 18h não consigo. Quer ver outro horário?",
      ),
  })
  .strict();
const customerContextSchema = z
  .object({ customerId: z.string().min(1) })
  .strict();
const searchKnowledgeSchema = z
  .object({
    query: z.string().trim().min(2).max(500),
    limit: z.number().int().min(1).max(8).optional(),
  })
  .strict();
export class AssistantToolRegistry {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly scheduling: SchedulingGateway = new SchedulingClient(),
    private readonly knowledge?: KnowledgeVectorStore,
    private readonly logger: DiagnosticLogger = noopDiagnosticLogger,
    /**
     * Relogio injetavel (Goal073): so o teste substitui. A politica de
     * antecedencia minima do cliente compara o horario do atendimento com
     * "agora", e um `now` fixo e o que torna esse calculo determinístico.
     */
    private readonly now: () => Date = () => new Date(),
  ) {}

  createDefinitions(context: ToolBindingContext): StructuredToolInterface[] {
    return this.createTools({
      ...context,
      toolCallId: "model-binding",
      idempotencyKey: `${context.aiRunId}:model-binding`,
    });
  }

  async execute(
    call: AssistantToolCall,
    context: ToolBindingContext,
  ): Promise<StructuredToolResult<unknown>> {
    const executionContext: ToolExecutionContext = {
      ...context,
      toolCallId: call.id,
      idempotencyKey: `${context.aiRunId}:${call.id}:${call.name}`,
    };
    const selected = this.createTools(executionContext).find(
      (candidate) => candidate.name === call.name,
    );
    if (!selected) {
      return this.failure(
        executionContext,
        "UNKNOWN_TOOL",
        `Unknown tool: ${call.name}`,
      );
    }

    try {
      const result: unknown = await selected.invoke(
        await this.withPlausibleYear(call.args, context),
      );
      return isStructuredToolResult(result)
        ? result
        : this.failure(
            executionContext,
            "INVALID_TOOL_RESULT",
            `Tool ${call.name} returned an invalid result.`,
          );
    } catch (error) {
      // Falha de infraestrutura nunca vira mensagem de "entrada invalida":
      // ela segue subindo para o caminho generico de falha de tool, que
      // sanitiza e loga com requestId/aiRunId.
      if (error instanceof InfrastructureError) throw error;
      return this.failure(
        executionContext,
        "INVALID_TOOL_INPUT",
        error instanceof Error ? error.message : "Invalid tool input.",
      );
    }
  }

  /**
   * O modelo local consultou "2025-01-20" para o dia 20 pedido em janeiro de
   * 2027, e a cliente ouviu que o dia ja tinha passado (2026-12-27). Dois dias
   * depois, "02/01" dito em dezembro virou "2026-01-02": o ano era o corrente, e
   * passava. Data com mais de dois meses de atraso: vale a proxima vez que esse
   * dia acontece, a menos que a cliente tenha escrito o ano.
   */
  private async withPlausibleYear(
    args: Record<string, unknown>,
    context: ToolBindingContext,
  ): Promise<Record<string, unknown>> {
    const today = localDateOf(
      this.now().toISOString(),
      context.businessContext.timezone,
    );
    const fixed = { ...args };
    for (const key of ["date", "startDate"]) {
      const value = fixed[key];
      if (
        typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/u.test(value) ||
        value >= addDays(today, -60) ||
        writesYear((await this.latestInboundText(context)) ?? "")
      ) {
        continue;
      }
      const year = Number(today.slice(0, 4));
      const next = `${year}${value.slice(4)}`;
      fixed[key] = next >= today ? next : `${year + 1}${value.slice(4)}`;
    }
    return fixed;
  }

  /**
   * Binding somente leitura (Goal012/WU-04): subconjunto **explicito**, nao um
   * filtro por nome sobre `createTools`. Sugestao ao atendimento humano nunca
   * oferece ao modelo nenhuma tool com efeito — nada que agende, cancele,
   * remarque, crie reserva ou acione handoff existe nesta lista.
   */
  createReadOnlyDefinitions(
    context: ToolBindingContext,
  ): StructuredToolInterface[] {
    return this.createReadOnlyTools({
      ...context,
      toolCallId: "model-binding",
      idempotencyKey: `${context.aiRunId}:model-binding`,
    });
  }

  /**
   * Execucao do modo sugestao. Procura o nome chamado **apenas** entre as
   * tools somente leitura: mesmo que o modelo tente invocar uma tool com
   * efeito por engano ou alucinacao, ela nao existe nesta lista e a chamada
   * recusa como `UNKNOWN_TOOL`, nunca chega ao Scheduling.
   */
  async executeReadOnly(
    call: AssistantToolCall,
    context: ToolBindingContext,
  ): Promise<StructuredToolResult<unknown>> {
    const executionContext: ToolExecutionContext = {
      ...context,
      toolCallId: call.id,
      idempotencyKey: `${context.aiRunId}:${call.id}:${call.name}`,
    };
    const selected = this.createReadOnlyTools(executionContext).find(
      (candidate) => candidate.name === call.name,
    );
    if (!selected) {
      return this.failure(
        executionContext,
        "UNKNOWN_TOOL",
        `Unknown tool: ${call.name}`,
      );
    }

    try {
      const result: unknown = await selected.invoke(
        await this.withPlausibleYear(call.args, context),
      );
      return isStructuredToolResult(result)
        ? result
        : this.failure(
            executionContext,
            "INVALID_TOOL_RESULT",
            `Tool ${call.name} returned an invalid result.`,
          );
    } catch (error) {
      if (error instanceof InfrastructureError) throw error;
      return this.failure(
        executionContext,
        "INVALID_TOOL_INPUT",
        error instanceof Error ? error.message : "Invalid tool input.",
      );
    }
  }

  private createReadOnlyTools(
    context: ToolExecutionContext,
  ): StructuredToolInterface[] {
    return [
      tool(
        (args) => this.run(context, () => this.listServices(args, context)),
        {
          name: "list_services",
          description:
            "Lista servicos reais da fonte oficial do tenant via Scheduling Service. Use includePrices true sempre que a cliente perguntar valor ou preco; sem isso o resultado nao traz preco. description, quando presente, e o que a profissional escreveu sobre o servico: use para explicar o que e e como e feito.",
          schema: listServicesSchema,
        },
      ),
      tool(
        (args) =>
          this.run(context, () => this.findAvailableSlots(args, context)),
        {
          name: "get_availability",
          description: GET_AVAILABILITY_DESCRIPTION,
          schema: availableSlotsSchema,
        },
      ),
      tool(
        (args) =>
          this.run(context, () =>
            this.getAuthorizedCustomerContext(args, context),
          ),
        {
          name: "get_customer_context",
          description:
            "Observacoes e tags de uma pessoa deste numero (customerId de list_customer_candidates) que estao autorizadas para uso pela IA. O que nao foi autorizado nao existe para esta ferramenta, e pessoa de fora do numero e recusada.",
          schema: customerContextSchema,
        },
      ),
      tool(
        (args) => {
          noArgsSchema.parse(args);
          return this.run(context, () =>
            this.findCustomerAppointments(context),
          );
        },
        {
          name: "list_customer_appointments",
          description:
            "Lista os agendamentos futuros reais das pessoas deste numero (o dono do telefone e quem o responsavel deste numero agenda). Cada horario diz para quem e (customerName); quando houver mais de um, pergunte de qual se trata.",
          schema: noArgsSchema,
        },
      ),
    ];
  }

  private createTools(
    context: ToolExecutionContext,
  ): StructuredToolInterface[] {
    const tools: StructuredToolInterface[] = [
      tool(
        (args) => this.run(context, () => this.listServices(args, context)),
        {
          name: "list_services",
          description:
            "Lista servicos reais da fonte oficial do tenant via Scheduling Service. Use includePrices true sempre que a cliente perguntar valor ou preco; sem isso o resultado nao traz preco. description, quando presente, e o que a profissional escreveu sobre o servico: use para explicar o que e e como e feito. recurrenceIntervalDays, quando presente, e o intervalo em dias que permite OFERECER recorrencia para esse servico; oferecer nunca cria a serie sozinho, que continua exigindo prepare_recurring_appointments e confirm_recurring_appointments. Quando recurrenceIntervalDays for nulo, o servico nao tem cadencia cadastrada e nenhum intervalo deve ser inventado.",
          schema: listServicesSchema,
        },
      ),
      tool(
        (args) =>
          this.run(context, () => this.findAvailableSlots(args, context)),
        {
          name: "get_availability",
          description: GET_AVAILABILITY_DESCRIPTION,
          schema: availableSlotsSchema,
        },
      ),
      tool(
        async (args) => {
          if (args.action === "confirm") {
            return this.run(
              context,
              async () =>
                (await this.questionPending(context)) ??
                (await this.draftMismatch(args, context)) ??
                (await this.confirmSchedule(context)),
            );
          }
          return this.run(context, () =>
            this.prepareSchedule(
              {
                serviceId: args.serviceId,
                serviceIds: args.serviceIds,
                date: requireString(args.date, "date"),
                startTime: requireString(args.startTime, "startTime"),
                customerName: args.customerName,
                customerId: args.customerId || null,
              },
              context,
            ),
          );
        },
        {
          name: "create_appointment",
          description:
            "Prepara ou confirma agendamento. Use action=prepare antes de pedir confirmacao; action=confirm somente apos confirmacao clara da cliente. Quando o numero tiver mais de uma pessoa cadastrada, pergunte para quem e o atendimento e reenvie prepare com customerId, sempre de uma pessoa de list_customer_candidates; customerId de fora do numero e recusado. Candidato com scheduledBy e uma pessoa que o responsavel deste numero agenda, sem ser dona do numero. Com reason=LAST_BOOKED_FOR_DEPENDENT, a pessoa proposta foi a ultima atendida por este numero: pergunte se e para ela novamente (por exemplo, Seria para o Pedro novamente?), nunca assuma, e se for para outra pessoa reenvie prepare com o customerId dela.",
          schema: createAppointmentSchema,
        },
      ),
      tool(
        (args) =>
          this.run(context, () =>
            this.prepareRecurringAppointments(args, context),
          ),
        {
          name: "prepare_recurring_appointments",
          description:
            "Prepara uma serie finita de atendimentos recorrentes a partir de um servico, segurando um horario (hold) por ocorrencia ja ajustado a grade do negocio e aos buffers. Nao confirma nada ainda; nunca cria excecao, bloqueio ou override. customerId, quando informado, vem so de list_customer_candidates e e a pessoa da serie; de fora do numero e recusado.",
          schema: prepareRecurringAppointmentsSchema,
        },
      ),
      tool(
        (args) =>
          this.run(
            context,
            async () =>
              (await this.questionPending(context)) ??
              (await this.confirmRecurringAppointments(args, context)),
          ),
        {
          name: "confirm_recurring_appointments",
          description:
            "Confirma de uma vez todas as ocorrencias preparadas por prepare_recurring_appointments, usando os holdIds recebidos. So chame apos confirmacao explicita da cliente. Se algum hold venceu, nada e confirmado e e preciso preparar de novo. A serie e confirmada para a pessoa que foi preparada: nao envie outro customerId.",
          schema: confirmRecurringAppointmentsSchema,
        },
      ),
      tool(
        (args) => {
          noArgsSchema.parse(args);
          return this.run(context, () => this.listCustomerCandidates(context));
        },
        {
          name: "list_customer_candidates",
          description:
            "Lista as pessoas ja cadastradas para o numero deste contato e as que o responsavel deste numero agenda. Zero, uma ou varias: o numero nao prova de quem e o atendimento. scheduledBy indica o responsavel que agenda por aquela pessoa; nulo quando a pessoa e cadastrada pelo proprio numero. Pergunte para quem e o atendimento, nunca assuma.",
          schema: noArgsSchema,
        },
      ),
      tool(
        (args) =>
          this.run(context, () =>
            this.getAuthorizedCustomerContext(args, context),
          ),
        {
          name: "get_customer_context",
          description:
            "Observacoes e tags de uma pessoa deste numero (customerId de list_customer_candidates) que estao autorizadas para uso pela IA. O que nao foi autorizado nao existe para esta ferramenta, e pessoa de fora do numero e recusada.",
          schema: customerContextSchema,
        },
      ),
      tool(
        (args) => {
          noArgsSchema.parse(args);
          return this.run(context, () =>
            this.findCustomerAppointments(context),
          );
        },
        {
          name: "list_customer_appointments",
          description:
            "Lista os agendamentos futuros reais das pessoas deste numero (o dono do telefone e quem o responsavel deste numero agenda). Cada horario diz para quem e (customerName); quando houver mais de um, pergunte de qual se trata.",
          schema: noArgsSchema,
        },
      ),
      tool(
        async (args) => {
          if (args.action === "confirm") {
            return this.run(
              context,
              async () =>
                (await this.questionPending(context)) ??
                (await this.draftMismatch(args, context)) ??
                (await this.rescheduleAppointment(context)),
            );
          }
          return this.run(context, () =>
            this.prepareReschedule(
              {
                appointmentId: requireString(
                  args.appointmentId,
                  "appointmentId",
                ),
                date: requireString(args.date, "date"),
                startTime: requireString(args.startTime, "startTime"),
              },
              context,
            ),
          );
        },
        {
          name: "reschedule_appointment",
          description:
            "Prepara ou confirma remarcacao. appointmentId vem de list_customer_appointments, nunca e o id do servico. Se a cliente tem um agendamento so, e dele que ela esta falando: nao pergunte qual. Use action=prepare antes de pedir confirmacao; action=confirm somente apos confirmacao clara.",
          schema: rescheduleAppointmentSchema,
        },
      ),
      tool(
        async (args) => {
          if (args.action === "confirm") {
            return this.run(
              context,
              async () =>
                (await this.questionPending(context)) ??
                (await this.cancelAppointment(context)),
            );
          }
          return this.run(context, () =>
            this.prepareCancel(
              {
                appointmentId: requireString(
                  args.appointmentId,
                  "appointmentId",
                ),
              },
              context,
            ),
          );
        },
        {
          name: "cancel_appointment",
          description:
            "Prepara ou confirma cancelamento. appointmentId vem de list_customer_appointments, nunca e o id do servico. Se a cliente tem um agendamento so, e dele que ela esta falando: nao pergunte qual. Use action=prepare antes de pedir confirmacao; action=confirm somente apos confirmacao clara.",
          schema: cancelAppointmentSchema,
        },
      ),
      tool(
        (args) =>
          this.run(context, () =>
            this.confirmAppointmentPresence(args, context),
          ),
        {
          name: "confirm_appointment_presence",
          description:
            "Registra que a cliente confirmou presenca em resposta ao lembrete. Use somente quando a resposta for um sim claro para a pergunta de confirmacao do lembrete. Resposta negativa, duvidosa ou ambigua nunca chama esta tool: pergunte o que a cliente prefere. Confirmar presenca nao confirma, nao conclui, nao cancela e nao remarca nada.",
          schema: confirmPresenceSchema,
        },
      ),
      tool(
        (args) =>
          this.run(context, () => this.answerReturnInvitation(args, context)),
        {
          name: "answer_return_invitation",
          description:
            "Registra a resposta da cliente a um convite de retorno enviado nesta conversa. answer=DECLINED quando ela recusa (nao quero, agora nao, parei de fazer): ela fica 90 dias sem convite. answer=STOPPED quando ela pede para nao receber mais mensagens (pare, nao me mande mais): nao recebe mais convites ate a profissional liberar. Nunca use para quem quer marcar ou so pediu outro horario.",
          schema: answerReturnInvitationSchema,
        },
      ),
      tool(
        (args) => this.run(context, () => this.askOwner(args, context)),
        {
          name: "ask_owner",
          description:
            "Faz uma pergunta de sim ou nao para a profissional quando a cliente pede algo fora do padrao que so ela decide: atender fora do horario, em dia fechado ou feriado, fiado, pagar depois, outra excecao. A conversa continua com voce, e a resposta dela chega sozinha para a cliente. Nao use para horario ocupado, desconto, reclamacao, nem para o que as informacoes do negocio ja respondem.",
          schema: askOwnerSchema,
        },
      ),
      tool(
        (args) => this.run(context, () => this.createHandoff(args, context)),
        {
          name: "request_human_handoff",
          description:
            "Abre handoff e pausa automacao para uma pessoa assumir a conversa. Chame sempre que for dizer que a profissional vai ver, responder ou assumir algo; sem esta chamada ninguem e avisado.",
          schema: handoffSchema,
        },
      ),
    ];
    if (usableRewards(context).length > 0) {
      tools.push(
        tool(
          (args) =>
            this.run(context, () => this.chooseLoyaltyReward(args, context)),
          {
            name: "use_loyalty_reward",
            description:
              "Guarda o premio do cartao fidelidade ou da indicacao que a cliente vai usar no horario que esta marcando. Chame antes de get_availability e de create_appointment action=prepare: o servico e o tempo do premio entram sozinhos nos dois. rewardId nulo desfaz a escolha. Nao serve para horario que ja esta marcado.",
            schema: useLoyaltyRewardSchema,
          },
        ),
      );
    }
    if (context.referral?.status === "ELIGIBLE") {
      tools.push(
        tool(
          (args) =>
            this.run(context, () => this.registerReferral(args, context)),
          {
            name: "register_referral",
            description:
              "Anota quem indicou esta cliente nova, pelo nome que ela escreveu, quando ela nao tem o codigo. A profissional confere depois quem e. So quando a cliente disser que alguem a indicou.",
            schema: registerReferralSchema,
          },
        ),
      );
    }
    if (context.loyalty?.length) {
      tools.push(
        tool(
          (args) =>
            this.run(context, () => this.changeParticipation(args, context)),
          {
            name: "set_loyalty_participation",
            description:
              "Registra que a cliente saiu do cartao fidelidade (participates false) ou quis voltar (true). So quando ela pedir isso com clareza. Nao cancela horario e nao para as outras mensagens.",
            schema: loyaltyParticipationSchema,
          },
        ),
      );
    }
    if (this.knowledge) {
      tools.push(
        tool(
          (args) =>
            this.run(context, () =>
              this.searchBusinessKnowledge(args, context),
            ),
          {
            name: "search_business_knowledge",
            description:
              "Busca conhecimento textual configurado do tenant para FAQ, orientacoes, cuidados, procedimentos e politicas. Nunca use para preco atual, servico ativo, agenda, disponibilidade, appointment ou status de integracao.",
            schema: searchKnowledgeSchema,
          },
        ),
      );
    }
    return tools;
  }

  private async searchBusinessKnowledge(
    args: z.infer<typeof searchKnowledgeSchema>,
    context: ToolExecutionContext,
  ) {
    if (!this.knowledge) throw new Error("Knowledge store is unavailable.");
    if (isOperationalKnowledgeQuery(args.query)) {
      throw new AppError("Use Scheduling tools for operational data.", {
        statusCode: 400,
        code: "KNOWLEDGE_QUERY_NOT_ALLOWED",
      });
    }
    // Mesma fonte da busca automatica do grafo. Sem servico em foco vem tambem
    // a resposta ligada a um servico, dita com o id dele.
    const conversation = await this.prisma.conversation.findUnique({
      where: { id: context.conversationId },
      select: { state: true },
    });
    const matches = await this.knowledge.search({
      tenantId: context.tenantId,
      query: args.query,
      limit: args.limit ?? env.KNOWLEDGE_SEARCH_LIMIT,
      focusServiceIds: resolveFocusServiceIds(conversation?.state),
    });
    return {
      matches: matches.map((match) => ({
        type: match.type,
        // Resposta ligada a um servico que ainda nao foi escolhido: so serve se
        // a pergunta for sobre ele.
        ...(match.outOfFocus && match.serviceId
          ? { onlyForServiceId: match.serviceId }
          : {}),
        title: match.title,
        source: match.source,
        version: match.version,
        content: match.content,
        metadata: match.metadata,
      })),
    };
  }

  private async run<T>(
    context: ToolExecutionContext,
    operation: () => Promise<T>,
  ): Promise<StructuredToolResult<T>> {
    try {
      const data = await operation();
      if (isDomainFailure(data)) {
        return this.failure(
          context,
          data.code ?? "TOOL_OPERATION_FAILED",
          data.error,
          data.details,
        );
      }
      return { ...resultContext(context), ok: true, data };
    } catch (error) {
      // Falha de infraestrutura (Goal011): nunca vira resultado estruturado
      // visivel ao modelo aqui. Sobe para `execute` e dali para o caminho
      // generico de falha de tool em `AssistantService`, que sanitiza a
      // mensagem e loga o detalhe real com requestId/aiRunId.
      if (error instanceof InfrastructureError) throw error;
      return this.failure(
        context,
        error instanceof AppError ? error.code : "TOOL_EXECUTION_FAILED",
        error instanceof Error ? error.message : "Unknown tool error",
        error instanceof AppError ? error.details : undefined,
      );
    }
  }

  private failure(
    context: ToolExecutionContext,
    code: string,
    message: string,
    details?: unknown,
  ): StructuredToolResult<never> {
    return {
      ...resultContext(context),
      ok: false,
      error: { code, message, ...(details === undefined ? {} : { details }) },
    };
  }

  private async listServices(
    args: z.infer<typeof listServicesSchema>,
    context: ToolExecutionContext,
  ) {
    const services = await this.scheduling.listActiveServices(
      schedulingContext(context),
    );
    return {
      // `priceType` sempre presente: "sob consulta" e "nao informado" nao
      // dependem de `includePrices` para serem comunicados. O flag so
      // controla se o valor numerico (quando existe) e revelado.
      services: services.map((service) => ({
        id: service.id,
        name: service.name,
        duration: service.duration,
        durationMinutes: service.duration,
        priceType: service.priceType,
        ...(args.includePrices &&
        (service.priceType === "FIXED" || service.priceType === "STARTING_AT")
          ? { price: service.price }
          : {}),
        // Sem valor cadastrado, o texto diz isso em vez de deixar um campo
        // ausente: a IA respondeu "R$ 45" e "R$ 0" para um servico sem preco
        // (bateria de 2026-12-25).
        ...(args.includePrices ||
        service.priceType === "ON_REQUEST" ||
        service.priceType === "NOT_INFORMED"
          ? { priceText: priceText(service) }
          : {}),
        // O que a profissional escreveu para explicar o servico. Ate a revisao
        // de 2026-12-25 o texto ficava so no formulario, e a IA dizia nao
        // saber como o servico e feito.
        ...(service.description ? { description: service.description } : {}),
        colorId: service.colorId,
        // Sempre presente, como `priceType`: nulo e informacao (nao ha
        // cadencia cadastrada), nao ausencia de dado. A IA so pode oferecer
        // recorrencia quando este valor nao e nulo.
        recurrenceIntervalDays: service.recurrenceIntervalDays,
      })),
    };
  }

  private async findAvailableSlots(
    args: z.infer<typeof availableSlotsSchema>,
    context: ToolExecutionContext,
  ) {
    let serviceResult = await this.resolveServicesFromExplicitIds({
      serviceId: args.serviceId,
      serviceIds: args.serviceIds,
      context,
    });
    if (!serviceResult.ok) return serviceResult;
    const wanted = await this.servicesTheCustomerSaid(
      serviceResult.services,
      context,
    );
    if (wanted.length === 0) {
      return {
        ok: false as const,
        code: "SERVICE_NOT_CHOSEN",
        error: `${await this.closedDayNotice(args.startDate, context)}${"A cliente ainda nao disse qual servico quer, e voce consultou varios juntos, como se fossem um atendimento so. Nao diga que o dia esta cheio. Pergunte qual servico ela quer e so entao consulte com o serviceId dele."}`,
      };
    }
    if (wanted.length < serviceResult.services.length) {
      serviceResult = await this.resolveServicesFromExplicitIds({
        serviceIds: wanted.map((service) => service.id),
        context,
      });
      if (!serviceResult.ok) return serviceResult;
    }

    const unclearDay = await this.lateNightDayQuestion(context);
    if (unclearDay) return unclearDay;
    const rewarded = await this.withChosenReward(serviceResult, context);
    if (!rewarded.ok) return rewarded;
    const otherService = await this.otherServiceBesidesReward(
      rewarded,
      context,
    );
    if (otherService) return otherService;
    serviceResult = rewarded;
    const today = localDateOf(
      this.now().toISOString(),
      context.businessContext.timezone,
    );
    args = {
      ...args,
      startDate:
        (await this.askedDateFirst(args.startDate, args.days, context)) ??
        (await this.dateOfSameWeek(args.startDate, context)),
    };
    if (args.startDate && args.startDate < today) {
      return {
        ok: false as const,
        code: "DATE_IN_THE_PAST",
        error: `${dayLabel(args.startDate)} ja passou; hoje e ${dayLabel(today)}. Nao diga que esse dia esta cheio. Consulte a partir de hoje e ofereca o proximo dia com horario, dizendo que o dia que ela tinha pedido ja passou.`,
      };
    }

    // A hora ou o turno que a cliente disse precisa ser conferido em todos os
    // horarios livres, nao na amostra de 3 por dia. O turno vem da propria
    // mensagem quando o modelo esquece de informar.
    const period =
      args.period ??
      (args.preferredTime
        ? undefined
        : (periodSaid((await this.latestInboundText(context)) ?? "") ??
          undefined));
    // A hora tambem vem da mensagem quando o modelo esquece de informar.
    const preferredTime =
      args.preferredTime ??
      (args.period
        ? undefined
        : (timeSaid((await this.latestInboundText(context)) ?? "") ??
          (await this.keptTime(args.startDate, period, context))));
    const wantsSpecific = Boolean(preferredTime || period);
    const accepted = await this.acceptedDraft(context);
    if (accepted) return accepted;
    await this.releaseOwnHold(context);
    const free = await this.scheduling.getAvailableSlotsForServices(
      serviceResult.serviceIds,
      args.startDate,
      context.businessContext,
      schedulingContext(context),
      args.days || wantsSpecific
        ? {
            ...(args.days ? { days: args.days } : {}),
            ...(wantsSpecific ? { allSlots: true } : {}),
          }
        : undefined,
    );
    const offer = wantsSpecific
      ? offerForRequest(free, preferredTime, period)
      : { slots: free, requestedTime: undefined };
    const slots = offer.slots;
    const day = await this.requestedDayStatus({
      startDate: args.startDate,
      days: args.days,
      empty: free.length === 0,
      explainHours:
        free.length === 0 ||
        slots.length === 0 ||
        offer.requestedTime?.available === false,
      serviceIds: serviceResult.serviceIds,
      context,
    });
    await this.rememberAvailabilityLookup(context.conversationId, {
      service: serviceResult.services[0],
      services: serviceResult.services,
      totalDurationMinutes: serviceResult.totalDurationMinutes,
      totalPrice: serviceResult.totalPrice,
      totalPriceType: serviceResult.totalPriceType,
      slots: [...slots, ...(day.nextSlots ?? [])],
      checkedAt: new Date().toISOString(),
    });

    return {
      services: serviceResult.services.map((service) => ({
        ...service,
        priceText:
          rewarded.reward?.serviceId === service.id
            ? "de graça, prêmio dela"
            : priceText(service),
      })),
      totalDurationMinutes: serviceResult.totalDurationMinutes,
      totalPrice: serviceResult.totalPrice,
      totalPriceType: serviceResult.totalPriceType,
      ...(serviceResult.services.length > 1 &&
      serviceResult.totalPriceType !== "NONE"
        ? {
            totalPriceText: priceText({
              priceType: serviceResult.totalPriceType,
              price: serviceResult.totalPrice,
            }),
          }
        : {}),
      slots: slots.map(withDayLabel),
      ...(offer.requestedTime ? { requestedTime: offer.requestedTime } : {}),
      ...(period && slots.length === 0 && free.length > 0
        ? {
            otherPeriods: spreadSlotsAcrossDays(free, {
              maxDays: 1,
              perDay: OFFER_SLOTS_PER_DAY,
            }).map(withDayLabel),
          }
        : {}),
      ...day.info,
      ...(await this.askedForAnotherDay(args.startDate, args.days, context)),
    };
  }

  /**
   * Dos servicos consultados juntos, os que a cliente citou. O modelo local
   * mandava o catalogo inteiro como um atendimento so, de cinco horas, e
   * respondia "sabado ja esta cheio" com a manha livre (2026-12-27).
   */
  private async servicesTheCustomerSaid(
    services: ServiceSummary[],
    context: ToolExecutionContext,
  ): Promise<ServiceSummary[]> {
    if (
      services.length < 2 ||
      typeof this.prisma.message?.findMany !== "function"
    ) {
      return services;
    }
    const recent = await this.prisma.message.findMany({
      where: {
        tenantId: context.tenantId,
        conversationId: context.conversationId,
        direction: "INBOUND",
      },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { body: true, direction: true },
    });
    const said = recent
      .filter((message) => message.direction !== "OUTBOUND")
      .map((message) => message.body);
    if (said.length === 0) return services;
    const named = services.filter((service) =>
      said.some((text) => namedService(text, [service.name]) !== null),
    );
    // Dois servicos sem nome citado podem ser "os dois", "o mesmo de sempre".
    return named.length === 0 && services.length === 2 ? services : named;
  }

  /**
   * "Da pra passar pra sexta?" sobre um horario do dia 21 e a sexta dia 22,
   * nao a desta semana. O dia vem do agendamento que ela quer mudar; nulo
   * quando ela nao pediu mudanca, disse a data ou tem mais de um horario.
   */
  private async changeTarget(
    context: ToolExecutionContext,
  ): Promise<string | null> {
    if (typeof this.prisma.message?.findMany !== "function") return null;
    const recent = await this.prisma.message.findMany({
      where: {
        tenantId: context.tenantId,
        conversationId: context.conversationId,
      },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { body: true, direction: true },
    });
    let weekday: number | null = null;
    let wantsChange = false;
    for (const message of recent) {
      if (message.direction === "OUTBOUND") {
        if (RECORDED_REPLY.test(message.body)) break;
        continue;
      }
      if (
        dayOfMonthSaid(message.body) !== null ||
        /\b(hoje|amanha|agora|essa semana|esta semana)\b/u.test(
          foldText(message.body),
        )
      ) {
        return null;
      }
      weekday ??= weekdaySaid(message.body);
      if (asksToReschedule(message.body)) {
        wantsChange = true;
        break;
      }
    }
    if (!wantsChange || weekday === null) return null;
    const pending = await this.getPendingAction(context.conversationId);
    const today = localDateOf(
      this.now().toISOString(),
      context.businessContext.timezone,
    );
    let from = pending?.type === "schedule" ? pending.date : null;
    if (!from) {
      const appointments = await this.scheduling.findFutureAppointmentsForPhone(
        context.phone,
        context.businessContext,
        schedulingContext(context),
        { includeDependents: true },
      );
      // Sem nada marcado, ela muda o dia de que falavam: a quarta 20/01 virava a
      // sexta 15/01 em vez de 22/01 (R04, 2026-12-27).
      from =
        appointments.length === 1
          ? (appointments[0]?.date ?? null)
          : appointments.length === 0
            ? this.lastDateOffered(recent, today)
            : null;
    }
    if (!from) return null;
    const near = addDays(from, weekday - weekdayIndexOf(from));
    return near >= today ? near : null;
  }

  /** O dia mais recente que a IA citou, em AAAA-MM-DD, ou nulo. */
  private lastDateOffered(
    recent: ReadonlyArray<{ body: string; direction: string }>,
    today: string,
  ): string | null {
    for (const message of recent) {
      if (message.direction !== "OUTBOUND") continue;
      const said = message.body.match(/\b(\d{2})\/(\d{2})\b/u);
      if (!said) continue;
      const [, day, month] = said;
      // No fuso do negocio: as 22h do dia 31, em UTC, ja e o ano seguinte.
      const passed = `${month}-${day}` < today.slice(5);
      return `${Number(today.slice(0, 4)) + (passed ? 1 : 0)}-${month}-${day}`;
    }
    return null;
  }

  /**
   * A primeira consulta do turno e no dia que a cliente disse. "Quarta dia 20"
   * foi consultado e marcado na quinta 21, mesmo com aviso (2026-12-27). Depois
   * dela, o modelo pode olhar outros dias.
   */
  private async askedDateFirst(
    startDate: string | undefined,
    days: number | undefined,
    context: ToolExecutionContext,
  ): Promise<string | null> {
    if (!startDate) return null;
    const reply = await this.latestInboundText(context);
    if (!reply) return null;
    const today = localDateOf(
      this.now().toISOString(),
      context.businessContext.timezone,
    );
    const written = writtenDate(reply, today);
    // "Fiz dia 20/12, quero amanhã": o dia que passou não é o pedido.
    const wanted = written !== null && written >= today ? written : null;
    // Dia que já passou nunca é o que ela pediu, em consulta nenhuma do turno.
    if (wanted && startDate < today) return wanted;
    if (days !== 1) {
      const covered =
        !wanted ||
        (startDate <= wanted && wanted < addDays(startDate, days ?? 1));
      return covered || (await this.consultedThisTurn(context)) ? null : wanted;
    }
    // "Não essa quinta, a outra": vale em toda consulta do turno. Depois de ver
    // o dia certo, livre, o modelo foi para a semana seguinte (G11).
    const skippedTo = dateAfterSkipping(reply, today);
    if (skippedTo) return skippedTo;
    const asked =
      (await this.changeTarget(context)) ??
      (wantsSoonest(reply) ? today : dateSaid(reply, today));
    if (!asked || asked < today || asked === startDate) return null;
    return (await this.consultedThisTurn(context)) ? null : asked;
  }

  private async consultedThisTurn(
    context: ToolExecutionContext,
  ): Promise<boolean> {
    const consulted = await this.prisma.aiToolCall?.findFirst({
      where: {
        tenantId: context.tenantId,
        aiRunId: context.aiRunId,
        name: "get_availability",
        status: "SUCCEEDED",
      },
      select: { id: true },
    });
    return Boolean(consulted);
  }

  /** "vcs abrem domingo?" sem servico: o que da para responder e o dia. */
  private async closedDayNotice(
    startDate: string | undefined,
    context: ToolExecutionContext,
  ): Promise<string> {
    if (!startDate) return "";
    const hours = await this.scheduling
      .getWeeklyHours?.(schedulingContext(context))
      .catch(() => null);
    return hours?.length &&
      !hours.some((range) => range.dayOfWeek === weekdayIndexOf(startDate))
      ? `O negocio nao atende em ${dayLabel(startDate)}: comece dizendo isso. `
      : "";
  }

  /** O dia da semana certo, na semana errada: vale a semana do agendamento. */
  private async dateOfSameWeek<T extends string | undefined>(
    date: T,
    context: ToolExecutionContext,
  ): Promise<T | string> {
    if (!date) return date;
    const target = await this.changeTarget(context);
    return target !== null &&
      date < target &&
      weekdayIndexOf(date) === weekdayIndexOf(target)
      ? target
      : date;
  }

  /** Aviso, nunca recusa: a consulta pode ser do dia seguinte ao pedido. */
  private async askedForAnotherDay(
    startDate: string | undefined,
    days: number | undefined,
    context: ToolExecutionContext,
  ) {
    if (!startDate) return {};
    const reply = await this.latestInboundText(context);
    const today = localDateOf(
      this.now().toISOString(),
      context.businessContext.timezone,
    );
    const written = reply ? writtenDate(reply, today) : null;
    if (written && (written < startDate || written >= addDays(startDate, days ?? 1))) {
      return {
        warning:
          written < today
            ? `A cliente falou de ${dayLabel(written)}, que ja passou. Se era esse o dia que ela queria, diga que ja passou antes de oferecer outro.`
            : `Voce consultou ${dayLabel(startDate)}, mas a cliente pediu ${dayLabel(written)}. Se for oferecer outro dia, diga antes que ${dayLabel(written)} nao tem horario; nunca troque o dia sem avisar.`,
      };
    }
    if (written || days !== 1) return {};
    if (reply && wantsSoonest(reply) && startDate > today) {
      return {
        warning: `A cliente quer o mais cedo possivel. Consulte primeiro hoje, ${dayLabel(today)}, antes de oferecer outro dia.`,
      };
    }
    const dayOfMonth = reply ? dayOfMonthSaid(reply) : null;
    if (dayOfMonth !== null && dayOfMonth !== Number(startDate.slice(8))) {
      return {
        warning: `Voce consultou ${dayLabel(startDate)}, mas a cliente disse dia ${dayOfMonth}. Consulte o dia ${dayOfMonth} antes de responder.`,
      };
    }
    const said = reply ? weekdaySaid(reply) : null;
    if (said === null || said === weekdayIndexOf(startDate)) return {};
    const asked = dayLabel(
      (await this.changeTarget(context)) ?? this.nextDateOn(said, context),
    );
    return {
      warning: `Voce consultou ${dayLabel(startDate)}, mas a cliente disse ${asked}. Se ainda nao consultou ${asked}, consulte antes de responder.`,
    };
  }

  /** Dias e faixas de atendimento em texto, para o prompt. */
  async describeWeeklyHours(
    context: Pick<ToolExecutionContext, "tenantId" | "userId" | "requestId">,
  ): Promise<string> {
    const hours = await this.scheduling.getWeeklyHours?.({
      tenantId: context.tenantId,
      userId: context.userId,
      requestId: context.requestId,
    });
    return hours ? weeklyHoursText(hours) : "";
  }

  /**
   * O horario segurado para esta mesma conversa continua livre para ela. Sem
   * isto, "Posso marcar sabado as 9h?", "9h" virava "as 9h nao tenho", e quem
   * trocava 11h por 11h30 ouvia que 11h30 nao dava: a reserva da propria
   * cliente ocupava a vaga (bateria de 2026-12-25). A consulta solta a reserva
   * e o rascunho fica; a proxima preparacao segura de novo.
   */
  private async releaseOwnHold(context: ToolExecutionContext): Promise<void> {
    const state = await this.getConversationState(context.conversationId);
    const pending = state.pendingAction;
    if (
      (pending?.type !== "schedule" && pending?.type !== "reschedule") ||
      !pending.holdId
    ) {
      return;
    }
    await this.releasePendingHolds(context, pending);
    await this.prisma.conversation.update({
      where: { id: context.conversationId },
      data: {
        state: {
          ...state,
          pendingAction: { ...pending, holdId: null, holdExpiresAt: null },
        } as unknown as Prisma.InputJsonValue,
      },
    });
  }

  /**
   * Reabrir a agenda solta o horario segurado. Se a cliente acabou de aceitar
   * o que estava preparado, o caminho e confirmar: no "isso" dela a IA
   * consultava de novo, preparava de novo e perguntava "posso?" outra vez
   * (rodada 14 das conversas simuladas, 2026-12-25).
   */
  private async acceptedDraft(context: ToolExecutionContext) {
    const pending = await this.getPendingAction(context.conversationId);
    if (
      (pending?.type !== "schedule" && pending?.type !== "reschedule") ||
      !this.holdIsAlive(pending.holdExpiresAt)
    ) {
      return null;
    }
    const offer = (await this.slotChoiceInConversation(context))?.offer ?? "";
    if (
      !/\b(posso|confirmo|confirma)\b[^.!?]*\?/iu.test(offer) ||
      !timesIn(offer).has(pending.startTime)
    ) {
      return null;
    }
    return this.alreadyConfirmed(pending, context);
  }

  private holdIsAlive(expiresAt: string | null | undefined): boolean {
    return Boolean(
      expiresAt && new Date(expiresAt).getTime() > this.now().getTime(),
    );
  }

  /**
   * De madrugada, "amanha" pode ser o dia que esta comecando. O prompt pede
   * para perguntar antes; aqui a consulta e recusada enquanto a cliente nao
   * disser o dia (bateria de 2026-12-25: a 1h20 de quarta, "amanha de tarde"
   * virou quinta sem pergunta).
   */
  private async lateNightDayQuestion(context: ToolExecutionContext) {
    const now = this.now().toISOString();
    const timeZone = context.businessContext.timezone;
    if (localHourOf(now, timeZone) >= 5) return null;
    const reply = foldText((await this.latestInboundText(context)) ?? "");
    if (!/\bamanha\b/u.test(reply)) return null;
    if (
      /\b(hoje|segunda|terca|quarta|quinta|sexta|sabado|domingo|dia \d{1,2}|\d{1,2}\/\d{1,2})\b/u.test(
        reply,
      )
    ) {
      return null;
    }
    const today = localDateOf(now, timeZone);
    return {
      ok: false as const,
      code: "DAY_IS_AMBIGUOUS",
      error: `Agora e madrugada e a cliente disse amanha sem dizer o dia da semana. Nao ofereca horario ainda. Pergunte so isto, com o servico que ela pediu: Seria pra ${dayLabel(today)} ou pra ${dayLabel(addDays(today, 1))}?`,
    };
  }

  /**
   * Por que o dia pedido nao tem horario: o negocio nao atende (CLOSED) ou
   * esta cheio (FULL). A IA dizia "segunda esta cheio" num dia em que o
   * negocio nem abre. Sem horario, ja traz o proximo dia livre.
   */
  private async requestedDayStatus(input: {
    startDate?: string;
    days?: number;
    empty: boolean;
    explainHours: boolean;
    serviceIds: string[];
    context: ToolExecutionContext;
  }): Promise<{
    info: Record<string, unknown>;
    nextSlots?: AvailabilityLookup["slots"];
  }> {
    const { startDate, context } = input;
    if (!startDate || !input.explainHours) return { info: {} };
    const singleDay = (input.days ?? 14) <= 1;
    // Explicar o motivo e um cuidado a mais: sem conseguir ler a grade, a
    // consulta segue como antes.
    let hours: WeeklyHoursRange[] | null = null;
    try {
      hours =
        (await this.scheduling.getWeeklyHours?.(schedulingContext(context))) ??
        null;
    } catch {
      hours = null;
    }
    const ranges = hours?.filter(
      (range) => range.dayOfWeek === weekdayIndexOf(startDate),
    );
    const label = dayLabel(startDate);
    const info: Record<string, unknown> = {};
    if (ranges && ranges.length > 0) {
      info.openingHours = `${label}: ${hoursText(ranges)}`;
    }
    if (!input.empty || !singleDay) return { info };
    if (ranges?.length === 0) {
      info.dayStatus = "CLOSED";
      info.guidance = `O negocio nao atende em ${label}. Diga que nesse dia nao atende (nunca que esta cheio) e ofereca nextSlots, por exemplo: Segunda a gente não atende, mas na terça (19/01) tenho às 9h ou 10h30.`;
    } else {
      info.dayStatus = "FULL";
      info.guidance = `Nao ha horario livre em ${label}. Diga isso em uma frase e ofereca nextSlots.`;
    }
    const upcoming = await this.scheduling.getAvailableSlotsForServices(
      input.serviceIds,
      addDays(startDate, 1),
      context.businessContext,
      schedulingContext(context),
      { days: 7 },
    );
    const nextSlots = upcoming.filter(
      (slot) => slot.date === upcoming[0]?.date,
    );
    if (nextSlots.length === 0 && info.dayStatus === "FULL") {
      // Nem esse dia nem a semana seguinte: a agenda ainda nao abriu tao
      // longe, ou nada cabe. "Esta cheio" seria mentira (2026-12-27).
      info.dayStatus = "NOT_OPEN";
      info.guidance = `A agenda nao mostra horario em ${label} nem nos dias seguintes. Nao diga que o dia esta cheio nem que ja passou: diga que por aqui ainda nao da para marcar essa data e que a profissional confirma.`;
    }
    info.nextSlots = nextSlots.map(withDayLabel);
    return { info, nextSlots };
  }

  /**
   * Recorrência de atendimento (Goal009): pré-visualização cria um hold por
   * ocorrência, já ajustada à grade do negócio e aos buffers do serviço —
   * nunca decide granularidade nem antecedência por conta própria.
   */
  private async prepareRecurringAppointments(
    args: z.infer<typeof prepareRecurringAppointmentsSchema>,
    context: ToolExecutionContext,
  ) {
    const serviceResult = await this.resolveServicesFromExplicitIds({
      serviceId: args.serviceId,
      serviceIds: args.serviceIds,
      context,
    });
    if (!serviceResult.ok) return serviceResult;

    // A pessoa da série é uma das pessoas do número (Goal143); a recusa vem
    // antes de qualquer hold e de gravar o rascunho.
    if (args.customerId) {
      const { candidates } = await this.customerCandidates(context);
      if (!isCandidateOfNumber(candidates, args.customerId)) {
        return customerNotOfThisNumber(candidates);
      }
    }

    const occurrences = await this.scheduling.previewAppointmentSeries(
      {
        serviceIds: serviceResult.serviceIds,
        occurrenceCount: args.occurrenceCount,
        intervalDays: args.intervalDays,
        firstDate: args.firstDate,
        firstStartTime: args.firstStartTime,
        customerId: args.customerId || undefined,
        contactRef: context.phone,
      },
      schedulingContext(context),
      context.idempotencyKey,
    );
    // Preparar a serie tambem grava rascunho: sem ele a confirmacao global
    // seria a unica tool com efeito capaz de agir a partir de argumentos que o
    // proprio modelo escreveu, no turno que quisesse.
    const holdIds = occurrences
      .map((occurrence) => occurrence.holdId)
      .filter((holdId): holdId is string => Boolean(holdId));
    await this.setPendingAction(context, {
      type: "recurring",
      holdIds,
      serviceIds: serviceResult.serviceIds,
      intervalDays: args.intervalDays,
      customerId: args.customerId || null,
      idempotencyKey: context.idempotencyKey,
      preparedInTurnId: context.turnId,
    });
    return {
      services: serviceResult.services,
      intervalDays: args.intervalDays,
      occurrences,
    };
  }

  /**
   * Confirma todas as ocorrências preparadas de uma vez. Hold vencido não
   * confirma nada — o erro do Scheduling propaga como falha da tool, e a
   * cliente precisa preparar a série de novo.
   */
  private async confirmRecurringAppointments(
    args: z.infer<typeof confirmRecurringAppointmentsSchema>,
    context: ToolExecutionContext,
  ) {
    const serviceResult = await this.resolveServicesFromExplicitIds({
      serviceId: args.serviceId,
      serviceIds: args.serviceIds,
      context,
    });
    if (!serviceResult.ok) return serviceResult;

    const draft = await this.draftReadyForEffect(
      "recurring",
      context,
      "Nao ha serie preparada para confirmar. Prepare a serie e peca a confirmacao antes de confirmar.",
    );
    if (!draft.ok) return draft;
    // Hold que nao veio do rascunho nao existe para a confirmacao: o
    // identificador chega no argumento escrito pelo modelo, e aceitar
    // qualquer um seria confirmar sobre reserva que a conversa nunca propos.
    const unknownHoldIds = args.holdIds.filter(
      (holdId) => !draft.pending.holdIds.includes(holdId),
    );
    if (unknownHoldIds.length > 0) {
      return {
        ok: false as const,
        code: CONFIRMATION_WITHOUT_DRAFT,
        error:
          "Essas reservas nao vieram da serie preparada nesta conversa. Prepare a serie de novo antes de confirmar.",
        details: { unknownHoldIds },
      };
    }

    // A pessoa da série é a do rascunho (Goal143). O argumento do turno da
    // confirmação só pode repeti-la; rascunho anterior ao Goal, sem o campo,
    // passa pela conferência das pessoas do número.
    let seriesCustomerId: string | undefined;
    if (draft.pending.customerId !== undefined) {
      if (args.customerId && args.customerId !== draft.pending.customerId) {
        return {
          ok: false as const,
          code: RECURRING_CUSTOMER_MISMATCH,
          error:
            "A serie foi preparada para outra pessoa. Confirme sem customerId, ou prepare a serie de novo para a pessoa certa.",
          details: { preparedCustomerId: draft.pending.customerId },
        };
      }
      seriesCustomerId = draft.pending.customerId ?? undefined;
    } else if (args.customerId) {
      const { candidates } = await this.customerCandidates(context);
      if (!isCandidateOfNumber(candidates, args.customerId)) {
        return customerNotOfThisNumber(candidates);
      }
      seriesCustomerId = args.customerId;
    }

    try {
      const appointments = await this.scheduling.confirmAppointmentSeries(
        {
          holdIds: args.holdIds,
          serviceIds: serviceResult.serviceIds,
          intervalDays: args.intervalDays,
          customerId: seriesCustomerId,
          customerName: args.customerName,
          customerPhone: context.phone,
        },
        schedulingContext(context),
        context.idempotencyKey,
      );
      // A pessoa da série é a última pessoa agendada por este número, como
      // num atendimento avulso. Sem pessoa conhecida, nada é gravado.
      await this.recordScheduledCustomer(context, seriesCustomerId);
      await this.clearPendingAction(context);
      return { appointments };
    } catch (error) {
      if (!isHoldExpired(error)) throw error;
      // Mesma resposta unica de "o horario reservado nao vale mais" do
      // agendamento avulso: falha de dominio explicita, nada confirmado.
      return {
        ok: false as const,
        code: APPOINTMENT_HOLD_EXPIRED,
        error:
          "A reserva de uma das ocorrencias expirou. Nada da serie foi confirmado; prepare a serie de novo.",
        details: { confirmed: false },
      };
    }
  }

  /**
   * Candidatos para o número deste contato.
   *
   * O número não prova identidade: pode não haver pessoa nenhuma, pode haver
   * uma (que a IA propõe e pede confirmação) ou várias (a IA pergunta para
   * quem é o atendimento).
   */
  private async listCustomerCandidates(context: ToolExecutionContext) {
    const { candidates } = await this.customerCandidates(context);
    return {
      candidates,
      // Um só candidato é proposta, nunca certeza.
      requiresConfirmation: candidates.length > 0,
    };
  }

  /**
   * Candidatos do telefone e dependentes confirmados deles (Goal142), sem
   * repetir pessoa: o dependente que também é candidato do telefone aparece
   * uma vez só, com o responsável. A ordem é a do telefone, depois a dos
   * dependentes que só entram pelo responsável.
   */
  private async customerCandidates(context: ToolExecutionContext): Promise<{
    phoneCandidates: SchedulingCustomerCandidate[];
    dependents: SchedulingCustomerDependent[];
    candidates: CustomerCandidate[];
  }> {
    const [phoneCandidates, dependents] = await Promise.all([
      this.scheduling.findCustomerCandidatesByPhone(
        context.phone,
        schedulingContext(context),
      ),
      this.scheduling.findCustomerDependentsByPhone(
        context.phone,
        schedulingContext(context),
      ),
    ]);
    const guardianOf = new Map(
      dependents.map((dependent) => [
        dependent.id,
        { customerId: dependent.guardian.id, name: dependent.guardian.name },
      ]),
    );
    const phoneIds = new Set(phoneCandidates.map((candidate) => candidate.id));
    const candidates: CustomerCandidate[] = [
      ...phoneCandidates.map((candidate) => ({
        customerId: candidate.id,
        name: candidate.name,
        scheduledBy: guardianOf.get(candidate.id) ?? null,
      })),
      ...dependents
        .filter((dependent) => !phoneIds.has(dependent.id))
        .map((dependent) => ({
          customerId: dependent.id,
          name: dependent.name,
          scheduledBy: guardianOf.get(dependent.id) ?? null,
        })),
    ];
    return { phoneCandidates, dependents, candidates };
  }

  private async getAuthorizedCustomerContext(
    args: { customerId: string },
    context: ToolExecutionContext,
  ) {
    // Só as pessoas do número (Goal143): a pessoa de fora, ou o dependente
    // cuja relação foi removida, é recusada antes de qualquer leitura dela.
    const { candidates } = await this.customerCandidates(context);
    if (!isCandidateOfNumber(candidates, args.customerId)) {
      return customerNotOfThisNumber(candidates);
    }
    return this.scheduling.getAuthorizedCustomerContext(
      args.customerId,
      schedulingContext(context),
    );
  }

  /**
   * Ultima mensagem da cliente e a ultima mensagem enviada a ela antes disso,
   * para conferir se a escolha de horario foi dita (`slotChoiceIsAmbiguous`).
   */
  private async slotChoiceInConversation(
    context: ToolExecutionContext,
  ): Promise<{ offer: string; reply: string; asked?: string } | null> {
    // A trava e um cuidado a mais: sem conseguir ler as mensagens, o
    // agendamento segue pelas regras de sempre em vez de falhar.
    try {
      return await this.readSlotChoice(context);
    } catch {
      return null;
    }
  }

  private async readSlotChoice(
    context: ToolExecutionContext,
  ): Promise<{ offer: string; reply: string; asked?: string } | null> {
    if (typeof this.prisma.message?.findFirst !== "function") return null;
    const reply = await this.prisma.message.findFirst({
      where: {
        tenantId: context.tenantId,
        conversationId: context.conversationId,
        direction: "INBOUND",
      },
      orderBy: { createdAt: "desc" },
      select: { body: true, createdAt: true },
    });
    if (!reply) return null;
    const offer = await this.prisma.message.findFirst({
      where: {
        tenantId: context.tenantId,
        conversationId: context.conversationId,
        direction: "OUTBOUND",
        createdAt: { lt: reply.createdAt },
      },
      orderBy: { createdAt: "desc" },
      select: { body: true, createdAt: true },
    });
    if (!offer) return null;
    // A hora dita antes da oferta tambem e escolha: "tem as 9h?", "tenho as
    // 9h, 12h30 ou 15h30", "sim, marca" (bateria de 2026-12-25).
    const asked = offer.createdAt
      ? await this.prisma.message.findFirst({
          where: {
            tenantId: context.tenantId,
            conversationId: context.conversationId,
            direction: "INBOUND",
            createdAt: { lt: offer.createdAt },
          },
          orderBy: { createdAt: "desc" },
          select: { body: true },
        })
      : null;
    return {
      offer: offer.body,
      reply: (await this.latestInboundText(context)) ?? reply.body,
      asked: asked?.body,
    };
  }

  /**
   * O que a cliente disse desde a ultima resposta, com todos os baloes, ou
   * nulo quando nao da para ler.
   */
  private async latestInboundText(
    context: Pick<ToolExecutionContext, "conversationId" | "tenantId">,
  ): Promise<string | null> {
    try {
      if (typeof this.prisma.message?.findMany === "function") {
        const recent = await this.prisma.message.findMany({
          where: {
            tenantId: context.tenantId,
            conversationId: context.conversationId,
          },
          orderBy: { createdAt: "desc" },
          take: 10,
          select: { body: true, direction: true },
        });
        const reply = recent.findIndex((item) => item.direction === "OUTBOUND");
        const bubbles = reply === -1 ? recent : recent.slice(0, reply);
        if (bubbles.length > 0) {
          return bubbles
            .map((item) => item.body)
            .reverse()
            .join("\n");
        }
      }
      const message = await this.prisma.message.findFirst({
        where: {
          tenantId: context.tenantId,
          conversationId: context.conversationId,
          direction: "INBOUND",
        },
        orderBy: { createdAt: "desc" },
        select: { body: true },
      });
      return message?.body ?? null;
    } catch {
      return null;
    }
  }

  private async prepareSchedule(
    args: {
      serviceId?: string | null;
      serviceIds?: string[];
      date: string;
      startTime: string;
      customerName?: string;
      customerId?: string | null;
    },
    context: ToolExecutionContext,
  ) {
    const request = await this.requestMismatch(
      args.date,
      args.startTime,
      context,
    );
    if (request) return request;
    // Trava de codigo, nao so de prompt (validacao de 2026-10-11): com mais de
    // um horario oferecido, "pode ser" nao escolhe nenhum. A IA precisa
    // perguntar qual, em vez de preparar um horario que a cliente nao disse.
    const choice = await this.slotChoiceInConversation(context);
    if (
      choice &&
      slotChoiceIsAmbiguous(
        choice.offer,
        choice.reply,
        args.startTime,
        choice.asked,
      )
    ) {
      return {
        ok: false as const,
        code: "SLOT_CHOICE_REQUIRED",
        error:
          "A cliente nao disse qual dos horarios oferecidos prefere. Pergunte qual deles ela quer, repetindo as opcoes, antes de preparar o agendamento.",
      };
    }

    const paidResult = await this.resolveScheduleServices({
      conversationId: context.conversationId,
      serviceId: args.serviceId,
      serviceIds: args.serviceIds,
      date: args.date,
      startTime: args.startTime,
      context,
    });
    if (!paidResult.ok) return paidResult;
    const serviceResult = await this.withChosenReward(
      paidResult,
      context,
      args.date,
    );
    if (!serviceResult.ok) return serviceResult;
    const { reward } = serviceResult;

    const identity = await this.resolveScheduleCustomer(args, context);
    if ("ok" in identity) return identity;

    const otherService = await this.otherServiceBesidesReward(
      serviceResult,
      context,
    );
    if (otherService) return otherService;
    const unasked = await this.timeNobodySaid(args.startTime, context);
    if (unasked) return unasked;
    const change = await this.changeInsteadOfNew(context);
    if (change) {
      // Um horario so, com o mesmo servico: nao ha o que escolher. O modelo
      // local, recusado aqui, ia cancelar o horario dela (2026-12-27).
      const [only, ...others] = change.details.appointments;
      if (
        only &&
        others.length === 0 &&
        [...only.serviceIds].sort().join() ===
          [...serviceResult.serviceIds].sort().join()
      ) {
        return this.prepareReschedule(
          {
            appointmentId: only.id,
            date: args.date,
            startTime: args.startTime,
          },
          context,
        );
      }
      return change;
    }

    // Mesmo horario que ja esta segurado: nada a refazer. O rascunho guarda o
    // turno em que nasceu, entao o "sim" que veio depois dele continua valendo.
    const current = await this.getPendingAction(context.conversationId);
    if (
      current?.type === "schedule" &&
      current.date === args.date &&
      current.startTime === args.startTime &&
      (current.serviceIds ?? [current.serviceId]).join() ===
        serviceResult.serviceIds.join() &&
      (current.reward?.id ?? null) === (reward?.id ?? null) &&
      (current.customerId ?? null) === (identity.customerId ?? null) &&
      this.holdIsAlive(current.holdExpiresAt)
    ) {
      const confirmed = await this.alreadyConfirmed(current, context);
      if (confirmed) return confirmed;
      return {
        requiresConfirmation: true,
        alreadyPrepared: true,
        day: dayLabel(args.date),
        pendingAction: current,
        customerIdentity: identity,
        hold: { id: current.holdId, expiresAt: current.holdExpiresAt },
      };
    }

    // "manicure dia 4 e pedicure dia 5": o segundo rascunho apagava o primeiro,
    // e a cliente ouvia que os dois estavam marcados (2026-12-27).
    if (
      current?.type === "schedule" &&
      current.preparedInTurnId === context.turnId &&
      current.date !== args.date &&
      (current.serviceIds ?? [current.serviceId]).join() !==
        serviceResult.serviceIds.join()
    ) {
      return {
        ok: false as const,
        code: "ONE_BOOKING_AT_A_TIME",
        error: `Ja ha um horario preparado nesta mensagem, em ${dayLabel(current.date)} as ${current.startTime}. Sao dois agendamentos, um de cada vez: pergunte agora so se pode marcar esse primeiro, e diga que o outro voce marca logo em seguida.`,
      };
    }

    // "Posso marcar manicure?", "sim, a pedicure também": o rascunho da
    // manicure era trocado pelo da pedicure sem nunca ser gravado.
    const reply = (await this.latestInboundText(context)) ?? "";
    if (
      current?.type === "schedule" &&
      current.preparedInTurnId !== context.turnId &&
      this.holdIsAlive(current.holdExpiresAt) &&
      isClearConfirmation(reply) &&
      /\btamb[ée]m\b/iu.test(reply)
    ) {
      return {
        ok: false as const,
        code: "CONFIRM_FIRST",
        error: `A cliente aceitou o que ja estava preparado, em ${dayLabel(current.date)} as ${current.startTime}. Chame create_appointment com action=confirm agora; so depois prepare o outro.`,
      };
    }

    // Propor ja segura o horario (Goal008): entre a proposta e o "pode
    // confirmar" da cliente existe uma conversa inteira, e sem hold esse
    // intervalo e exatamente onde o horario some.
    const proposal = {
      serviceIds: serviceResult.serviceIds,
      date: args.date,
      startTime: args.startTime,
      customerId: identity.customerId ?? identity.proposedCustomerId,
    };
    const hold = await this.holdReplacingOwn(proposal, current, context);

    const pending: PendingAction = {
      type: "schedule",
      serviceId: serviceResult.serviceIds[0],
      serviceIds: serviceResult.serviceIds,
      services: serviceResult.services,
      date: args.date,
      startTime: args.startTime,
      endTime: addMinutesToTime(
        args.startTime,
        serviceResult.totalDurationMinutes,
      ),
      totalDurationMinutes: serviceResult.totalDurationMinutes,
      totalPrice: serviceResult.totalPrice,
      totalPriceType: serviceResult.totalPriceType,
      customerName: customerNameFor(args.customerName, context.customerName),
      customerPhone: context.phone,
      customerId: identity.customerId,
      proposedCustomerId: identity.proposedCustomerId,
      holdId: hold.id,
      holdExpiresAt: hold.expiresAt,
      reward,
      idempotencyKey: context.idempotencyKey,
      preparedInTurnId: context.turnId,
    };
    await this.setPendingAction(context, pending);
    return {
      requiresConfirmation: true,
      day: dayLabel(args.date),
      pendingAction: pending,
      ...(reward ? { reward: rewardNotice(reward) } : {}),
      customerIdentity: identity,
      hold: { id: hold.id, expiresAt: hold.expiresAt },
    };
  }

  /**
   * Segura o horario; se quem ocupa a vaga e a propria reserva anterior desta
   * conversa (trocar 9h por 9h30), ela sai e a nova e tentada uma vez.
   */
  private async holdReplacingOwn(
    proposal: Parameters<AssistantToolRegistry["holdProposedSlot"]>[0],
    current: PendingAction | null,
    context: ToolExecutionContext,
  ): Promise<SchedulingHold> {
    try {
      return await this.holdProposedSlot(proposal, context);
    } catch (error) {
      if (
        error instanceof InfrastructureError ||
        !current ||
        pendingActionHoldIds(current).length === 0
      ) {
        throw error;
      }
      await this.releasePendingHolds(context, current);
      return this.holdProposedSlot(proposal, context);
    }
  }

  /**
   * O modelo preparou de novo o que a cliente acabou de aceitar. Sem esta
   * recusa ele perguntava "posso?" outra vez, e o horario nao mudava.
   */
  private async alreadyConfirmed(
    current: Extract<PendingAction, { type: "schedule" | "reschedule" }>,
    context: ToolExecutionContext,
  ) {
    if (current.preparedInTurnId === context.turnId) return null;
    const reply = await this.latestInboundText(context);
    if (
      !reply ||
      !(isClearConfirmation(reply) || saysOnlyTime(reply, current.startTime))
    ) {
      return null;
    }
    return {
      ok: false as const,
      code: "ALREADY_CONFIRMED_BY_CUSTOMER",
      error:
        "Isto ja estava preparado e a cliente acabou de aceitar. Nao prepare nem pergunte de novo: chame a mesma tool com action=confirm agora.",
    };
  }

  /**
   * O rascunho gravado nao e o que a cliente aceitou. Na bateria de 2026-12-25
   * a IA perguntou "posso confirmar pe e mao no sabado as 12h30?" sem preparar;
   * o "sim" gravou o rascunho antigo, manicure na sexta as 10h.
   */
  private async draftMismatch(
    args: { date?: string; startTime?: string },
    context: ToolExecutionContext,
  ) {
    const pending = await this.getPendingAction(context.conversationId);
    if (pending?.type !== "schedule" && pending?.type !== "reschedule") {
      return null;
    }
    const choice = await this.slotChoiceInConversation(context);
    const asked = timesIn(choice?.offer ?? "");
    // Quem decide e a conversa, nao os argumentos: a IA ofereceu este dia e
    // esta hora, e a cliente aceitou. O modelo as vezes repete outra data.
    const today = localDateOf(
      this.now().toISOString(),
      context.businessContext.timezone,
    );
    // "pode marcar às 11h30 então" sobre um rascunho das 11h e escolha nova,
    // nao confirmacao: gravava as 11h (evals de 2026-12-25).
    const wanted = timeSaid(choice?.reply ?? "");
    const wantedDay = weekdaySaid(choice?.reply ?? "");
    const wantedDate = dayOfMonthSaid(choice?.reply ?? "");
    const wantedFull = writtenDate(choice?.reply ?? "", today);
    const choseAnother =
      (wanted !== null && wanted !== pending.startTime) ||
      (wantedDay !== null && wantedDay !== weekdayIndexOf(pending.date)) ||
      (wantedFull !== null && wantedFull !== pending.date) ||
      (wantedDate !== null && wantedDate !== Number(pending.date.slice(8)));
    if (
      choice &&
      !choseAnother &&
      asked.has(pending.startTime) &&
      mentionsDate(choice.offer, pending.date, today) &&
      (saysOnlyTime(choice.reply, pending.startTime) ||
        (asked.size === 1 && isClearConfirmation(choice.reply)))
    ) {
      return null;
    }
    // "Às 10h no sábado fica ótimo para pé e mão. Posso confirmar?" com o
    // rascunho antigo de manicure na sexta, também às 10h: a hora batia e o
    // agendamento errado foi gravado (rodada 21, 2026-12-25).
    const otherDay =
      choice !== null &&
      namesAnyDay(choice.offer) &&
      !mentionsDate(choice.offer, pending.date, today);
    const otherService =
      choice !== null &&
      pending.type === "schedule" &&
      (await this.namesOtherService(choice.offer, pending.services, context));
    const other =
      choseAnother ||
      otherDay ||
      otherService ||
      (args.date && args.date !== pending.date) ||
      (args.startTime && args.startTime !== pending.startTime) ||
      (asked.size > 0 && !asked.has(pending.startTime));
    if (!other) return null;
    return {
      ok: false as const,
      code: "DRAFT_DOES_NOT_MATCH",
      error: `O que esta preparado e ${dayLabel(pending.date)} as ${pending.startTime}, e nao foi isso que a cliente aceitou. Nada foi gravado. Chame a mesma tool com action=prepare com o servico, o dia e a hora que ela aceitou, e pergunte uma vez se pode.`,
    };
  }

  /** A oferta cita servico do catalogo, e nenhum e o que esta preparado. */
  private async namesOtherService(
    offer: string,
    prepared: ServiceSummary[] | undefined,
    context: ToolExecutionContext,
  ): Promise<boolean> {
    if (!prepared?.length) return false;
    const names = await this.serviceNames(context).catch(() => []);
    const text = ` ${foldText(offer).replace(/[^\p{L}\d ]/gu, " ")} `;
    const cited = names.filter((name) => text.includes(` ${foldText(name)} `));
    return (
      cited.length > 0 &&
      !prepared.some((service) =>
        cited.some((name) => foldText(name) === foldText(service.name)),
      )
    );
  }

  /** Nomes do catalogo ativo, para conferir o que a IA diz que faz. */
  async serviceNames(
    context: Pick<ToolExecutionContext, "tenantId" | "userId" | "requestId">,
  ): Promise<string[]> {
    const services = await this.scheduling.listActiveServices({
      tenantId: context.tenantId,
      userId: context.userId,
      requestId: context.requestId,
    });
    return services.map((service) => service.name);
  }

  /**
   * "Sim, mas troca pra pe e mao": muda o servico, a hora combinada continua.
   * Sem isso a IA oferecia 9h, 13h e 16h30 a quem tinha pedido 14h (G25,
   * 2026-12-27).
   */
  private async keptTime(
    date: string | undefined,
    period: string | undefined,
    context: ToolExecutionContext,
  ): Promise<string | undefined> {
    if (period) return undefined;
    const pending = await this.getPendingAction(context.conversationId);
    if (pending?.type !== "schedule") return undefined;
    if (date && date !== pending.date) return undefined;
    const reply = (await this.latestInboundText(context)) ?? "";
    return swapsChoice(reply) ? pending.startTime : undefined;
  }

  /**
   * `otherServiceAsked` com premio no meio. A cliente pode citar o servico do
   * premio ("quero cilios e usar minha hidratacao") ou nao ("quero usar meu
   * premio"): vale se o pedido bate com ele ou sem ele. Olhando so os pagos, a
   * primeira frase recusava toda tentativa, ate a conversa cair para a
   * profissional (simulacao de 2026-12-29).
   */
  private async otherServiceBesidesReward(
    result: { services: ServiceSummary[]; reward: ChosenReward | null },
    context: ToolExecutionContext,
  ) {
    const all = await this.otherServiceAsked(result.services, context);
    const serviceId = result.reward?.serviceId;
    if (!all || !serviceId) return all;
    return this.otherServiceAsked(
      result.services.filter((service) => service.id !== serviceId),
      context,
    );
  }

  /** Servico diferente do que a cliente pediu, ver `serviceMismatch`. */
  private async otherServiceAsked(
    services: ServiceSummary[],
    context: ToolExecutionContext,
  ) {
    if (typeof this.prisma.message?.findMany !== "function") return null;
    const recent = await this.prisma.message.findMany({
      where: {
        tenantId: context.tenantId,
        conversationId: context.conversationId,
        direction: "INBOUND",
      },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { body: true, direction: true },
    });
    const catalog = (
      await this.scheduling.listActiveServices(schedulingContext(context))
    ).map((service) => service.name);
    const requested = services.map((service) => service.name);
    const latest = recent.find((message) => message.direction !== "OUTBOUND");
    // Vale para o pedido inteiro, nao so para a ultima mensagem: no "sim, pode
    // marcar os dois" a manicure ja marcada entrava de novo no segundo dia.
    if (
      requested.length > 1 &&
      recent.some((message) => saysTwoDays(message.body))
    ) {
      return {
        ok: false as const,
        code: "SEPARATE_DAYS",
        error: `A cliente quer ${requested.join(" e ")} em dias diferentes. Sao dois agendamentos, um servico em cada: consulte e prepare so o que ainda nao foi marcado, comecando pelo primeiro, no dia que ela disse para ele. Se sobrar outro, diga que marca logo em seguida.`,
      };
    }
    // "sim, a pedicure também": o assunto agora e a pedicure.
    const mentioned =
      latest && !/\bn[ãa]o\b/iu.test(latest.body)
        ? catalog.filter((name) => namedService(latest.body, [name]) !== null)
        : [];
    const now = mentioned.length === 1 ? mentioned[0] : null;
    if (now && !requested.includes(now)) {
      return {
        ok: false as const,
        code: "SERVICE_MISMATCH",
        error: `A cliente acabou de pedir ${now}, e voce usou ${requested.join(" e ")}. Use o serviceId de ${now} (veja list_services), no dia que ela disse para esse servico.`,
      };
    }
    const asked = serviceMismatch(
      recent
        .filter((message) => message.direction !== "OUTBOUND")
        .map((message) => message.body),
      requested,
      catalog,
    );
    if (!asked) return null;
    return {
      ok: false as const,
      code: "SERVICE_MISMATCH",
      error: `A cliente pediu ${asked.join(" e ")}, e voce usou ${requested.join(" e ")}. Use o serviceId de ${asked.join(" e ")} (veja list_services) e refaca a consulta. Se ela quer outra combinacao, pergunte antes.`,
    };
  }

  /**
   * O que a cliente acabou de dizer desmente o que a IA vai preparar. Dois
   * erros da bateria de 2026-12-25: "sesta as 2 da trde" preparado para a
   * terca, e "pra mim e pra minha filha juntas" virou um horario so.
   */
  private async requestMismatch(
    date: string,
    startTime: string,
    context: ToolExecutionContext,
  ) {
    const reply = await this.latestInboundText(context);
    if (!reply) return null;
    // "me passa para sexta 10h?" virou "posso remarcar para as 9h?" sem
    // explicacao (rodada 16, 2026-12-25).
    const asked = timeSaid(reply);
    if (asked !== null && asked !== startTime) {
      return {
        ok: false as const,
        code: "TIME_MISMATCH",
        error: `A cliente pediu ${asked}, nao ${startTime}. Consulte get_availability nesse dia com preferredTime ${asked}. Se estiver livre, prepare essa hora; se nao, diga que ${asked} nao tem e ofereca as que voltarem, sem preparar nenhuma.`,
      };
    }
    const said = weekdaySaid(reply);
    const today = localDateOf(
      this.now().toISOString(),
      context.businessContext.timezone,
    );
    const written = writtenDate(reply, today);
    if (written && written >= today) {
      // "sexta 02/01", e 02/01 e sabado: marcar qualquer um seria adivinhar.
      const beside = weekdayBesideDate(reply);
      if (beside !== null && beside !== weekdayIndexOf(written)) {
        return {
          ok: false as const,
          code: "DATE_CONFLICT",
          error: `O dia da semana e a data que a cliente disse nao batem: ${dayLabel(written)} e o que a data diz. Nao prepare nada ainda; diga isso e pergunte se ela quer ${dayLabel(written)} ou ${dayLabel(this.nextDateOn(beside, context))}.`,
        };
      }
      if (date !== written) {
        return {
          ok: false as const,
          code: "DATE_MISMATCH",
          error: `A cliente pediu ${dayLabel(written)}, e ${date} e outro dia. Consulte get_availability em ${written} e so entao prepare. Se esse dia estiver cheio, diga isso e ofereca outro, sem preparar.`,
        };
      }
    }
    // "me passa pra sexta", sobre um horario proposto para o dia 28, e a sexta
    // daquela semana, nao a desta (2026-12-27).
    const pending = await this.getPendingAction(context.conversationId);
    if (
      said !== null &&
      pending?.type === "schedule" &&
      asksToReschedule(reply)
    ) {
      const near = addDays(pending.date, said - weekdayIndexOf(pending.date));
      if (near >= today && near !== date) {
        return {
          ok: false as const,
          code: "WEEKDAY_MISMATCH",
          error: `Voces falavam de ${dayLabel(pending.date)}, e a cliente quer passar para ${dayLabel(near)}, da mesma semana, nao ${dayLabel(date)}. Consulte get_availability em ${near} e so entao prepare.`,
        };
      }
    }
    if (said !== null && said !== weekdayIndexOf(date)) {
      return {
        ok: false as const,
        code: "WEEKDAY_MISMATCH",
        error: `A cliente pediu outro dia: ${date} e ${dayLabel(date)}, e o dia que ela disse e ${dayLabel(this.nextDateOn(said, context))}. Consulte get_availability nessa data e so entao prepare.`,
      };
    }
    const dayOfMonth = written ? null : dayOfMonthSaid(reply);
    if (dayOfMonth !== null && dayOfMonth !== Number(date.slice(8))) {
      return {
        ok: false as const,
        code: "DATE_MISMATCH",
        error: `A cliente disse dia ${dayOfMonth}, e ${date} e ${dayLabel(date)}. Consulte get_availability no dia ${dayOfMonth} (veja o calendario) e so entao prepare.`,
      };
    }
    const skippedTo = dateAfterSkipping(reply, today);
    if (skippedTo && skippedTo !== date) {
      return {
        ok: false as const,
        code: "DATE_MISMATCH",
        error: `A cliente quer ${dayLabel(skippedTo)}, nao ${dayLabel(date)}. Use os horarios de get_availability em ${skippedTo}; so passe para outro dia se esse estiver cheio, dizendo isso a ela.`,
      };
    }
    const unsaidDate = await this.dateNobodySaid(date, reply, context);
    if (unsaidDate) return unsaidDate;
    if (mentionsTwoPeople(reply)) {
      return {
        ok: false as const,
        code: "ONE_PERSON_AT_A_TIME",
        error:
          "A cliente quer horario para duas pessoas, e a agenda atende uma por vez. Nao prepare ainda. Diga que atende uma de cada vez e ofereca dois horarios seguidos no mesmo dia, um para cada pessoa; quando ela aceitar, prepare e confirme um de cada vez.",
      };
    }
    return null;
  }

  /**
   * Hora que ninguem disse: nem a cliente, nem uma oferta anterior. A IA
   * trocou o servico e o dia e escolheu 9h por conta propria (bateria de
   * 2026-12-25). Na duvida (qualquer numero ou "o mais cedo"), segue.
   */
  private async timeNobodySaid(
    startTime: string,
    context: ToolExecutionContext,
  ) {
    const reply = foldText((await this.latestInboundText(context)) ?? "");
    if (
      !reply ||
      /\d|cedo|tarde|noite|manha|meio dia|primeir|ultim|qualquer|tanto faz|agora|uma hora|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze/u.test(
        reply,
      ) ||
      typeof this.prisma.message?.findMany !== "function"
    ) {
      return null;
    }
    const recent = await this.prisma.message.findMany({
      where: {
        tenantId: context.tenantId,
        conversationId: context.conversationId,
      },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { body: true },
    });
    const hour = Number(startTime.slice(0, 2));
    const said = recent.some((message) =>
      [...message.body.matchAll(/(?<![\d/:])(\d{1,2})(?![\d/])/gu)].some(
        (match) => Number(match[1]) === hour || Number(match[1]) + 12 === hour,
      ),
    );
    if (said) return null;
    return {
      ok: false as const,
      code: "TIME_NOT_CHOSEN",
      error:
        "Ninguem disse esta hora: a cliente ainda nao escolheu horario. Consulte get_availability no dia que ela pediu, ofereca ate 3 horarios e espere ela escolher.",
    };
  }

  /**
   * Dia que nao apareceu na conversa. A cliente respondeu "10h" para a sexta e
   * a IA preparou o sabado (bateria de 2026-12-25).
   */
  private async dateNobodySaid(
    date: string,
    reply: string,
    context: ToolExecutionContext,
  ) {
    if (typeof this.prisma.message?.findMany !== "function") return null;
    if (
      /primeir|qualquer|mais cedo|tanto faz|o quanto antes/u.test(
        foldText(reply),
      )
    ) {
      return null;
    }
    const recent = await this.prisma.message.findMany({
      where: {
        tenantId: context.tenantId,
        conversationId: context.conversationId,
      },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { body: true },
    });
    const today = localDateOf(
      this.now().toISOString(),
      context.businessContext.timezone,
    );
    if (
      recent.length === 0 ||
      recent.some((message) =>
        mentionsDate(
          `${message.body} ${spelledOut(message.body)}`,
          date,
          today,
        ),
      )
    ) {
      return null;
    }
    const pending = await this.getPendingAction(context.conversationId);
    const open =
      pending && "date" in pending
        ? ` O que esta em confirmacao e ${dayLabel(pending.date)} as ${pending.startTime}: se a cliente aceitou, chame action=confirm.`
        : "";
    return {
      ok: false as const,
      code: "DATE_NOT_SAID",
      error: `Ninguem falou em ${dayLabel(date)} nesta conversa. Use o dia que a cliente pediu ou aceitou; na duvida, pergunte.${open}`,
    };
  }

  /**
   * "Da pra passar pra sexta?" sobre um horario ja marcado e remarcacao. A IA
   * criou outro agendamento e deixou os dois na agenda (bateria de
   * 2026-12-25).
   */
  private async changeInsteadOfNew(context: ToolExecutionContext) {
    if (typeof this.prisma.message?.findMany !== "function") return null;
    const recent = await this.prisma.message.findMany({
      where: {
        tenantId: context.tenantId,
        conversationId: context.conversationId,
      },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { body: true, direction: true },
    });
    // Do pedido mais recente para tras, ate a ultima vez que algo foi gravado.
    let wantsChange = false;
    for (const message of recent) {
      if (message.direction === "OUTBOUND") {
        if (RECORDED_REPLY.test(message.body)) break;
        continue;
      }
      if (asksToReschedule(message.body)) wantsChange = true;
    }
    if (!wantsChange) return null;
    const appointments = await this.scheduling.findFutureAppointmentsForPhone(
      context.phone,
      context.businessContext,
      schedulingContext(context),
      { includeDependents: true },
    );
    if (appointments.length === 0) return null;
    return {
      ok: false as const,
      code: "USE_RESCHEDULE",
      error:
        "A cliente quer mudar um agendamento que ja existe, nao marcar outro. Use reschedule_appointment com action=prepare, com o appointmentId de details.appointments, a data e a hora novas.",
      details: {
        appointments: appointments.map((item) => this.presentAppointment(item)),
      },
    };
  }

  /** Pediu para mudar, e em nenhum momento para cancelar. */
  private async wantsChangeNotCancel(
    context: ToolExecutionContext,
  ): Promise<boolean> {
    if (typeof this.prisma.message?.findMany !== "function") return false;
    const recent = await this.prisma.message.findMany({
      where: {
        tenantId: context.tenantId,
        conversationId: context.conversationId,
      },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { body: true, direction: true },
    });
    for (const message of recent) {
      if (message.direction === "OUTBOUND") {
        if (RECORDED_REPLY.test(message.body)) return false;
        continue;
      }
      if (asksToCancel(message.body)) return false;
      if (asksToReschedule(message.body)) return true;
    }
    return false;
  }

  /**
   * Cancelar não tem volta: sem nenhuma mensagem da cliente que fale nisso, o
   * modelo preparou por engano e um "sim" sobre outra coisa cancelaria o
   * horário dela (G08, 2026-12-27).
   */
  private async cancelNotRequested(
    context: ToolExecutionContext,
  ): Promise<boolean> {
    if (typeof this.prisma.message?.findMany !== "function") return false;
    const recent = await this.prisma.message.findMany({
      where: {
        tenantId: context.tenantId,
        conversationId: context.conversationId,
        direction: "INBOUND",
      },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { body: true },
    });
    return (
      recent.length > 0 &&
      // Sem texto (áudio não transcrito) não dá para dizer que ela não pediu.
      recent.every((message) => message.body?.trim()) &&
      !recent.some((message) => mayWantToCancel(message.body))
    );
  }

  /** A última mensagem só perguntou: nada é gravado antes de um sim. */
  private async questionPending(context: ToolExecutionContext) {
    const reply = await this.latestInboundText(context);
    if (!reply || !onlyAsks(reply)) return null;
    if (!(await this.getPendingAction(context.conversationId))) return null;
    return {
      ok: false as const,
      code: "CONFIRMATION_NOT_CLEAR",
      error:
        "A cliente fez uma pergunta e ainda nao confirmou. Nada foi gravado. Responda a pergunta dela e, na mesma mensagem, pergunte de novo se pode confirmar.",
    };
  }

  private nextDateOn(weekday: number, context: ToolExecutionContext): string {
    const today = localDateOf(
      this.now().toISOString(),
      context.businessContext.timezone,
    );
    const ahead = (weekday - weekdayIndexOf(today) + 7) % 7;
    return addDays(today, ahead);
  }

  /**
   * Segura o horario proposto, sem transformar a proposta em confirmacao.
   *
   * Toda agenda tem hold agora: uma falha ao criar o hold e informacao real
   * sobre a agenda — igual a "o horario nao esta livre" — entao propaga para
   * o caminho normal de erro da tool em vez de virar proposta sem reserva.
   */
  private async holdProposedSlot(
    input: {
      serviceIds: string[];
      date: string;
      startTime: string;
      customerId?: string | null;
    },
    context: ToolExecutionContext,
  ): Promise<SchedulingHold> {
    return this.scheduling.createHold(
      {
        serviceIds: input.serviceIds,
        date: input.date,
        startTime: input.startTime,
        customerId: input.customerId ?? null,
        // Contato ainda nao resolvido para uma pessoa: referencia livre,
        // nunca fusao de identidade por telefone (D-005).
        contactRef: input.customerId ? null : context.phone,
      },
      schedulingContext(context),
      `${context.idempotencyKey}:hold`,
    );
  }

  /**
   * Antecedencia minima do cliente (Goal073): recusa cancelar/remarcar fora
   * do prazo **antes** de gravar pendencia ou criar hold — nunca depois.
   *
   * Le a configuracao vigente a cada chamada (nunca cacheia entre turnos: a
   * configuracao pode mudar a qualquer momento) e compara com o horario ATUAL
   * do atendimento, no fuso do negocio. `minNoticeMinutes <= 0` (o default)
   * nao restringe nada, no mesmo padrao do Scheduling.
   */
  private async assertCustomerChangePolicy(
    appointment: SchedulingAppointment,
    context: ToolExecutionContext,
  ): Promise<
    { ok: true } | { ok: false; code: string; error: string; details: unknown }
  > {
    const policy = await this.scheduling.getCustomerChangePolicy(
      schedulingContext(context),
    );
    if (policy.minNoticeMinutes <= 0) return { ok: true };
    const startAt = instantFromZonedDateTime(
      appointment.date,
      appointment.startTime,
      context.businessContext.timezone,
    );
    const noticeMinutes = (startAt.getTime() - this.now().getTime()) / 60_000;
    if (noticeMinutes >= policy.minNoticeMinutes) return { ok: true };
    return outsidePolicyFailure(policy.minNoticeMinutes);
  }

  /**
   * Para quem é o atendimento.
   *
   * `customerId` escolhido pela conversa vence. Sem escolha, a última pessoa
   * agendada pelo contato (`lastScheduledCustomerId`), quando é um dependente
   * confirmado do número, propõe esse dependente (Goal142, Goal146): a IA
   * pergunta se é para ela de novo. Senão, os candidatos do **telefone** decidem o que
   * perguntar: vários exigem seleção explícita antes de seguir; um vira
   * proposta a confirmar; nenhum significa cadastro novo, que só nasce na
   * confirmação do agendamento. Os dependentes vão em `candidates` nos três
   * casos, para a conversa trocar de pessoa.
   */
  private async resolveScheduleCustomer(
    args: { customerId?: string | null },
    context: ToolExecutionContext,
  ): Promise<
    | {
        customerId: string | null;
        proposedCustomerId: string | null;
        candidates: CustomerCandidate[];
        requiresConfirmation?: true;
        reason?: typeof LAST_BOOKED_FOR_DEPENDENT;
      }
    | {
        ok: false;
        code: string;
        error: string;
        details: { candidates: CustomerCandidate[] };
      }
  > {
    const { phoneCandidates, dependents, candidates } =
      await this.customerCandidates(context);

    if (args.customerId) {
      if (!isCandidateOfNumber(candidates, args.customerId)) {
        return customerNotOfThisNumber(candidates);
      }
      return {
        customerId: args.customerId,
        proposedCustomerId: null,
        candidates,
      };
    }
    // Só lê a última pessoa agendada quando há dependente: número sem
    // dependente segue exatamente o caminho de antes.
    if (dependents.length > 0) {
      const lastScheduledCustomerId =
        await this.lastScheduledCustomerId(context);
      const lastBookedFor = dependents.find(
        (dependent) => dependent.id === lastScheduledCustomerId,
      );
      if (lastBookedFor) {
        return {
          customerId: null,
          proposedCustomerId: lastBookedFor.id,
          candidates,
          requiresConfirmation: true,
          reason: LAST_BOOKED_FOR_DEPENDENT,
        };
      }
    }
    if (phoneCandidates.length > 1) {
      return {
        ok: false,
        code: "CUSTOMER_IDENTITY_AMBIGUOUS",
        error:
          "Esse numero tem mais de uma pessoa cadastrada. Pergunte para quem e o atendimento e reenvie prepare com customerId.",
        details: { candidates },
      };
    }
    if (phoneCandidates.length === 1) {
      // Proposta, não certeza: a pessoa ainda precisa confirmar que é ela.
      return {
        customerId: null,
        proposedCustomerId: phoneCandidates[0].id,
        candidates,
      };
    }
    return { customerId: null, proposedCustomerId: null, candidates };
  }

  private async confirmSchedule(context: ToolExecutionContext) {
    const draft = await this.draftReadyForEffect(
      "schedule",
      context,
      // Validacao de 2026-10-11: a IA perguntou "Posso confirmar?" sem ter
      // preparado, a confirmacao foi recusada e ela respondeu "tive um
      // probleminha, vou refazer" sem refazer nada.
      "Nao ha agendamento pendente para confirmar. Antes de qualquer coisa chame list_customer_appointments: se esse horario ja esta agendado, ele ja foi confirmado antes, nao marque de novo e responda a mensagem atual da cliente como assunto novo. So se a cliente acabou de escolher um horario que nao esta agendado, chame create_appointment com action=prepare e pergunte em uma frase curta, por exemplo: Só confirmando: posso marcar design de sobrancelha na sexta (16/10) às 18h? Nao diga que teve problema nem que vai refazer.",
    );
    if (!draft.ok) return draft;
    const pending = draft.pending;

    const serviceResult = await this.resolveScheduleServices({
      conversationId: context.conversationId,
      serviceId: pending.serviceId,
      serviceIds: pending.serviceIds,
      date: pending.date,
      startTime: pending.startTime,
      context,
    });
    if (!serviceResult.ok) return serviceResult;

    // A confirmação do agendamento é também a confirmação de para quem ele é:
    // o candidato único proposto no `prepare` só vira a pessoa do agendamento
    // aqui, depois de a cliente confirmar. Sem pessoa resolvida, o cadastro
    // nasce no Scheduling dentro da transação de confirmação.
    const resolvedCustomerId =
      pending.customerId ?? pending.proposedCustomerId ?? null;
    let appointment;
    try {
      appointment = await this.scheduling.createAppointment(
        {
          serviceId: serviceResult.serviceIds[0],
          serviceIds: serviceResult.serviceIds,
          date: pending.date,
          startTime: pending.startTime,
          customerId: resolvedCustomerId,
          customerName: resolvedCustomerId ? null : pending.customerName,
          customerPhone: resolvedCustomerId ? null : pending.customerPhone,
          comments: buildAppointmentComment(serviceResult.services),
          holdId: pending.holdId ?? null,
        },
        schedulingContext(context),
        pending.idempotencyKey || context.idempotencyKey,
      );
    } catch (error) {
      if (!isHoldExpired(error)) throw error;
      // Hold vencido nao vira confirmacao silenciosa: a IA consulta de novo
      // e volta com alternativas. O rascunho perde a reserva mas permanece,
      // porque a conversa continua sendo sobre o mesmo agendamento.
      return this.holdExpiredAlternatives(
        serviceResult.serviceIds,
        pending.date,
        context,
        { ...pending, holdId: null, holdExpiresAt: null },
      );
    }

    await this.recordScheduledCustomer(context, appointment.customerId);
    await this.clearPendingAction(context);
    const presented = this.presentAppointment(appointment);
    if (!pending.reward) return { appointment: presented };
    const reserved = await this.reserveReward(
      pending.reward,
      appointment.id,
      context,
    );
    if (!reserved) {
      // O horario esta gravado; so o premio nao entrou. A cliente nao pode
      // ouvir que ele esta garantido.
      return {
        appointment: presented,
        reward: {
          name: pending.reward.name,
          reserved: false,
          instruction:
            "O horario foi marcado, mas o premio nao ficou reservado. Diga isso e chame ask_owner para a profissional confirmar o premio.",
        },
      };
    }
    return {
      appointment: { ...presented, totalPrice: pending.totalPrice ?? null },
      reward: { ...rewardNotice(pending.reward), reserved: true },
    };
  }

  // --- Cartao fidelidade (D-247) --------------------------------------------

  /** Cartoes de quem escreve; negocio sem Fidelidade devolve vazio. */
  async loyaltyOf(
    context: Pick<
      ToolExecutionContext,
      "phone" | "requestId" | "tenantId" | "userId"
    >,
  ): Promise<ConversationLoyalty[]> {
    return (
      (await this.scheduling.loyaltyByPhone?.(context.phone, {
        tenantId: context.tenantId,
        userId: context.userId,
        requestId: context.requestId,
      })) ?? []
    );
  }

  /** O numero de quem escreve esta no cadastro (D-282). */
  async isRegistered(
    context: Pick<
      ToolExecutionContext,
      "phone" | "requestId" | "tenantId" | "userId"
    >,
  ): Promise<boolean> {
    const people = await this.scheduling.findCustomerCandidatesByPhone(
      context.phone,
      {
        tenantId: context.tenantId,
        userId: context.userId,
        requestId: context.requestId,
      },
    );
    return people.length > 0;
  }

  /** Costume e proximo horario de quem escreve (D-281). */
  async historyOf(
    context: Pick<
      ToolExecutionContext,
      "phone" | "requestId" | "tenantId" | "userId"
    >,
  ): Promise<CustomerHistory[]> {
    return (
      (await this.scheduling.customerHistoryByPhone?.(context.phone, {
        tenantId: context.tenantId,
        userId: context.userId,
        requestId: context.requestId,
      })) ?? []
    );
  }

  /** Retrospectiva de quem escreve, so quando ela pede (D-267). */
  async recapOf(
    context: Pick<
      ToolExecutionContext,
      "phone" | "requestId" | "tenantId" | "userId"
    >,
  ): Promise<ConversationRecap | null> {
    return (
      (await this.scheduling.recapByPhone?.(context.phone, {
        tenantId: context.tenantId,
        userId: context.userId,
        requestId: context.requestId,
      })) ?? null
    );
  }

  /**
   * Link pessoal da primeira dona de cartao deste numero; de quem pediu a
   * retrospectiva, o da pessoa que a tem ou, sem ela, o da pagina dela.
   */
  async customerAreaUrl(
    context: Pick<
      ToolExecutionContext,
      "loyalty" | "requestId" | "tenantId" | "userId"
    > & { recap?: ConversationRecap | null },
  ): Promise<string | null> {
    const customerId =
      context.recap?.customerId ??
      context.recap?.areaCustomerId ??
      context.loyalty?.find((item) => item.participates)?.customerId;
    if (!customerId || !this.scheduling.customerAreaCode) return null;
    return customerAreaUrl(
      await this.scheduling.customerAreaCode(customerId, {
        tenantId: context.tenantId,
        userId: context.userId,
        requestId: context.requestId,
      }),
    );
  }

  // --- Indique e ganhe (D-249) ----------------------------------------------

  /**
   * A indicacao de quem escreve. O convite e "a Maria me indicou" sao
   * registrados aqui, antes do modelo: ele ja recebe a situacao pronta.
   */
  async referralOf(
    context: Pick<
      ToolExecutionContext,
      "customerName" | "phone" | "requestId" | "tenantId" | "userId"
    >,
    text: string,
  ): Promise<ConversationReferral | null> {
    if (!this.scheduling.referralByPhone) return null;
    const { phone } = context;
    const caller = {
      tenantId: context.tenantId,
      userId: context.userId,
      requestId: context.requestId,
    };
    const register = async (
      claim: Pick<ReferralRegistration, "code" | "referredBy">,
    ) =>
      (
        await this.scheduling.registerReferral?.(
          { phone, name: context.customerName ?? null, ...claim },
          caller,
        )
      )?.referral ?? null;
    const invite = inviteCodeIn(text);
    if (invite) {
      const found = await register({ code: invite });
      return found?.status === "CONFIRMED"
        ? { ...found, now: "CONFIRMED" }
        : found;
    }
    let referral = await this.scheduling.referralByPhone(phone, caller);
    if (!referral) return null;
    const open = () =>
      referral?.status === "ELIGIBLE" || referral?.status === "PENDING";
    if (!open()) return referral;
    // O nome antes do codigo: "a Maria me indicou, 4821" precisa dos dois.
    const referredBy =
      referral.status === "ELIGIBLE" ? referrerNameIn(text) : null;
    if (referredBy) referral = (await register({ referredBy })) ?? referral;
    for (const code of shareCodesIn(text)) {
      const found = await register({ code });
      if (found?.status === "CONFIRMED") return { ...found, now: "CONFIRMED" };
    }
    if (speaksOfCode(text) && shareCodesIn(text).length > 0) {
      return { ...referral, now: "CODE_NOT_FOUND" };
    }
    if (referredBy && open()) return { ...referral, now: "CLAIMED" };
    return referral.status === "ELIGIBLE" && saysReferred(text)
      ? { ...referral, now: "UNNAMED" }
      : referral;
  }

  /** Convite de quem escreve, para mandar as amigas: o link e o codigo. */
  async referralInvite(
    context: Pick<
      ToolExecutionContext,
      "referral" | "requestId" | "tenantId" | "userId"
    >,
  ): Promise<{ url: string; shareCode: string } | null> {
    const inviterId = context.referral?.inviterId;
    if (!inviterId || !this.scheduling.referralInviteCodes) return null;
    const { code, shareCode } = await this.scheduling.referralInviteCodes(
      inviterId,
      {
        tenantId: context.tenantId,
        userId: context.userId,
        requestId: context.requestId,
      },
    );
    const url = referralInviteUrl(code);
    return url ? { url, shareCode } : null;
  }

  /** A trava e de codigo: so entra nome que ela escreveu, falando disso. */
  private async registerReferral(
    args: z.infer<typeof registerReferralSchema>,
    context: ToolExecutionContext,
  ) {
    const recent = await this.prisma.message.findMany({
      where: {
        tenantId: context.tenantId,
        conversationId: context.conversationId,
        direction: "INBOUND",
      },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { body: true },
    });
    const said = recent.map((message) => message.body).join("\n");
    if (!speaksOfReferral(said) || !saidName(said, args.referredBy)) {
      return {
        ok: false as const,
        code: "REFERRER_NOT_NAMED",
        error:
          "A cliente nao escreveu esse nome falando de indicacao. Nada foi registrado. Se ela disse que alguem indicou, pergunte quem foi.",
      };
    }
    const result = await this.scheduling.registerReferral?.(
      {
        phone: context.phone,
        name: context.customerName ?? null,
        referredBy: args.referredBy,
      },
      schedulingContext(context),
    );
    return {
      registered: result?.registered ?? false,
      nextStep:
        "Diga em uma frase que anotou e pergunte se ela tem o codigo de quem indicou: com ele o beneficio entra na hora; sem ele, a profissional confere. Nao prometa o beneficio e nao diga se essa pessoa e cliente. Siga com o que ela pediu.",
    };
  }

  private async chooseLoyaltyReward(
    args: z.infer<typeof useLoyaltyRewardSchema>,
    context: ToolExecutionContext,
  ) {
    const state = await this.getConversationState(context.conversationId);
    const save = (loyaltyReward: unknown) =>
      this.prisma.conversation.update({
        where: { id: context.conversationId },
        data: { state: { ...state, loyaltyReward } as Prisma.InputJsonValue },
      });
    if (!args.rewardId) {
      await save(null);
      return { chosen: false };
    }
    const reward = usableRewards({
      loyalty: await this.loyaltyOf(context),
      referral: context.referral,
    }).find((item) => item.id === args.rewardId);
    if (!reward) return rewardUnavailable();
    await save({
      id: reward.id,
      name: reward.name,
      kind: reward.kind,
      serviceId: reward.serviceId,
      amount: reward.amount,
      expiresOn: reward.expiresOn,
      chosenAt: this.now().toISOString(),
    });
    return {
      chosen: true,
      reward: rewardNotice(reward),
      nextStep:
        "Se a cliente ja escolheu ou aceitou dia e hora, chame create_appointment com action=prepare nesse mesmo dia e hora, com os servicos que ela paga. So consulte get_availability se ainda nao ha hora escolhida.",
    };
  }

  /**
   * Junta o premio escolhido aos servicos pagos: o servico dele entra de graca
   * e ocupa o tempo; o desconto so acompanha. Sem escolha, nada muda.
   */
  private async withChosenReward(
    paid: Extract<
      Awaited<ReturnType<AssistantToolRegistry["resolveServicesFromExplicitIds"]>>,
      { ok: true }
    >,
    context: ToolExecutionContext,
    date?: string,
  ) {
    const reward =
      context.loyalty?.length || context.referral
      ? this.chosenReward(
          await this.getConversationState(context.conversationId),
        )
      : null;
    if (!reward) return { ...paid, reward: null };
    if (date && date > reward.expiresOn) {
      return {
        ok: false as const,
        code: "REWARD_EXPIRES_BEFORE",
        error: `O premio vale ate ${dayLabel(reward.expiresOn)}, antes desse dia. Diga isso e pergunte se ela prefere um dia ate la ou marcar sem o premio (use_loyalty_reward com rewardId nulo).`,
      };
    }
    if (reward.kind !== "SERVICE" || !reward.serviceId) {
      return { ...paid, reward };
    }
    const { serviceId } = reward;
    const others = paid.serviceIds.filter((id) => id !== serviceId);
    if (others.length === 0) {
      return {
        ok: false as const,
        code: "REWARD_NEEDS_PAID_SERVICE",
        error: `O premio (${reward.name}) sai junto de um servico pago. Pergunte qual servico ela quer fazer nessa visita. Se ela quiser so o premio, chame ask_owner.`,
      };
    }
    const both = await this.resolveServicesFromExplicitIds({
      serviceIds: [...others, serviceId],
      context,
    });
    if (!both.ok) return both;
    const services = both.services.map((service) =>
      service.id === serviceId
        ? { ...service, priceType: "FIXED" as const, price: 0 }
        : service,
    );
    const total = calculateAgreementTotal(services);
    return {
      ...both,
      services,
      totalPrice: total.amount,
      totalPriceType: total.type,
      reward,
    };
  }

  private chosenReward(state: Record<string, unknown>): ChosenReward | null {
    const value = state.loyaltyReward as
      (ChosenReward & { chosenAt?: string }) | null | undefined;
    if (!value?.id || !value.chosenAt) return null;
    const age = this.now().getTime() - Date.parse(value.chosenAt);
    if (!(age < CHOSEN_REWARD_MS)) return null;
    const { amount, expiresOn, id, kind, name, serviceId } = value;
    return { amount, expiresOn, id, kind, name, serviceId };
  }

  /** Falhar aqui nao desfaz o horario: quem chama avisa a cliente. */
  private async reserveReward(
    reward: ChosenReward,
    appointmentId: string,
    context: ToolExecutionContext,
  ): Promise<boolean> {
    try {
      if (!this.scheduling.reserveLoyaltyReward) return false;
      await this.scheduling.reserveLoyaltyReward(
        reward.id,
        appointmentId,
        schedulingContext(context),
      );
      const state = await this.getConversationState(context.conversationId);
      delete state.loyaltyReward;
      await this.prisma.conversation.update({
        where: { id: context.conversationId },
        data: { state: state as Prisma.InputJsonValue },
      });
      return true;
    } catch (error) {
      this.logger.warn(
        {
          requestId: context.requestId,
          tenantId: context.tenantId,
          aiRunId: context.aiRunId,
          error: error instanceof Error ? error.message : String(error),
        },
        "Loyalty reward was not reserved for the new appointment",
      );
      return false;
    }
  }

  /**
   * Sair e voltar valem na hora. A trava e de codigo: sem nenhuma mensagem
   * dela que fale do cartao, "nao quero mais" e sobre outra coisa.
   */
  private async changeParticipation(
    args: z.infer<typeof loyaltyParticipationSchema>,
    context: ToolExecutionContext,
  ) {
    const cards = (context.loyalty ?? []).filter(
      (card) => card.participates !== args.participates,
    );
    if (cards.length === 0 || !this.scheduling.setLoyaltyParticipation) {
      return { recorded: true, participates: args.participates };
    }
    if (typeof this.prisma.message?.findMany === "function") {
      const recent = await this.prisma.message.findMany({
        where: {
          tenantId: context.tenantId,
          conversationId: context.conversationId,
          direction: "INBOUND",
        },
        orderBy: { createdAt: "desc" },
        take: 4,
        select: { body: true },
      });
      if (
        !recent.some((message) =>
          /fidelidade|cart[aã]o|selos?\b|particip|programa/iu.test(message.body),
        )
      ) {
        return {
          ok: false as const,
          code: "PARTICIPATION_NOT_REQUESTED",
          error:
            "A cliente nao falou do cartao fidelidade. Nada foi registrado. Releia a ultima mensagem dela e responda ao que ela pediu.",
        };
      }
    }
    for (const card of cards) {
      await this.scheduling.setLoyaltyParticipation(
        card.customerId,
        args.participates,
        schedulingContext(context),
      );
    }
    return { recorded: true, participates: args.participates };
  }

  /**
   * Resposta unica para "o horario reservado nao vale mais": disponibilidade
   * consultada de novo e alternativas oferecidas, sem nada confirmado.
   *
   * O resultado e uma falha de dominio (`ok: false`) e nao um sucesso com
   * aviso: quem le precisa saber que **nao existe** agendamento, e um objeto
   * de sucesso com um campo `expired` escondido no meio seria lido como
   * confirmacao mais cedo ou mais tarde.
   */
  private async holdExpiredAlternatives(
    serviceIds: string[],
    startDate: string,
    context: ToolExecutionContext,
    pending: PendingAction,
  ) {
    const slots = await this.scheduling.getAvailableSlotsForServices(
      serviceIds,
      startDate,
      context.businessContext,
      schedulingContext(context),
    );
    await this.setPendingAction(context, pending);
    return {
      ok: false as const,
      code: APPOINTMENT_HOLD_EXPIRED,
      error:
        "A reserva do horario expirou. Nada foi confirmado; ofereca os horarios disponiveis abaixo e peca uma nova escolha.",
      details: { slots, confirmed: false },
    };
  }

  /**
   * Contato do canal guarda a pessoa agendada e quem escreve por ele (Goal146).
   *
   * A referência é por ID e tenant, sem FK entre bancos. Dois campos, num só
   * `updateMany`:
   *
   * - `lastScheduledCustomerId`: a pessoa agendada, sempre, mesmo dependente
   *   sem telefone. Serve à pessoa provável, à memória inferida e ao resumo.
   * - `customerId`: quem escreve por este número, sempre um candidato do
   *   telefone. A pessoa agendada que é candidata vira o vínculo; o dependente
   *   leva o responsável; fora disso o vínculo não muda.
   *
   * O efeito (agendamento ou série) já existe quando isto roda: se a leitura
   * dos candidatos falhar, grava só a última pessoa agendada e não muda o
   * vínculo. Nenhum contato e nenhum cliente é fundido por causa disso.
   */
  private async recordScheduledCustomer(
    context: ToolExecutionContext,
    scheduledCustomerId: string | null | undefined,
  ): Promise<void> {
    if (!scheduledCustomerId) return;
    const linkedTo = await this.contactLinkFor(context, scheduledCustomerId);
    const now = new Date();
    await this.prisma.contact.updateMany({
      where: {
        tenantId: context.tenantId,
        channelId: context.channelId,
        externalContactId: context.phone,
      },
      data: {
        lastScheduledCustomerId: scheduledCustomerId,
        lastScheduledAt: now,
        ...(linkedTo ? { customerId: linkedTo, customerLinkedAt: now } : {}),
      },
    });
  }

  /**
   * Quem escreve pelo número, dada a pessoa agendada: ela mesma se é candidata
   * do telefone, o responsável se é dependente do número, senão ninguém. Uma
   * falha na leitura devolve `null` (vínculo inalterado): a confirmação já
   * aconteceu e não pode falhar por causa dele.
   */
  private async contactLinkFor(
    context: ToolExecutionContext,
    scheduledCustomerId: string,
  ): Promise<string | null> {
    try {
      const { phoneCandidates, dependents } =
        await this.customerCandidates(context);
      if (
        phoneCandidates.some(
          (candidate) => candidate.id === scheduledCustomerId,
        )
      ) {
        return scheduledCustomerId;
      }
      const dependent = dependents.find(
        (item) => item.id === scheduledCustomerId,
      );
      return dependent?.guardian.id ?? null;
    } catch {
      return null;
    }
  }

  private async lastScheduledCustomerId(
    context: ToolExecutionContext,
  ): Promise<string | null> {
    const contact = await this.prisma.contact.findUnique({
      where: {
        tenantId_channelId_externalContactId: {
          tenantId: context.tenantId,
          channelId: context.channelId,
          externalContactId: context.phone,
        },
      },
      select: { lastScheduledCustomerId: true },
    });
    return contact?.lastScheduledCustomerId ?? null;
  }

  /**
   * Compromissos futuros das pessoas do numero (Goal145).
   *
   * A lista e sempre a do telefone com os dependentes confirmados deles
   * (Goal142), com ou sem vinculo do contato: a ultima pessoa agendada muda a
   * cada atendimento e so serve a pessoa provavel (`resolveScheduleCustomer`).
   * Cada horario diz para quem e, e e a mesma lista em que cancelar e
   * remarcar procuram o `appointmentId`. Nao le o vinculo nem os candidatos.
   */
  private async findCustomerAppointments(context: ToolExecutionContext) {
    const appointments = await this.scheduling.findFutureAppointmentsForPhone(
      context.phone,
      context.businessContext,
      schedulingContext(context),
      { includeDependents: true },
    );
    return {
      appointments: appointments.map((appointment) =>
        this.presentAppointment(appointment),
      ),
    };
  }

  /**
   * Presenca confirmada pela resposta ao lembrete (Goal021, G-27).
   *
   * Tres coisas que este metodo faz de proposito, e que nao sao do prompt:
   *
   * 1. **Gate do negocio.** Le `reminder-settings` antes de qualquer coisa.
   *    Negocio que nao habilitou confirmacao pelo lembrete nunca registra
   *    presenca, mesmo que o modelo chame a tool — a decisao e do negocio, e
   *    uma instrucao de prompt nao e garantia.
   * 2. **Dono do telefone.** So confirma atendimento que aparece na agenda
   *    futura deste numero, sem os dependentes que `prepareCancel` e
   *    `prepareReschedule` incluem (Goal142): o lembrete nao vai para cliente
   *    sem telefone, e a presenca responde a um lembrete do proprio numero.
   *    Um id vindo de outro lugar nao vira registro.
   * 3. **Nada alem do registro.** Nao ha rascunho, nao ha efeito colateral e
   *    a resposta devolve `status`, `completedAt` e `noShowAt` exatamente
   *    como o dono os tem: confirmar presenca nao confirma, nao conclui e nao
   *    cancela.
   */
  private async confirmAppointmentPresence(
    args: z.infer<typeof confirmPresenceSchema>,
    context: ToolExecutionContext,
  ) {
    const settings = await this.scheduling.getReminderConfirmationSettings(
      schedulingContext(context),
    );
    if (!settings.confirmationEnabled) {
      return {
        ok: false,
        code: PRESENCE_CONFIRMATION_NOT_ENABLED,
        error:
          "Este negocio nao usa confirmacao de presenca pelo lembrete. Siga a conversa normalmente, sem registrar nada.",
      };
    }

    const appointments = await this.scheduling.findFutureAppointmentsForPhone(
      context.phone,
      context.businessContext,
      schedulingContext(context),
    );
    const appointment = appointments.find(
      (item) => item.id === args.appointmentId,
    );
    if (!appointment) {
      return {
        ok: false,
        error: "Agendamento nao encontrado para esse telefone.",
      };
    }

    const confirmation = await this.scheduling.confirmAppointmentPresence(
      appointment.id,
      schedulingContext(context),
      context.idempotencyKey,
    );
    return {
      presenceConfirmed: true,
      presenceConfirmedAt: confirmation.presenceConfirmedAt,
      // Devolvidos para o modelo saber que continuam como estavam: a resposta
      // ao lembrete e agradecimento curto, nunca anuncio de mudanca.
      status: confirmation.status,
      completedAt: confirmation.completedAt,
      noShowAt: confirmation.noShowAt,
      appointment: this.presentAppointment(appointment),
    };
  }

  /**
   * Recusa ou pedido para parar (D-206). O convite e o desta conversa — a
   * tool nao recebe cliente nem rodada do modelo — e o bloqueio e decidido no
   * dono da agenda. Repetir a mesma resposta nao muda nada.
   */
  private async answerReturnInvitation(
    args: z.infer<typeof answerReturnInvitationSchema>,
    context: ToolExecutionContext,
  ) {
    const invitation = await this.prisma.returnInvitation.findFirst({
      where: {
        tenantId: context.tenantId,
        conversationId: context.conversationId,
        sentAt: { gte: new Date(this.now().getTime() - 21 * 86_400_000) },
      },
      orderBy: { sentAt: "desc" },
    });
    if (!invitation || !this.scheduling.reportReturnAnswer) {
      return {
        ok: false,
        code: "RETURN_INVITATION_NOT_FOUND",
        error:
          "Nao ha convite de retorno recente nesta conversa. Siga a conversa normalmente, sem registrar nada.",
      };
    }
    if (invitation.answer === "STOPPED" || invitation.answer === args.answer) {
      return { recorded: true, answer: invitation.answer };
    }
    const status = await this.scheduling.reportReturnAnswer(
      context.tenantId,
      invitation.targetId,
      args.answer,
      schedulingContext(context),
    );
    await this.prisma.returnInvitation.update({
      where: { id: invitation.id },
      data: { answer: args.answer, answeredAt: this.now() },
    });
    return {
      recorded: true,
      answer: args.answer,
      permanent: status.permanent,
      blockedUntil: status.blockedUntil,
    };
  }

  /**
   * O responsável confirmado também cancela o horário de quem ele agenda
   * (Goal142): a lista do número inclui os dependentes, e o horário
   * apresentado diz para quem é.
   */
  private async prepareCancel(
    args: { appointmentId: string },
    context: ToolExecutionContext,
  ) {
    const appointments = await this.scheduling.findFutureAppointmentsForPhone(
      context.phone,
      context.businessContext,
      schedulingContext(context),
      { includeDependents: true },
    );
    const appointment = this.appointmentToChange(
      appointments,
      args.appointmentId,
    );
    if (!appointment) return this.appointmentNotFound(appointments);
    if (await this.wantsChangeNotCancel(context)) {
      return {
        ok: false as const,
        code: "USE_RESCHEDULE",
        error:
          "A cliente quer mudar o horario, nao cancelar. Nao cancele nada. Use reschedule_appointment com action=prepare, com o appointmentId, a data e a hora novas; se ela ainda nao disse a hora, consulte get_availability no dia novo e pergunte.",
        details: { appointments: [this.presentAppointment(appointment)] },
      };
    }

    if (await this.cancelNotRequested(context)) {
      return {
        ok: false as const,
        code: "CANCEL_NOT_REQUESTED",
        error:
          "A cliente nao pediu para cancelar. Nao cancele nada. Releia a ultima mensagem dela e responda ao que ela pediu.",
      };
    }

    const policy = await this.assertCustomerChangePolicy(appointment, context);
    if (!policy.ok) return policy;

    const pending: PendingAction = {
      type: "cancel",
      appointmentId: appointment.id,
      idempotencyKey: context.idempotencyKey,
      preparedInTurnId: context.turnId,
    };
    await this.setPendingAction(context, pending);
    return {
      requiresConfirmation: true,
      appointment: this.presentAppointment(appointment),
    };
  }

  private async cancelAppointment(context: ToolExecutionContext) {
    const draft = await this.draftReadyForEffect(
      "cancel",
      context,
      "Nao ha cancelamento pendente para confirmar.",
    );
    if (!draft.ok) return draft;
    const pending = draft.pending;

    try {
      const result = await this.scheduling.cancelAppointment(
        pending.appointmentId,
        schedulingContext(context),
        pending.idempotencyKey || context.idempotencyKey,
      );
      await this.clearPendingAction(context);
      return result;
    } catch (error) {
      if (!isOutsidePolicy(error)) throw error;
      // A configuracao pode ter mudado entre o prepare e o confirm; a
      // recusa e definitiva, entao o rascunho nao sobrevive como sobrevive
      // ao hold vencido — nao ha "tentar de novo" para o mesmo pedido.
      await this.clearPendingAction(context);
      return outsidePolicyFailure(minNoticeMinutesFromError(error));
    }
  }

  /** Mesma lista do número com dependentes do cancelamento (Goal142). */
  /**
   * O atendimento que a cliente quer mudar. Id errado com um agendamento so
   * nao tem duvida: e dele que ela fala, e a mudanca ainda pede confirmacao
   * com servico, dia e hora. Na bateria de 2026-12-25 a IA mandou o id do
   * servico e respondeu "nao encontrei esse agendamento" para quem tinha
   * acabado de marcar.
   */
  private appointmentToChange(
    appointments: SchedulingAppointment[],
    appointmentId: string,
  ): SchedulingAppointment | undefined {
    return (
      appointments.find((item) => item.id === appointmentId) ??
      (appointments.length === 1 ? appointments[0] : undefined)
    );
  }

  private appointmentNotFound(appointments: SchedulingAppointment[]) {
    if (appointments.length === 0) {
      return {
        ok: false as const,
        code: "NO_FUTURE_APPOINTMENT",
        error:
          "Agendamento nao encontrado para esse telefone: nao ha horario futuro neste numero. Se ela esta escolhendo um horario que voce acabou de oferecer, nao ha o que remarcar: chame create_appointment com action=prepare para esse horario. Senao, diga isso e pergunte se ela marcou por outro numero ou em outro nome. Nao pergunte qual agendamento, porque nao ha nenhum.",
      };
    }
    return {
      ok: false as const,
      code: "APPOINTMENT_ID_NOT_FOUND",
      error:
        "Agendamento nao encontrado para esse telefone com esse appointmentId. Use o id certo da lista em details.appointments e refaca action=prepare agora. Se a cliente nao deixou claro qual e, pergunte citando servico, dia e hora de cada um.",
      details: {
        appointments: appointments.map((item) => this.presentAppointment(item)),
      },
    };
  }

  private async prepareReschedule(
    args: { appointmentId: string; date: string; startTime: string },
    context: ToolExecutionContext,
  ) {
    const appointments = await this.scheduling.findFutureAppointmentsForPhone(
      context.phone,
      context.businessContext,
      schedulingContext(context),
      { includeDependents: true },
    );
    const appointment = this.appointmentToChange(
      appointments,
      args.appointmentId,
    );
    if (!appointment) return this.appointmentNotFound(appointments);

    args = { ...args, date: await this.dateOfSameWeek(args.date, context) };
    const mismatch = await this.requestMismatch(
      args.date,
      args.startTime,
      context,
    );
    if (mismatch) return mismatch;

    // Antecedencia medida contra o INICIO ATUAL do atendimento, nao o
    // horario novo pretendido (Goal073): o que a politica limita e o quanto
    // em cima da hora a cliente muda o que ja estava marcado.
    const policy = await this.assertCustomerChangePolicy(appointment, context);
    if (!policy.ok) return policy;

    // Hold apenas no horario NOVO. O original continua ocupado pelo proprio
    // atendimento ate a remarcacao commitar: soltar antes deixaria a cliente
    // sem nenhum dos dois se a confirmacao nao viesse.
    const current = await this.getPendingAction(context.conversationId);
    if (
      current?.type === "reschedule" &&
      current.appointmentId === appointment.id &&
      current.date === args.date &&
      current.startTime === args.startTime &&
      this.holdIsAlive(current.holdExpiresAt)
    ) {
      const confirmed = await this.alreadyConfirmed(current, context);
      if (confirmed) return confirmed;
      return {
        requiresConfirmation: true,
        alreadyPrepared: true,
        currentAppointment: this.presentAppointment(appointment),
        newDate: args.date,
        newDay: dayLabel(args.date),
        newStartTime: args.startTime,
        hold: { id: current.holdId, expiresAt: current.holdExpiresAt },
      };
    }
    const hold = await this.holdReplacingOwn(
      {
        serviceIds: appointment.serviceIds,
        date: args.date,
        startTime: args.startTime,
        customerId: appointment.customerId,
      },
      current,
      context,
    );

    const pending: PendingAction = {
      type: "reschedule",
      appointmentId: appointment.id,
      date: args.date,
      startTime: args.startTime,
      holdId: hold.id,
      holdExpiresAt: hold.expiresAt,
      idempotencyKey: context.idempotencyKey,
      preparedInTurnId: context.turnId,
    };
    await this.setPendingAction(context, pending);
    return {
      requiresConfirmation: true,
      currentAppointment: this.presentAppointment(appointment),
      newDate: args.date,
      newDay: dayLabel(args.date),
      newStartTime: args.startTime,
      hold: { id: hold.id, expiresAt: hold.expiresAt },
    };
  }

  private async rescheduleAppointment(context: ToolExecutionContext) {
    const draft = await this.draftReadyForEffect(
      "reschedule",
      context,
      "Nao ha remarcacao pendente para confirmar.",
    );
    if (!draft.ok) return draft;
    const pending = draft.pending;

    let appointment;
    try {
      appointment = await this.scheduling.rescheduleAppointment(
        {
          appointmentId: pending.appointmentId,
          date: pending.date,
          startTime: pending.startTime,
          holdId: pending.holdId ?? null,
        },
        schedulingContext(context),
        pending.idempotencyKey || context.idempotencyKey,
      );
    } catch (error) {
      if (isOutsidePolicy(error)) {
        // Mesma recusa definitiva do cancelamento: a configuracao pode ter
        // mudado entre o prepare e o confirm, e o rascunho nao sobrevive.
        await this.clearPendingAction(context);
        return outsidePolicyFailure(minNoticeMinutesFromError(error));
      }
      if (!isHoldExpired(error)) throw error;
      // Nada foi remarcado: o atendimento original continua exatamente onde
      // estava, e e isso que a IA deve dizer antes de oferecer outro horario.
      const current = await this.scheduling.findFutureAppointmentsForPhone(
        context.phone,
        context.businessContext,
        schedulingContext(context),
        { includeDependents: true },
      );
      const original = current.find(
        (item) => item.id === pending.appointmentId,
      );
      return this.holdExpiredAlternatives(
        original?.serviceIds ?? [],
        pending.date,
        context,
        { ...pending, holdId: null, holdExpiresAt: null },
      );
    }

    await this.clearPendingAction(context);
    return { appointment: this.presentAppointment(appointment) };
  }

  /**
   * Pergunta a profissional (D-237). Uma por assunto: enquanto ela nao
   * responde, repetir so incomodaria.
   */
  private async askOwner(
    args: z.infer<typeof askOwnerSchema>,
    context: ToolExecutionContext,
  ) {
    const today = todayInTimeZone(context.businessContext.timezone);
    if (args.date && args.date < today) {
      return {
        ok: false as const,
        code: "DATE_IN_THE_PAST",
        error: "Esse dia ja passou. Confira com a cliente qual e o dia.",
      };
    }
    if (args.topic === "OUTSIDE_HOURS" && args.date && args.time) {
      const hours = await this.scheduling
        .getWeeklyHours?.(schedulingContext(context))
        .catch(() => null);
      const inside = hours?.some(
        (range) =>
          range.dayOfWeek === weekdayIndexOf(args.date as string) &&
          (args.time as string) >= range.startTime &&
          (args.time as string) < range.endTime,
      );
      if (inside) {
        return {
          ok: false as const,
          code: "INSIDE_BUSINESS_HOURS",
          error:
            "Essa hora esta dentro do horario de atendimento: nao e excecao. Consulte get_availability; se estiver ocupada, diga isso e ofereca as mais proximas.",
        };
      }
    }
    // Domingo sem hora virava "no domingo, às 9h?": a hora é da cliente, ou
    // de um horário já falado na conversa.
    if (args.time && !(await this.timeWasSaid(args.time, context))) {
      return {
        ok: false as const,
        code: "TIME_NOT_SAID",
        error:
          "Ninguem falou essa hora nesta conversa. Pergunte de novo a profissional sem hora nenhuma, nem no campo time, nem nos textos.",
      };
    }
    // Dia fechado e fora do horário são o mesmo pedido; o resto, um por assunto.
    const sameRequest = BOOKING_QUESTION_TOPICS.has(args.topic)
      ? [...BOOKING_QUESTION_TOPICS]
      : [args.topic];
    const pending = await this.prisma.ownerQuestion.findFirst({
      where: {
        tenantId: context.tenantId,
        conversationId: context.conversationId,
        status: "PENDING",
        topic: { in: sameRequest },
        createdAt: { gte: new Date(Date.now() - 3 * 86_400_000) },
      },
      select: { id: true, requestedDate: true, requestedTime: true },
    });
    const guidance =
      "Diga em uma frase curta que vai confirmar e ja fala com ela. Nao prometa nem negue. Continue atendendo o resto.";
    if (pending) {
      // Mudou de dia ou de hora antes da resposta: vale o último pedido.
      if (
        (args.date && args.date !== pending.requestedDate) ||
        (args.time && args.time !== pending.requestedTime)
      ) {
        await this.prisma.ownerQuestion.updateMany({
          where: {
            tenantId: context.tenantId,
            id: pending.id,
            status: "PENDING",
          },
          data: {
            topic: args.topic,
            question: args.question,
            requestedDate: args.date ?? null,
            requestedTime: args.time ?? null,
            replyYes: args.replyIfYes,
            replyNo: args.replyIfNo,
          },
        });
      }
      return { asked: true, alreadyAsked: true, guidance };
    }
    await this.prisma.ownerQuestion.create({
      data: {
        tenantId: context.tenantId,
        channelId: context.channelId,
        conversationId: context.conversationId,
        topic: args.topic,
        question: args.question,
        requestedDate: args.date ?? null,
        requestedTime: args.time ?? null,
        replyYes: args.replyIfYes,
        replyNo: args.replyIfNo,
      },
    });
    return { asked: true, alreadyAsked: false, guidance };
  }

  /** "20h", "às 20:30", "8 da noite" ou "21": a hora está em alguma mensagem. */
  private async timeWasSaid(
    time: string,
    context: ToolExecutionContext,
  ): Promise<boolean> {
    const recent = await this.prisma.message.findMany({
      where: {
        tenantId: context.tenantId,
        conversationId: context.conversationId,
      },
      orderBy: { createdAt: "desc" },
      select: { body: true },
      take: 12,
    });
    const hour = Number(time.slice(0, 2));
    const said = new Set([hour, hour > 12 ? hour - 12 : hour]);
    const text = [...recent.map((m) => m.body)].join(
      " ",
    );
    return [
      // Data ("17/01") e valor ("R$ 20") não são hora.
      ...text.replace(/\d+\/\d+|R\$ ?\d+/gu, " ").matchAll(/\d{1,2}/gu),
    ].some((match) => said.has(Number(match[0])));
  }

  private async createHandoff(
    args: z.infer<typeof handoffSchema>,
    context: ToolExecutionContext,
  ) {
    const silenced = await this.silencesCustomer(
      args.reason,
      context,
      args.summary,
    );
    if (silenced) return silenced;
    const existing = await this.prisma.handoff.findFirst({
      where: {
        tenantId: context.tenantId,
        channelId: context.channelId,
        conversationId: context.conversationId,
        status: "OPEN",
      },
      orderBy: { createdAt: "desc" },
    });
    const handoff =
      existing ??
      (await this.prisma.handoff.create({
        data: {
          tenantId: context.tenantId,
          channelId: context.channelId,
          conversationId: context.conversationId,
          externalContactId: context.phone,
          reason: args.reason,
          summary: args.summary ?? null,
          status: "OPEN",
        },
      }));
    if (!existing) {
      // A IA passou a conversa para a profissional (D-176).
      const conversation = await this.prisma.conversation.findUnique({
        where: { id: context.conversationId },
        select: { id: true, customerName: true, externalContactId: true },
      });
      if (conversation) {
        await recordConversationActivity(
          this.prisma,
          context.tenantId,
          AI_ACTOR,
          conversation,
          "conversation.handoff_requested",
          {
            details: {
              reason: clipActivityText(args.reason),
              summary: clipActivityText(args.summary),
            },
          },
        );
      }
    }

    const state = await this.getConversationState(context.conversationId);
    await this.prisma.conversation.update({
      where: { id: context.conversationId },
      data: {
        humanHandoff: true,
        status: "HUMAN_HANDOFF",
        handoffPausedUntil: null,
        state: {
          ...state,
          aiConversation: {
            ...(isRecord(state.aiConversation) ? state.aiConversation : {}),
            aiEnabledForChat: false,
            stage: "HUMAN_HANDOFF",
            pauseReason: args.reason,
          },
        } as Prisma.InputJsonValue,
      },
    });

    return { handoffId: handoff.id, reused: existing !== null };
  }

  /**
   * Calar a IA e o erro mais caro: a cliente fica sem resposta. Quando a
   * mensagem parece de cliente, o primeiro pedido de silencio volta para o
   * modelo reler; se ele insistir no mesmo turno, vale (2026-12-25: "vcs fazem
   * corte de cabelo?" foi tratado como fornecedor).
   */
  private async silencesCustomer(
    reason: string,
    context: ToolExecutionContext,
    summary = "",
  ) {
    if (reason === "complaint_or_sensitive") return null;
    const reply = await this.latestInboundText(context);
    if (!reply) return null;
    // Horario marcado com o premio, e o modelo chamava a profissional para
    // decidir um "desconto" que ja estava dado (simulacao de 2026-12-29).
    if (
      reason === "discount" &&
      !asksForDiscount(reply) &&
      (await this.loyaltyOf(context)).some((card) =>
        card.rewards.some((reward) => reward.reservedFor),
      )
    ) {
      return {
        ok: false as const,
        code: "REWARD_ALREADY_RESERVED",
        error:
          "O premio dela ja esta reservado no horario marcado: nao ha nada para a profissional decidir. Nao fale de desconto nem de chamar alguem. Responda a cliente com o horario marcado.",
      };
    }
    // "parcela no cartão?" nao e pedido de desconto (2026-12-27).
    if (
      reason === "discount" &&
      (asksForDiscount(reply) || factTopic(reply) === null)
    ) {
      return null;
    }
    // "Só tenho domingo livre" parava a conversa inteira por um sim ou não
    // (D-237, 2026-12-27).
    if (
      /^(manual_handoff|low_confidence|human_requested)$/u.test(reason) &&
      asksForException(`${reply} ${summary}`) &&
      !mentionsPerson(reply) &&
      // Insistiu no mesmo turno: vale o pedido.
      !(await this.prisma.aiToolCall?.findFirst({
        where: {
          tenantId: context.tenantId,
          aiRunId: context.aiRunId,
          name: "request_human_handoff",
          status: "FAILED",
        },
        select: { id: true },
      }))
    ) {
      return {
        ok: false as const,
        code: "ASK_OWNER_INSTEAD",
        error:
          "Isso se resolve com um sim ou nao da profissional, sem parar a conversa. Chame ask_owner agora, com a pergunta e as duas respostas, e diga a cliente que vai confirmar e ja fala com ela.",
      };
    }
    // "obrigada, até sexta!" chamava a profissional (2026-12-27).
    if (
      /^(manual_handoff|low_confidence)$/u.test(reason) &&
      isThanksOnly(reply)
    ) {
      return {
        ok: false as const,
        code: "ALREADY_DONE",
        error:
          "A cliente so agradeceu ou se despediu. Nao ha nada para a profissional resolver: responda curto e gentil.",
      };
    }
    // Agendamento gravado neste turno, com o sim da cliente: nada a passar
    // para a profissional (2026-12-27).
    if (
      reason === "manual_handoff" &&
      isClearConfirmation(reply) &&
      (await this.prisma.aiToolCall?.findFirst({
        where: {
          tenantId: context.tenantId,
          aiRunId: context.aiRunId,
          status: "SUCCEEDED",
          arguments: { path: ["action"], equals: "confirm" },
        },
        select: { id: true },
      }))
    ) {
      return {
        ok: false as const,
        code: "ALREADY_DONE",
        error:
          "Ja esta gravado na agenda. Nao ha nada para a profissional resolver: confirme para a cliente com servico, dia e hora e se despeca.",
      };
    }
    // "Onde fica? tem estacionamento?" foi para a profissional como se a
    // cliente tivesse pedido uma pessoa.
    if (reason === "human_requested" && mentionsPerson(reply)) return null;
    const service = askedService(reply);
    if (service) {
      const names = await this.serviceNames(context);
      if (
        !isOffered(service, [...names, context.businessContext?.segment ?? ""])
      ) {
        return {
          ok: false as const,
          code: "SERVICE_NOT_OFFERED",
          error: `"${service}" nao esta no catalogo, e isso nao e motivo de handoff. Responda que ${service} nao faz aqui e diga em poucas palavras o que faz: ${names.slice(0, 5).join(", ")}.`,
        };
      }
    }
    // "vcs dão nota fiscal?", "parcela no cartão?" sao perguntas de cliente:
    // a resposta esta nas informacoes do negocio, ou a IA diz que nao tem.
    if (
      isStillDeciding(reply) &&
      (!/^(personal_contact|supplier_or_partner|spam)$/u.test(reason) ||
        (await this.getPendingAction(context.conversationId)))
    ) {
      return {
        ok: false as const,
        code: "CUSTOMER_REQUEST",
        error:
          "A cliente ainda esta decidindo, ou desistiu por agora. Isso nao e handoff. Responda curto e gentil, sem insistir, e diga que e so chamar quando quiser.",
      };
    }
    const topic = factTopic(reply);
    if (!looksLikeCustomerRequest(reply) && !topic) {
      // "e cílios?" no meio do atendimento tambem e pergunta de cliente.
      if (reply.length > 40 || !reply.includes("?")) return null;
      const answered = await this.prisma.message.findFirst({
        where: {
          tenantId: context.tenantId,
          conversationId: context.conversationId,
          direction: "OUTBOUND",
        },
        select: { id: true },
      });
      if (!answered) return null;
    }
    const asked = await this.prisma.aiToolCall?.findFirst({
      where: {
        tenantId: context.tenantId,
        aiRunId: context.aiRunId,
        name: "request_human_handoff",
        status: "FAILED",
      },
      select: { id: true },
    });
    if (asked) return null;
    if (topic) {
      return {
        ok: false as const,
        code: "CUSTOMER_REQUEST",
        error: `A cliente perguntou de ${topic}. Leia as informacoes do negocio que ja estao no seu contexto: se falam disso, responda com elas. Se nao falam, diga que nao tem essa informacao por aqui e que a profissional confirma. Nada disso precisa de handoff.`,
      };
    }
    return {
      ok: false as const,
      code: "CUSTOMER_REQUEST",
      error:
        "Esta mensagem parece pedido comum de cliente: pergunta de servico, valor ou horario, que voce mesma responde. Servico que o negocio nao faz nao e motivo de handoff: diga que nao faz e conte em poucas palavras o que faz. So repita este pedido se nao for cliente ou se a duvida for de seguranca ou essencial para ela decidir.",
    };
  }

  /**
   * Rascunho elegivel para efeito.
   *
   * Confirmacao explicita deixa de ser instrucao de prompt e passa a ser
   * condicao de execucao: criar, remarcar, cancelar e confirmar serie so
   * rodam sobre um rascunho preparado em **turno anterior**. Preparar e
   * confirmar dentro do mesmo turno de entrada e, por definicao, confirmar
   * sem ter perguntado — nao existe turno em que a cliente pudesse ter dito
   * sim.
   *
   * Sao duas recusas com codigos diferentes porque sao dois erros diferentes:
   * "nao ha nada preparado" pede preparar; "preparado agora mesmo" pede
   * perguntar e esperar a proxima mensagem.
   */
  private async draftReadyForEffect<T extends PendingAction["type"]>(
    type: T,
    context: ToolExecutionContext,
    absentMessage: string,
  ): Promise<
    | { ok: true; pending: Extract<PendingAction, { type: T }> }
    | { ok: false; code: string; error: string }
  > {
    const pending = await this.getPendingAction(context.conversationId);
    // "isso" para "posso remarcar?" confirmado pela tool de criar: a IA lia
    // "nao ha nada pendente" e perguntava de novo (rodada 18, 2026-12-25).
    const owner = pending ? TOOL_OF_PENDING[pending.type] : undefined;
    if (pending && pending.type !== type && owner) {
      return {
        ok: false,
        code: CONFIRMATION_OF_ANOTHER_KIND,
        error: `O que esta preparado e de outra tool. A cliente aceitou: chame ${owner} com action=confirm agora, sem perguntar de novo.`,
      };
    }
    if (!pending || pending.type !== type) {
      return {
        ok: false,
        code: CONFIRMATION_WITHOUT_DRAFT,
        error: absentMessage,
      };
    }
    if (pending.preparedInTurnId === context.turnId) {
      return {
        ok: false,
        code: CONFIRMATION_SAME_TURN,
        error:
          "O rascunho foi preparado nesta mesma mensagem. Enuncie o resumo, peca a confirmacao da cliente e so confirme depois que ela responder.",
      };
    }
    // Trava de codigo, nao so de prompt (bateria de 2026-12-25): "ué, já
    // marcou ou não?" foi tratado como sim e criou o agendamento.
    const reply = await this.latestInboundText(context);
    if (reply && confirmsWithChange(reply)) {
      return {
        ok: false,
        code: CONFIRMATION_NOT_CLEAR,
        error:
          "A cliente aceitou com uma mudanca (sim, mas troca). Nada foi gravado. Prepare de novo com action=prepare, ja com o que ela pediu para mudar, e pergunte uma vez se pode marcar.",
      };
    }
    if (reply && isNotAConfirmation(reply)) {
      return {
        ok: false,
        code: CONFIRMATION_NOT_CLEAR,
        error:
          "A cliente nao confirmou: a ultima mensagem dela e pergunta, duvida ou recusa. Nada foi gravado. Se ela perguntou se ja esta marcado, diga que ainda nao e pergunte se pode marcar, com servico, dia e horario. Se ela quer pensar ou ver com alguem, diga que tudo bem e que e so avisar. Se ela recusou, pergunte o que prefere.",
      };
    }
    return {
      ok: true,
      pending: pending as Extract<PendingAction, { type: T }>,
    };
  }

  private async getPendingAction(
    conversationId: string,
  ): Promise<PendingAction | null> {
    const state = await this.getConversationState(conversationId);
    return state.pendingAction ?? null;
  }

  /**
   * Grava o novo rascunho e libera, no mesmo caminho, o hold que o rascunho
   * anterior segurava (Goal011): propor B depois de A não pode deixar A
   * ocupado até o TTL vencer.
   */
  private async setPendingAction(
    context: ToolExecutionContext,
    pendingAction: PendingAction,
  ): Promise<void> {
    const state = await this.getConversationState(context.conversationId);
    await this.releasePendingHolds(context, state.pendingAction);
    await this.prisma.conversation.update({
      where: { id: context.conversationId },
      data: { state: { ...state, pendingAction } as Prisma.InputJsonValue },
    });
  }

  /**
   * Remove o rascunho e libera, no mesmo caminho, o hold que ele segurava.
   * Chamado tanto depois de uma confirmação bem-sucedida (o hold, nesse
   * caso, já foi consumido pela própria operação, e liberar de novo é
   * inofensivo — `releaseHold` é idempotente) quanto quando o rascunho é
   * descartado sem nunca ter sido confirmado.
   */
  private async clearPendingAction(
    context: ToolExecutionContext,
  ): Promise<void> {
    const state = await this.getConversationState(context.conversationId);
    await this.releasePendingHolds(context, state.pendingAction);
    delete state.pendingAction;
    await this.prisma.conversation.update({
      where: { id: context.conversationId },
      data: { state: state as Prisma.InputJsonValue },
    });
  }

  /**
   * Libera todo hold que o rascunho anterior segurava. Falha ao liberar não
   * derruba o turno — o pior caso é o hold expirar sozinho pelo TTL — mas
   * fica registrada no log com `requestId`/`aiRunId`, nunca silenciosa.
   */
  private async releasePendingHolds(
    context: ToolExecutionContext,
    previous: PendingAction | undefined,
  ): Promise<void> {
    if (!previous) return;
    for (const holdId of pendingActionHoldIds(previous)) {
      try {
        await this.scheduling.releaseHold(holdId, schedulingContext(context));
      } catch (error) {
        this.logger.warn(
          {
            requestId: context.requestId,
            tenantId: context.tenantId,
            aiRunId: context.aiRunId,
            conversationId: context.conversationId,
            holdId,
            error: error instanceof Error ? error.message : String(error),
          },
          "Failed to release the hold of a replaced or discarded draft.",
        );
      }
    }
  }

  private async resolveScheduleServices(input: {
    conversationId: string;
    serviceId?: string | null;
    serviceIds?: string[];
    date: string;
    startTime: string;
    context: ToolExecutionContext;
  }): Promise<
    | {
        ok: true;
        serviceIds: string[];
        services: ServiceSummary[];
        totalDurationMinutes: number;
        totalPrice: number | null;
        totalPriceType: AgreementTotalType;
      }
    | { ok: false; code: string; error: string }
  > {
    const explicit = await this.resolveServicesFromExplicitIds({
      serviceId: input.serviceId,
      serviceIds: input.serviceIds,
      context: input.context,
    });
    if (explicit.ok) return explicit;
    if (input.serviceId || input.serviceIds?.length) return explicit;

    const candidates = this.findAvailabilityCandidates(
      await this.getConversationState(input.conversationId),
      input.date,
      input.startTime,
    );
    if (candidates.length === 1) {
      return this.resolveServicesFromExplicitIds({
        serviceIds: getLookupServices(candidates[0]).map(
          (service) => service.id,
        ),
        context: input.context,
      });
    }

    if (candidates.length > 1) {
      return {
        ok: false,
        code: "SERVICE_ID_AMBIGUOUS",
        error:
          "Nao consegui identificar com seguranca qual servico deve ser agendado. Confirme o servico antes de finalizar.",
      };
    }

    return {
      ok: false,
      code: "SERVICE_ID_UNRESOLVED",
      error:
        "Nao consegui identificar um servico valido para esse agendamento. Consulte os servicos/horarios novamente antes de confirmar.",
    };
  }

  private async resolveServicesFromExplicitIds(input: {
    serviceId?: string | null;
    serviceIds?: string[];
    context: ToolExecutionContext;
  }): Promise<
    | {
        ok: true;
        serviceIds: string[];
        services: ServiceSummary[];
        totalDurationMinutes: number;
        totalPrice: number | null;
        totalPriceType: AgreementTotalType;
      }
    | { ok: false; code: string; error: string }
  > {
    const serviceIds = normalizeServiceIds(
      input.serviceIds?.length
        ? input.serviceIds
        : input.serviceId
          ? [input.serviceId]
          : [],
    );
    if (serviceIds.length === 0) {
      return {
        ok: false,
        code: "SERVICE_ID_UNRESOLVED",
        error:
          "Nao consegui identificar um servico valido para esse agendamento. Consulte os servicos/horarios novamente antes de confirmar.",
      };
    }

    try {
      const services = await Promise.all(
        serviceIds.map((serviceId) =>
          this.scheduling.findService(
            serviceId,
            schedulingContext(input.context),
          ),
        ),
      );
      const summaries = services.map(toServiceSummary);
      const total = calculateAgreementTotal(summaries);
      return {
        ok: true,
        serviceIds: summaries.map((service) => service.id),
        services: summaries,
        totalDurationMinutes: calculateServiceBlockMinutes(summaries),
        totalPrice: total.amount,
        totalPriceType: total.type,
      };
    } catch (error) {
      // Servico inexistente e dominio; falha de infraestrutura durante a
      // busca (auth, timeout, 5xx) nao vira "servico nao encontrado" — sobe
      // para o caminho generico, que nunca expoe o detalhe real ao modelo.
      if (error instanceof InfrastructureError) throw error;
      return {
        ok: false,
        code: "SERVICE_NOT_FOUND",
        error:
          error instanceof Error
            ? error.message
            : "Servico nao encontrado na fonte oficial.",
      };
    }
  }

  private async rememberAvailabilityLookup(
    conversationId: string,
    lookup: AvailabilityLookup,
  ): Promise<void> {
    const state = await this.getConversationState(conversationId);
    const lookups = [
      lookup,
      ...this.getAvailabilityLookups(state).filter(
        (item) => getLookupKey(item) !== getLookupKey(lookup),
      ),
    ].slice(0, MAX_AVAILABILITY_LOOKUPS);

    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: {
        state: {
          ...state,
          availabilityLookups: lookups,
        } as unknown as Prisma.InputJsonValue,
      },
    });
  }

  private async getConversationState(
    conversationId: string,
  ): Promise<Record<string, unknown> & { pendingAction?: PendingAction }> {
    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
    });
    const state = conversation?.state;
    if (!state || typeof state !== "object" || Array.isArray(state)) return {};
    return { ...(state as Record<string, unknown>) };
  }

  private findAvailabilityCandidates(
    state: Record<string, unknown>,
    date: string,
    startTime: string,
  ): AvailabilityLookup[] {
    const candidates = new Map<string, AvailabilityLookup>();
    for (const lookup of this.getAvailabilityLookups(state)) {
      if (
        lookup.slots.some(
          (slot) => slot.date === date && slot.startTime === startTime,
        )
      ) {
        candidates.set(getLookupKey(lookup), lookup);
      }
    }
    return [...candidates.values()];
  }

  private getAvailabilityLookups(
    state: Record<string, unknown>,
  ): AvailabilityLookup[] {
    const value = state.availabilityLookups;
    if (!Array.isArray(value)) return [];
    return value.filter(isAvailabilityLookup);
  }

  private presentAppointment(appointment: SchedulingAppointment) {
    const services = appointment.services.map((service) => ({
      id: service.serviceId,
      name: service.name,
      duration: service.duration,
      price: service.price,
    }));

    return {
      id: appointment.id,
      date: appointment.date,
      day: dayLabel(appointment.date),
      startTime: appointment.startTime,
      endTime: appointment.endTime,
      serviceName:
        appointment.serviceName ??
        appointment.services.map((service) => service.name).join(", "),
      serviceNames:
        services.length > 0
          ? services.map((service) => service.name)
          : undefined,
      serviceIds: appointment.serviceIds,
      totalDurationMinutes: appointment.duration,
      totalPrice: appointment.price,
      customerName:
        appointment.customerName ?? appointment.customer?.name ?? null,
    };
  }
}

function resultContext(context: ToolExecutionContext): ToolResultContext {
  return {
    requestId: context.requestId,
    tenantId: context.tenantId,
    aiRunId: context.aiRunId,
    toolCallId: context.toolCallId,
    idempotencyKey: context.idempotencyKey,
  };
}

/** O que a IA diz do premio: nome e efeito no valor, nunca conta. */
function rewardNotice(reward: ChosenReward) {
  return {
    name: reward.name,
    effect:
      reward.kind === "SERVICE"
        ? "Sai de graca nesta visita; o tempo dele ja entrou no horario."
        : reward.kind === "DISCOUNT"
          ? `Desconto de ${reais(reward.amount ?? 0)} no valor desta visita, acertado no dia.`
          : "Ela recebe na visita; nao muda o valor nem o tempo.",
  };
}

/** Premios que ainda podem ir para um horario, do cartao e da indicacao. */
function usableRewards(
  context: Pick<ToolExecutionContext, "loyalty" | "referral">,
): LoyaltyRewardOption[] {
  return [
    ...(context.loyalty ?? []).flatMap((card) => card.rewards),
    ...(context.referral?.reward ? [context.referral.reward] : []),
  ].filter((reward) => !reward.reservedFor);
}

function rewardUnavailable() {
  return {
    ok: false as const,
    code: "REWARD_NOT_AVAILABLE",
    error:
      "Este premio nao esta mais disponivel. Nao prometa o premio; se ela insistir, chame ask_owner.",
  };
}

function requireString(value: string | undefined, field: string): string {
  if (value) return value;
  throw new AppError(`${field} is required.`, {
    statusCode: 400,
    code: "INVALID_TOOL_INPUT",
  });
}

/**
 * Hold que nao serve mais para esta confirmacao (vencido, consumido,
 * liberado ou de outro horario). O Scheduling usa um unico codigo para
 * todos: a reacao da IA e sempre a mesma — consultar de novo.
 */
function isHoldExpired(error: unknown): boolean {
  return errorCode(error) === APPOINTMENT_HOLD_EXPIRED;
}

/** A cliente (via IA) tentou alterar o proprio atendimento fora do prazo. */
function isOutsidePolicy(error: unknown): boolean {
  return errorCode(error) === CUSTOMER_CHANGE_OUTSIDE_POLICY;
}

/**
 * `minNoticeMinutes` do erro devolvido pelo Scheduling, quando presente. O
 * confirm que recusa por revalidacao (configuracao mudou entre prepare e
 * confirm) pode nao trazer o detalhe; a mensagem segue sem o numero de horas
 * nesse caso, nunca inventando um valor.
 */
function minNoticeMinutesFromError(error: unknown): number | null {
  const details = error instanceof AppError ? error.details : undefined;
  return isRecord(details) && typeof details.minNoticeMinutes === "number"
    ? details.minNoticeMinutes
    : null;
}

/**
 * Recusa estruturada da politica (Goal073): `outsidePolicy: true` e o prazo
 * em horas (`minNoticeHours`) sao o que a instrucao de
 * `prompts/scheduling.ts` manda a IA ler; a mesma forma sai do prepare e do
 * confirm.
 */
function outsidePolicyFailure(minNoticeMinutes: number | null): {
  ok: false;
  code: string;
  error: string;
  details: {
    outsidePolicy: true;
    minNoticeHours: number | null;
    minNoticeMinutes: number | null;
  };
} {
  const minNoticeHours = noticeHours(minNoticeMinutes);
  const hoursText = formatNoticeHours(minNoticeHours);
  return {
    ok: false,
    code: CUSTOMER_CHANGE_OUTSIDE_POLICY,
    error: hoursText
      ? `Esse atendimento nao pode mais ser alterado pela cliente: o prazo minimo de antecedencia deste negocio e de ${hoursText}. Explique o prazo pra cliente e ofereca falar direto com a profissional.`
      : "Esse atendimento nao pode mais ser alterado pela cliente: o prazo minimo de antecedencia deste negocio ja nao permite essa mudanca. Explique isso pra cliente e ofereca falar direto com a profissional.",
    details: { outsidePolicy: true, minNoticeHours, minNoticeMinutes },
  };
}

/** Prazo em horas, com uma casa decimal quando nao for hora cheia. */
function noticeHours(minNoticeMinutes: number | null): number | null {
  if (minNoticeMinutes === null) return null;
  return Math.round((minNoticeMinutes / 60) * 10) / 10;
}

function formatNoticeHours(hours: number | null): string | null {
  if (hours === null) return null;
  const text = Number.isInteger(hours) ? hours.toFixed(0) : hours.toFixed(1);
  return `${text} hora(s)`;
}

function isCandidateOfNumber(
  candidates: CustomerCandidate[],
  customerId: string,
): boolean {
  return candidates.some((candidate) => candidate.customerId === customerId);
}

/** Recusa de `customerId` fora das pessoas do número (Goal143). */
function customerNotOfThisNumber(candidates: CustomerCandidate[]) {
  return {
    ok: false as const,
    code: CUSTOMER_NOT_OF_THIS_NUMBER,
    error:
      "Essa pessoa nao e uma das pessoas deste numero. Use um customerId de list_customer_candidates, ou siga sem customerId.",
    details: { candidates },
  };
}

/** Todo hold que um rascunho segura, qualquer que seja o tipo dele. */
function pendingActionHoldIds(pending: PendingAction): string[] {
  switch (pending.type) {
    case "schedule":
    case "reschedule":
      return pending.holdId ? [pending.holdId] : [];
    case "recurring":
      return pending.holdIds;
    case "cancel":
      return [];
  }
}

function errorCode(error: unknown): string | null {
  if (error instanceof AppError) return error.code ?? null;
  if (isRecord(error) && typeof error.code === "string") return error.code;
  return null;
}

function isDomainFailure(
  value: unknown,
): value is { ok: false; code?: string; error: string; details?: unknown } {
  return (
    isRecord(value) &&
    value.ok === false &&
    typeof value.error === "string" &&
    (value.code === undefined || typeof value.code === "string")
  );
}

function isStructuredToolResult(
  value: unknown,
): value is StructuredToolResult<unknown> {
  if (!isRecord(value) || typeof value.ok !== "boolean") return false;
  return (
    typeof value.requestId === "string" &&
    typeof value.tenantId === "string" &&
    typeof value.aiRunId === "string" &&
    typeof value.toolCallId === "string" &&
    typeof value.idempotencyKey === "string" &&
    (value.ok ||
      (isRecord(value.error) &&
        typeof value.error.code === "string" &&
        typeof value.error.message === "string"))
  );
}

function normalizeServiceIds(serviceIds: string[]): string[] {
  return [...new Set(serviceIds.map((id) => id.trim()).filter(Boolean))];
}

function toServiceSummary(service: {
  id: string;
  name: string;
  duration: number;
  priceType: ServicePriceType;
  price: number | null;
  recurrenceIntervalDays?: number | null;
}): ServiceSummary {
  return {
    id: service.id,
    name: service.name,
    duration: service.duration,
    priceType: service.priceType,
    price: service.price,
    recurrenceIntervalDays: service.recurrenceIntervalDays ?? null,
  };
}

function schedulingContext(
  context: ToolExecutionContext,
): SchedulingRequestContext {
  if (!context.tenantId || !context.userId || !context.requestId) {
    throw new InfrastructureError("Trusted scheduling context is required.", {
      code: "SCHEDULING_CONTEXT_REQUIRED",
      statusCode: 500,
    });
  }
  return {
    tenantId: context.tenantId,
    userId: context.userId,
    requestId: context.requestId,
    bookingGrantId: context.bookingGrantId ?? null,
  };
}

function calculateServiceBlockMinutes(services: ServiceSummary[]): number {
  const bufferMinutes =
    Math.max(0, env.AI_BUFFER_BETWEEN_SERVICES_MINUTES) *
    Math.max(0, services.length - 1);
  return (
    services.reduce((total, service) => total + service.duration, 0) +
    bufferMinutes
  );
}

type AgreementTotalType = "FIXED" | "STARTING_AT" | "NONE";

interface AgreementTotal {
  type: AgreementTotalType;
  amount: number | null;
}

/**
 * Regra unica do total (Goal007), reimplementada aqui porque IA e Scheduling
 * nao compartilham pacote de contrato para este calculo (D-011): soma quando
 * todos os itens sao `FIXED`; "a partir de" quando ha algum `STARTING_AT` e
 * nenhum `ON_REQUEST`/`NOT_INFORMED`; sem total nos demais casos.
 */
function calculateAgreementTotal(services: ServiceSummary[]): AgreementTotal {
  if (services.length === 0) return { type: "NONE", amount: null };
  const hasUnpriced = services.some(
    (service) =>
      service.priceType === "ON_REQUEST" ||
      service.priceType === "NOT_INFORMED",
  );
  if (hasUnpriced) return { type: "NONE", amount: null };
  const amount = services.reduce(
    (total, service) => total + (service.price ?? 0),
    0,
  );
  const allFixed = services.every((service) => service.priceType === "FIXED");
  return { type: allFixed ? "FIXED" : "STARTING_AT", amount };
}

function buildAppointmentComment(services: ServiceSummary[]): string {
  const serviceNames = services.map((service) => service.name).join(" + ");
  const price = priceCommentText(services, calculateAgreementTotal(services));
  return `Criado via Atendente IA WhatsApp. Servicos: ${serviceNames}. ${price}`;
}

function priceCommentText(
  services: ServiceSummary[],
  total: AgreementTotal,
): string {
  if (total.type === "FIXED") return `Total: ${reais(total.amount ?? 0)}.`;
  if (total.type === "STARTING_AT") {
    return `A partir de ${reais(total.amount ?? 0)}.`;
  }
  const hasOnRequest = services.some(
    (service) => service.priceType === "ON_REQUEST",
  );
  return hasOnRequest ? "Valor sob consulta." : "Valor nao informado.";
}

function addMinutesToTime(startTime: string, minutes: number): string {
  const [hours = 0, mins = 0] = startTime.split(":").map(Number);
  const total = hours * 60 + mins + minutes;
  const normalized = ((total % 1440) + 1440) % 1440;
  const endHours = Math.floor(normalized / 60);
  const endMinutes = normalized % 60;
  return `${String(endHours).padStart(2, "0")}:${String(endMinutes).padStart(2, "0")}`;
}

function getLookupServices(lookup: AvailabilityLookup): ServiceSummary[] {
  if (lookup.services?.length) return lookup.services;
  return [
    {
      id: lookup.service.id,
      name: lookup.service.name,
      duration: lookup.service.duration,
      priceType: lookup.service.priceType,
      price: lookup.service.price ?? null,
    },
  ];
}

function getLookupKey(lookup: AvailabilityLookup): string {
  return getLookupServices(lookup)
    .map((service) => service.id)
    .sort()
    .join("+");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isServicePriceType(value: unknown): value is ServicePriceType {
  return (
    value === "FIXED" ||
    value === "STARTING_AT" ||
    value === "ON_REQUEST" ||
    value === "NOT_INFORMED"
  );
}

function isAvailabilityLookup(value: unknown): value is AvailabilityLookup {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const lookup = value as Partial<AvailabilityLookup>;
  const service = lookup.service;
  return (
    !!service &&
    typeof service === "object" &&
    typeof service.id === "string" &&
    typeof service.name === "string" &&
    typeof service.duration === "number" &&
    isServicePriceType(service.priceType) &&
    (lookup.services === undefined ||
      (Array.isArray(lookup.services) &&
        lookup.services.every(
          (item) =>
            !!item &&
            typeof item === "object" &&
            typeof item.id === "string" &&
            typeof item.name === "string" &&
            typeof item.duration === "number" &&
            isServicePriceType(item.priceType) &&
            (typeof item.price === "number" || item.price === null),
        ))) &&
    Array.isArray(lookup.slots) &&
    lookup.slots.every(
      (slot) =>
        !!slot &&
        typeof slot === "object" &&
        typeof slot.date === "string" &&
        typeof slot.startTime === "string" &&
        typeof slot.endTime === "string",
    ) &&
    typeof lookup.checkedAt === "string"
  );
}

/**
 * Nome do cadastro novo. O modelo as vezes manda "cliente" ou deixa vazio; o
 * nome do contato no WhatsApp e melhor que isso.
 */
function customerNameFor(
  given: string | undefined,
  contactName: string | null | undefined,
): string {
  const name = given?.trim() ?? "";
  if (
    name &&
    !/^(a |o )?(cliente|customer|nome|desconhecid[oa])$/iu.test(name)
  ) {
    return name;
  }
  return contactName?.trim() || "Cliente";
}

function foldText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/** Dia da semana e data prontos para a IA copiar. */
function withDayLabel<T extends { date: string }>(
  slot: T,
): T & { day: string } {
  return { ...slot, day: dayLabel(slot.date) };
}

type OfferPeriod = "morning" | "afternoon" | "evening";

function periodOf(startTime: string): OfferPeriod {
  const minutes = minutesFromTime(startTime);
  if (minutes < 12 * 60) return "morning";
  return minutes < 18 * 60 ? "afternoon" : "evening";
}

/**
 * Oferta para quem disse a hora ou o turno. Hora livre: so ela, para a IA
 * preparar e perguntar se pode marcar. Hora ocupada: as 3 mais proximas do
 * mesmo dia. Turno: so horarios desse turno.
 */
export function offerForRequest(
  free: AvailabilityLookup["slots"],
  preferredTime?: string,
  period?: OfferPeriod,
): {
  slots: AvailabilityLookup["slots"];
  requestedTime?: { time: string; available: boolean; guidance: string };
} {
  if (preferredTime) {
    const exact = free.filter((slot) => slot.startTime === preferredTime);
    if (exact.length > 0) {
      return {
        slots: exact.slice(0, OFFER_MAX_DAYS),
        requestedTime: {
          time: preferredTime,
          available: true,
          guidance:
            "A hora que a cliente pediu esta livre. Se ela ja disse servico e dia, chame create_appointment com action=prepare para essa hora agora e pergunte se pode marcar; nao ofereca outras horas.",
        },
      };
    }
    const target = minutesFromTime(preferredTime);
    const firstDay = free.filter((slot) => slot.date === free[0]?.date);
    const nearest = [...firstDay]
      .sort(
        (a, b) =>
          Math.abs(minutesFromTime(a.startTime) - target) -
          Math.abs(minutesFromTime(b.startTime) - target),
      )
      .slice(0, OFFER_SLOTS_PER_DAY)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
    return {
      slots: nearest,
      requestedTime: {
        time: preferredTime,
        available: false,
        guidance:
          "A hora que a cliente pediu nao esta livre. Diga isso primeiro (se passar do fim de openingHours, diga ate que horas atende) e ofereca as horas de slots, que sao as mais proximas.",
      },
    };
  }
  const inPeriod = period
    ? free.filter((slot) => periodOf(slot.startTime) === period)
    : free;
  return {
    slots: spreadSlotsAcrossDays(inPeriod, {
      maxDays: OFFER_MAX_DAYS,
      perDay: OFFER_SLOTS_PER_DAY,
    }),
  };
}

/** "14h", "14h40", "14:40", "9h" → "14:00", "14:40", "14:40", "09:00". */
function timesIn(text: string): Set<string> {
  const found = new Set<string>();
  for (const match of text.matchAll(/\b(\d{1,2})\s*(?:h|:)\s*(\d{2})?\b/giu)) {
    const hours = Number(match[1]);
    const minutes = Number(match[2] ?? "0");
    if (hours > 23 || minutes > 59) continue;
    found.add(
      `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`,
    );
  }
  return found;
}

// "o primeiro", "o das 14h", "mais cedo", "o ultimo"...: escolha dita sem
// repetir o horario.
const SLOT_REFERENCE =
  /\b(primeir[oa]|segund[oa]|terceir[oa]|ultim[oa]|mais cedo|mais tarde)\b/iu;

/**
 * A cliente respondeu a uma oferta de dois ou mais horarios sem dizer qual
 * quer ("pode ser", "sim", "ok")? Vale escolha dita por horario ("14h40") ou
 * por posicao ("o primeiro", "mais cedo"). Com um horario so oferecido, "pode
 * ser" e escolha.
 */
export function slotChoiceIsAmbiguous(
  offer: string,
  reply: string,
  chosenStartTime: string,
  asked?: string,
): boolean {
  const offered = timesIn(offer);
  if (offered.size < 2) return false;
  // Ela ja tinha pedido exatamente este horario antes da oferta.
  const askedTimes = timesIn(asked ?? "");
  if (askedTimes.size === 1 && askedTimes.has(chosenStartTime)) return false;
  const said = timesIn(reply);
  if (said.size > 0) return false;
  // Sem acento antes de testar: "último" e "ultimo" valem igual.
  const folded = reply.normalize("NFD").replace(/\p{Diacritic}/gu, "");
  if (SLOT_REFERENCE.test(folded)) return false;
  // "as 14", "às 14", "14": hora sem "h" que bate com um horario oferecido
  // tambem e escolha (validacao de 2026-10-12: "as 14" foi recusado com
  // SLOT_CHOICE_REQUIRED e a IA ofereceu os mesmos horarios de novo).
  for (const match of folded.matchAll(
    /(?<![\d/:])(\d{1,2})(?![\d/:]|\s*(?:min|reais|%))/gu,
  )) {
    const hours = String(Number(match[1])).padStart(2, "0");
    if ([...offered].some((time) => time.startsWith(`${hours}:`))) return false;
  }
  // O horario escolhido nem estava entre os oferecidos: nao e esta a duvida.
  return offered.has(chosenStartTime);
}
