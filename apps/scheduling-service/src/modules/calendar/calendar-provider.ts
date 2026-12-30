import type { Prisma } from "../../generated/prisma/client.js";
import type { ServiceDurationOverride } from "../services/service-durations.js";

export type ServicePriceType =
  "FIXED" | "STARTING_AT" | "ON_REQUEST" | "NOT_INFORMED";

export interface CalendarServiceDefinition {
  id: string;
  name: string;
  /** Ausente e pendencia de revisao; nunca zero fabricado. */
  durationMinutes: number | null;
  priceType: ServicePriceType;
  price: number | null;
  active: boolean;
  /** Numero legado do Minha Agenda; sempre nulo para a Agenda Avenly. */
  colorId?: number | null;
  /** Token estavel da identidade visual do servico (Agenda Avenly). */
  colorToken?: string | null;
  /**
   * Intervalo de referencia para recorrencia (Agenda Avenly, Goal009).
   * Ausente/nulo para a origem Minha Agenda, que nao tem este cadastro — a IA
   * so pode ofertar recorrencia quando este campo existe.
   */
  recurrenceIntervalDays?: number | null;
}

export interface CalendarCustomerSummary {
  id: string;
  name: string | null;
  phone: string | null;
}

export interface CalendarAppointmentServiceItem {
  serviceId: string;
  name: string;
  /** Ausente quando o item nao tem duracao propria conhecida. */
  durationMinutes: number | null;
  /**
   * Padrao do catalogo quando o item nasceu (D-207). Difere de
   * `durationMinutes` quando a duracao foi ajustada para este atendimento;
   * nulo quando nao e conhecido.
   */
  defaultDurationMinutes: number | null;
  priceType: ServicePriceType;
  price: number | null;
}

/**
 * Regra unica do total do acordo (Goal007): soma quando todos os itens sao
 * `FIXED`; `STARTING_AT` quando ha algum "a partir de" e nenhum "sob
 * consulta" ou "nao informado"; sem total (`NONE`) nos demais casos. Usada
 * pelo Scheduling e reimplementada de forma equivalente na IA — os dois lados
 * nao compartilham pacote de contrato para este calculo (D-011).
 */
export type AgreementTotalType = "FIXED" | "STARTING_AT" | "NONE";

export interface AgreementTotal {
  type: AgreementTotalType;
  amount: number | null;
}

export function computeAgreementTotal(
  items: Array<{ priceType: ServicePriceType; price: number | null }>,
): AgreementTotal {
  if (items.length === 0) return { type: "NONE", amount: null };
  const hasUnpriced = items.some(
    (item) =>
      item.priceType === "ON_REQUEST" || item.priceType === "NOT_INFORMED",
  );
  if (hasUnpriced) return { type: "NONE", amount: null };
  const amount = items.reduce((total, item) => total + (item.price ?? 0), 0);
  const allFixed = items.every((item) => item.priceType === "FIXED");
  return { type: allFixed ? "FIXED" : "STARTING_AT", amount };
}

export interface CalendarAppointment {
  id: string;
  source: "AI" | "USER" | "INTEGRATION";
  /**
   * Titulo do atendimento manual excepcional sem servico cadastrado
   * (Goal008); nulo quando o atendimento tem itens de catalogo, que ja
   * descrevem o que sera feito.
   */
  title: string | null;
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  customerId: string | null;
  customer: CalendarCustomerSummary | null;
  services: CalendarAppointmentServiceItem[];
  totalPrice: number | null;
  totalPriceType: AgreementTotalType;
  comments: string | null;
  status: string;
  /**
   * Ocupacao externa por buffer (Goal009), gravada como snapshot na
   * confirmacao — nunca recalculada do catalogo. `startTime`/`endTime`
   * continuam sendo o horario exibido do atendimento; a ocupacao estendida
   * (`startAt - bufferBeforeMinutes`, `endAt + bufferAfterMinutes`) e dado
   * separado. Zero para atendimento anterior a este Goal e para o manual sem
   * servico.
   */
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
  /** Serie de atendimento (Goal009); nula fora de uma serie. So referencia de leitura. */
  seriesId: string | null;
  /**
   * Ciclo de vida do atendimento (Goal103), com a mesma serializacao da rota
   * de ciclo de vida: data como ISO, decimal como numero. Nulo quando nao
   * aconteceu, ou quando a resposta foi gravada antes do Goal103.
   */
  completedAt: string | null;
  completionOrigin: "MANUAL" | "AUTO" | null;
  noShowAt: string | null;
  noShowNote: string | null;
  presenceConfirmedAt: string | null;
  finalValue: number | null;
}

export interface AvailableSlot {
  date: string;
  startTime: string;
  endTime: string;
}

export interface ListAppointmentsInput {
  /** Pessoa resolvida. Quando presente, o telefone não é consultado. */
  customerId?: string;
  /** Filtro por candidatos: todas as pessoas que compartilham o número. */
  customerPhone?: string;
  /**
   * Com `customerPhone`, inclui também os horários dos dependentes
   * confirmados dos candidatos (Goal142). Padrão `false`.
   */
  includeDependents?: boolean;
  startDate: string;
  endDate: string;
}

export interface GetAvailabilityInput {
  serviceIds: string[];
  /** Duracao ajustada de algum servico do conjunto (D-207); so a interface manda. */
  serviceDurations?: ServiceDurationOverride[];
  startDate: string;
  days: number;
  /**
   * So a fonte externa (Minha Agenda) ainda le este campo (Goal009): ela nao
   * tem regra de oferta propria, entao o passo continua vindo de quem
   * pergunta. A Agenda Avenly ignora — a granularidade e sempre a do
   * negocio, nunca a do chamador.
   */
  stepMinutes?: number;
  maxSlots: number;
  /**
   * Quem pergunta e a profissional: antecedencia minima e maxima nao valem.
   * Sai da credencial do chamador, nunca do corpo ou da query.
   */
  ownerBooking?: boolean;
}

/**
 * Sobreposicao por decisao humana (Goal008): so existe com `source: USER`,
 * flag explicita; a observacao e opcional. A IA nunca a aplica, e a origem `AI` e recusada
 * — nao ha caminho em que um encaixe aconteca sem alguem assumi-lo.
 */
export interface OverlapOverrideInput {
  overlapOverride?: boolean;
  overlapOverrideReason?: string;
}

/**
 * Ocupacao temporaria de um horario em confirmacao (Goal008). Vive por um TTL
 * curto e some sozinha: nao ha worker de expiracao, a vigencia e sempre
 * recalculada contra o relogio do banco.
 */
export interface CalendarHold {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  serviceIds: string[];
  customerId: string | null;
  /** Contato ainda nao resolvido para uma pessoa; nunca funde identidade (D-005). */
  contactRef: string | null;
  source: "AI" | "USER";
  /** Instante de expiracao em ISO, sempre vindo do relogio do banco. */
  expiresAt: string;
  status: CalendarHoldStatus;
}

/**
 * Derivado, nunca uma coluna: `ACTIVE` e o que sobra depois de consumido,
 * liberado e vencido — e vencido depende de `now()`, que muda sem ninguem
 * escrever na linha.
 */
export type CalendarHoldStatus = "ACTIVE" | "CONSUMED" | "RELEASED" | "EXPIRED";

export interface CreateCalendarHoldInput {
  source?: "AI" | "USER";
  serviceIds: string[];
  /** Duracao ajustada de algum servico (D-207); so `source: USER`. */
  serviceDurations?: ServiceDurationOverride[];
  date: string;
  startTime: string;
  /** Ignorado pela Agenda Avenly (Goal009): a granularidade e sempre a do negocio. */
  stepMinutes?: number;
  customerId?: string;
  contactRef?: string;
  idempotencyKey: string;
}

/**
 * Hold apresentado a uma confirmacao ou remarcacao. Quando presente, o motor
 * de disponibilidade deixa de contar **este** hold como ocupacao — e so ele.
 */
export interface HoldConsumptionInput {
  holdId?: string;
}

export interface CreateCalendarAppointmentInput
  extends OverlapOverrideInput, HoldConsumptionInput {
  source?: "AI" | "USER";
  /**
   * Vazio apenas no atendimento manual excepcional sem servico cadastrado
   * (`source: USER`, com `title` e `durationMinutes`); nesse caso o
   * atendimento nasce sem `AppointmentItem` e sem total.
   */
  serviceIds: string[];
  /**
   * Duracao ajustada de algum servico para este atendimento (D-207); so
   * `source: USER`. Servico fora da lista usa o padrao do catalogo.
   */
  serviceDurations?: ServiceDurationOverride[];
  /** Titulo do atendimento manual excepcional; exigido quando nao ha servico. */
  title?: string;
  /** Duracao do atendimento manual excepcional; exigida quando nao ha servico. */
  durationMinutes?: number;
  date: string;
  startTime: string;
  /**
   * Pessoa já resolvida. Quando ausente, o cliente é criado **dentro** da
   * transação de confirmação, depois de o slot ser validado.
   */
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  comments?: string;
  stepMinutes: number;
  idempotencyKey: string;
}

/**
 * `Notificar cliente` na alteracao manual (Goal021). **Omitir e nao
 * notificar**: o default do contrato e silencio, e quem notifica e quem pede.
 * A interface manda o campo sempre, explicitamente, marcado por padrao; a IA
 * remarca e cancela a pedido do proprio cliente, e avisa-lo do que ele acabou
 * de pedir seria ruido.
 */
export interface NotifyCustomerInput {
  notifyCustomer?: boolean;
}

export interface RescheduleCalendarAppointmentInput
  extends OverlapOverrideInput, HoldConsumptionInput, NotifyCustomerInput {
  source?: "AI" | "USER";
  appointmentId: string;
  date: string;
  startTime: string;
  stepMinutes: number;
  idempotencyKey: string;
}

/**
 * Ajuste da duracao dos servicos de um atendimento ja marcado (D-207): o
 * inicio fica, o fim passa a ser o inicio mais a soma das duracoes. Todo
 * servico do atendimento vem na lista, uma vez. Crescer passa pela mesma
 * validacao de disponibilidade da remarcacao (com o encaixe humano como
 * saida); encurtar nunca ocupa tempo novo e nao e revalidado.
 */
export interface ChangeAppointmentDurationInput extends OverlapOverrideInput {
  source?: "AI" | "USER";
  appointmentId: string;
  services: ServiceDurationOverride[];
  idempotencyKey: string;
}

/**
 * Edicao de um atendimento ja marcado (D-236): servicos, duracao, dia e hora
 * num ato so. A lista de servicos e o atendimento inteiro como deve ficar;
 * sem `durationMinutes`, o servico mantem a duracao que tinha, ou nasce com a
 * do catalogo. Vazia so no atendimento sem servico cadastrado, com titulo e
 * duracao. Servico que ja estava mantem o preco combinado.
 */
export interface EditCalendarAppointmentInput
  extends OverlapOverrideInput, NotifyCustomerInput {
  source?: "AI" | "USER";
  appointmentId: string;
  date: string;
  startTime: string;
  services: Array<{ serviceId: string; durationMinutes?: number }>;
  title?: string;
  durationMinutes?: number;
  /** Valor cobrado (D-257); ausente mantem o que estava. */
  finalValue?: number;
  idempotencyKey: string;
}

export interface CancelCalendarAppointmentInput extends NotifyCustomerInput {
  source?: "AI" | "USER";
  appointmentId: string;
  comments?: string;
  idempotencyKey: string;
  /**
   * Isencao da politica de antecedencia minima do cliente (Goal073): a
   * limpeza do atendimento de teste de ativacao cancela sem esperar
   * antecedencia nenhuma, mesmo com chamador IA. So existe para cancelamento
   * — nao ha isencao equivalente em remarcacao.
   */
  policyExemption?: "ACTIVATION_TEST_CLEANUP";
}

/**
 * Entidade tocada por uma mutacao, guardada junto com o resultado
 * idempotente (Goal008). E ela que permite recuperar como sucesso uma chave
 * cujo efeito ja existe, em vez de reexecutar a mutacao.
 */
export type CalendarEffectEntityType =
  | "APPOINTMENT"
  | "APPOINTMENT_HOLD"
  | "TIME_BLOCK"
  // Goal009: a serie de atendimento e o efeito de uma unica mutacao, e e por
  // ela que a chave idempotente recupera os N atendimentos criados juntos.
  | "APPOINTMENT_SERIES";

export interface CalendarMutationEffect {
  entityType: CalendarEffectEntityType;
  entityId: string;
}

/**
 * Grava o resultado idempotente **dentro da transacao do efeito** (Goal008).
 *
 * A fonte oficial (Agenda Avenly) chama isto com o client transacional da
 * propria mutacao, de modo que efeito e resultado entram no mesmo commit. A
 * fonte externa nao tem transacao de banco para o efeito remoto e nao chama:
 * ali o resultado continua sendo gravado logo depois, como antes do Goal008.
 */
export type CalendarMutationCommit<TResult> = (
  transaction: Prisma.TransactionClient,
  outcome: { result: TResult; effect: CalendarMutationEffect },
) => Promise<void>;

export interface CalendarProvider {
  listServices(): Promise<CalendarServiceDefinition[]>;
  listAppointments(
    input: ListAppointmentsInput,
  ): Promise<CalendarAppointment[]>;
  getAppointment(appointmentId: string): Promise<CalendarAppointment>;
  getAvailability(input: GetAvailabilityInput): Promise<AvailableSlot[]>;
  createAppointment(
    input: CreateCalendarAppointmentInput,
    commit?: CalendarMutationCommit<CalendarAppointment>,
  ): Promise<CalendarAppointment>;
  rescheduleAppointment(
    input: RescheduleCalendarAppointmentInput,
    commit?: CalendarMutationCommit<CalendarAppointment>,
  ): Promise<CalendarAppointment>;
  cancelAppointment(
    input: CancelCalendarAppointmentInput,
    commit?: CalendarMutationCommit<CalendarAppointment>,
  ): Promise<CalendarAppointment>;
  changeAppointmentDuration(
    input: ChangeAppointmentDurationInput,
    commit?: CalendarMutationCommit<CalendarAppointment>,
  ): Promise<CalendarAppointment>;
  editAppointment(
    input: EditCalendarAppointmentInput,
    commit?: CalendarMutationCommit<CalendarAppointment>,
  ): Promise<CalendarAppointment>;
  /**
   * Holds (Goal008). Sao da Agenda Avenly: reservar um horario por minutos
   * depende da politica unica de escrita — mesma transacao, mesmo lock, mesmo
   * relogio — que nao existe do outro lado de uma chamada HTTP. A fonte
   * externa mantem a assinatura e recusa com erro proprio.
   */
  createHold(
    input: CreateCalendarHoldInput,
    commit?: CalendarMutationCommit<CalendarHold>,
  ): Promise<CalendarHold>;
  listHolds(): Promise<CalendarHold[]>;
  getHold(holdId: string): Promise<CalendarHold>;
  releaseHold(holdId: string): Promise<CalendarHold>;
}
