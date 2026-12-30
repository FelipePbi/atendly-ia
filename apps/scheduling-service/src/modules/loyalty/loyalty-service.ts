import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import type { InternalRequestContext } from "../../shared/auth/internal-auth.js";
import {
  addDays,
  instantToLocalDateTime,
} from "../../shared/date-time/calendar-date-time.js";
import { AppError } from "../../shared/errors/app-error.js";
import {
  actorFromContext,
  diffFields,
  recordActivity,
} from "../activity/activity-log.js";
import { setFinalValueWithin } from "../appointments/appointment-lifecycle-service.js";
import { databaseNow } from "../calendar/write-policy.js";
import { customerAreaCode, customerAreaHash } from "./customer-area-code.js";
import {
  type AccountAccess,
  accountAccess,
  cardHolderId,
  DETACHED,
  familyIds,
  lockLoyalty,
  openCardWithin,
  reopenCardWithin,
  restoreAppointmentWithin,
  settleCardWithin,
  stampsOf,
  tenantTimeZone,
} from "./loyalty-ledger.js";
import { type CardProjection, projectCards } from "./loyalty-projection.js";
import {
  type RewardState,
  rewardState,
  stampsExpireOn,
  visitsLeft,
} from "./loyalty-rules.js";
import { linkFriends } from "./referral-ledger.js";
import { money } from "./referral-rules.js";
import {
  REFERRAL_REWARD_PREFIX,
  type ReferralItem,
  ReferralService,
} from "./referral-service.js";

/**
 * O que a profissional faz na Fidelidade (D-247): montar o cartão, acompanhar,
 * corrigir selos e dar baixa em prêmio.
 */

/** Uma leitura nunca traz mais cartões que isto; `total` diz quantos há. */
export const LOYALTY_CARDS_LIMIT = 500;

export type RewardInput =
  | { kind: "DISCOUNT"; amount: number }
  | { kind: "SERVICE"; serviceId: string };

export interface ProgramInput {
  stampsRequired: number;
  reward: RewardInput;
  /** Vazio: todos os serviços contam. */
  eligibleServiceIds: string[];
  onTimeBonus: number;
  expiryNoticeDays: number;
  rewardValidDays: number;
  reminderLine: boolean;
  cardColor: string;
}

const PROGRAM_FIELDS = [
  "stampsRequired",
  "rewardName",
  "onTimeBonus",
  "expiryNoticeDays",
  "rewardValidDays",
  "reminderLine",
  "cardColor",
] as const;

const rewardInclude = {
  appointment: { select: { status: true, startAt: true } },
  customer: { select: { name: true } },
} satisfies Prisma.LoyaltyRewardInclude;

type RewardRow = Prisma.LoyaltyRewardGetPayload<{
  include: typeof rewardInclude;
}>;
type ProgramRow = Prisma.LoyaltyProgramGetPayload<object>;

export interface RewardItem {
  id: string;
  customerId: string;
  customerName: string | null;
  kind: "DISCOUNT" | "SERVICE" | "TEXT";
  /** Cartão completo, ou indicação (D-249). */
  origin: "CARD" | "REFERRAL";
  serviceId: string | null;
  name: string;
  amount: number | null;
  state: RewardState;
  issuedAt: string;
  expiresOn: string;
  appointmentId: string | null;
  /** Dia do atendimento em que foi usado ou está reservado. */
  appointmentDate: string | null;
}

export interface CardItem {
  id: string;
  customerId: string;
  customerName: string | null;
  stamps: number;
  stampsRequired: number;
  /** Visitas que faltam, voltando no prazo. */
  visitsLeft: number;
  rewardName: string;
  /** Sem visita até este dia, os selos vencem. */
  expiresOn: string;
  expiringSoon: boolean;
  /** Próximo horário marcado da dona ou de um dependente. */
  nextVisitDate: string | null;
  /** Dia em que completa pelos horários já marcados. */
  completesOn: string | null;
}

export interface AppointmentLoyalty {
  appointmentId: string;
  /** Prêmio deste atendimento: reservado ou já usado. */
  attached: RewardItem | null;
  /** O que a cliente pode usar agora, do que vence primeiro ao último. */
  available: RewardItem[];
  completesCard: boolean;
  /** Quem indicou, até a primeira visita dela (D-249). */
  referredBy: ReferralItem | null;
  canNoteReferral: boolean;
}

function programItem(row: ProgramRow) {
  return {
    id: row.id,
    stampsRequired: row.stampsRequired,
    reward: {
      kind: row.rewardKind as "DISCOUNT" | "SERVICE",
      serviceId: row.rewardServiceId,
      name: row.rewardName,
      amount: row.rewardAmount?.toNumber() ?? null,
    },
    eligibleServiceIds: row.eligibleServiceIds,
    onTimeBonus: row.onTimeBonus,
    expiryNoticeDays: row.expiryNoticeDays,
    rewardValidDays: row.rewardValidDays,
    reminderLine: row.reminderLine,
    cardColor: row.cardColor,
    activatedAt: row.activatedAt.toISOString(),
  };
}

export type ProgramItem = ReturnType<typeof programItem>;

export class LoyaltyService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly context: InternalRequestContext,
  ) {}

  private get tenantId(): string {
    return this.context.tenantId;
  }

  async program(): Promise<{ program: ProgramItem | null; openCards: number }> {
    const [program, openCards] = await Promise.all([
      this.current(this.prisma),
      this.prisma.loyaltyCard.count({
        where: { tenantId: this.tenantId, status: "OPEN" },
      }),
    ]);
    return { program: program ? programItem(program) : null, openCards };
  }

  /**
   * Grava a regra. Mudança cria uma versão nova: o cartão aberto termina na
   * antiga. Salvar sem mudar nada não cria versão.
   */
  async saveProgram(input: ProgramInput): Promise<ProgramItem> {
    const row = await this.locked(async (transaction, now) => {
      const data = await this.programData(transaction, input);
      const current = await this.current(transaction);
      if (current && sameProgram(current, data)) return current;
      if (current) {
        await transaction.loyaltyProgram.update({
          where: { tenantId_id: { tenantId: this.tenantId, id: current.id } },
          data: { endedAt: now },
        });
      }
      const created = await transaction.loyaltyProgram.create({
        data: {
          ...data,
          tenantId: this.tenantId,
          activatedAt: current?.activatedAt ?? now,
          createdAt: now,
          createdBy: this.context.userId,
        },
      });
      await recordActivity(transaction, this.tenantId, {
        actor: actorFromContext(this.context),
        area: "SETTINGS",
        action: current ? "loyalty.updated" : "loyalty.enabled",
        entityType: "loyaltyProgram",
        entityId: created.id,
        changes: diffFields(current, created, PROGRAM_FIELDS),
      });
      return created;
    });
    return programItem(row);
  }

  /** Nenhum cartão novo nasce; os abertos seguem até completar ou vencer. */
  async turnOff(): Promise<{ openCards: number }> {
    await this.locked(async (transaction, now) => {
      const current = await this.current(transaction);
      if (!current) return;
      await transaction.loyaltyProgram.update({
        where: { tenantId_id: { tenantId: this.tenantId, id: current.id } },
        data: { endedAt: now },
      });
      await recordActivity(transaction, this.tenantId, {
        actor: actorFromContext(this.context),
        area: "SETTINGS",
        action: "loyalty.disabled",
        entityType: "loyaltyProgram",
        entityId: current.id,
      });
    });
    return { openCards: (await this.program()).openCards };
  }

  /** Tela de abertura: prêmios a usar, cartões e a previsão do mês. */
  async overview() {
    const timeZone = await tenantTimeZone(this.prisma, this.tenantId);
    const now = await databaseNow(this.prisma);
    const today = instantToLocalDateTime(now, timeZone).date;
    const access = await accountAccess(this.prisma, this.tenantId);
    const [{ program, openCards }, rewards, cards] = await Promise.all([
      access.card
        ? this.program()
        : Promise.resolve({ program: null, openCards: 0 }),
      this.pendingRewards(today, timeZone, access),
      access.card
        ? this.cards(now, timeZone)
        : Promise.resolve({ items: [], projections: [] }),
    ]);
    const month = today.slice(0, 7);
    const completing = cards.projections.filter((card) =>
      card.completesOn?.startsWith(month),
    );
    const services = new Map(
      (
        await this.prisma.service.findMany({
          where: {
            tenantId: this.tenantId,
            id: {
              in: completing.flatMap((card) => card.rewardServiceId ?? []),
            },
          },
          select: {
            id: true,
            durationMinutes: true,
            price: true,
            priceType: true,
          },
        })
      ).map((service) => [service.id, service]),
    );
    let minutes = 0;
    let value = 0;
    for (const card of completing) {
      const service = card.rewardServiceId
        ? services.get(card.rewardServiceId)
        : undefined;
      minutes += service?.durationMinutes ?? 0;
      // Só o que tem preço certo: "a partir de" não vira número.
      value +=
        card.rewardAmount ??
        (service?.priceType === "FIXED" ? (service.price?.toNumber() ?? 0) : 0);
    }
    return {
      today,
      program,
      openCards,
      rewards,
      cards: cards.items,
      forecast: {
        month,
        rewards: completing.length,
        minutes,
        value: Math.round(value * 100) / 100,
      },
    };
  }

  /** Cartão, prêmios e extrato de uma cliente (ou de quem ela depende). */
  async customer(customerId: string) {
    const customer = await this.requireCustomer(customerId);
    // Cadastro novo de quem foi indicada pelo telefone já mostra o prêmio.
    await linkFriends(this.prisma, this.tenantId, [customerId]);
    const holderId = await cardHolderId(
      this.prisma,
      this.tenantId,
      customerId,
    );
    const holder =
      holderId === customerId ? customer : await this.requireCustomer(holderId);
    const timeZone = await tenantTimeZone(this.prisma, this.tenantId);
    const now = await databaseNow(this.prisma);
    const today = instantToLocalDateTime(now, timeZone).date;
    const access = await accountAccess(this.prisma, this.tenantId);
    const [program, cards, rewards, entries] = await Promise.all([
      access.card ? this.current(this.prisma) : null,
      access.card
        ? this.cards(now, timeZone, [holderId])
        : { items: [], projections: [] },
      this.prisma.loyaltyReward.findMany({
        where: {
          tenantId: this.tenantId,
          customerId: holderId,
          ...originFilter(access),
        },
        include: rewardInclude,
        orderBy: { issuedAt: "desc" },
        take: 20,
      }),
      access.card
        ? this.prisma.loyaltyEntry.findMany({
            where: {
              tenantId: this.tenantId,
              card: { customerId: holderId, ...CORRECTABLE_CARD },
            },
            include: { card: { select: { status: true } } },
            orderBy: { createdAt: "desc" },
            take: 60,
          })
        : [],
    ]);
    return {
      enabled: program !== null,
      holderId,
      holderName: holder.name,
      isDependent: holderId !== customerId,
      participates: holder.loyaltyOptOutAt === null,
      leftBy: holder.loyaltyOptOutBy as "CUSTOMER" | "OWNER" | null,
      card: cards.items[0] ?? null,
      rewards: rewards.map((row) => rewardItem(row, today, timeZone)),
      entries: entries.map((entry) => ({
        id: entry.id,
        kind: entry.kind as
          | "MANUAL"
          | "ON_TIME"
          | "REFERRAL"
          | "VISIT"
          | "WELCOME",
        quantity: entry.quantity,
        date:
          entry.visitDate ??
          instantToLocalDateTime(entry.createdAt, timeZone).date,
        reason: entry.reason,
        voided: entry.voidedAt !== null,
        voidReason: entry.voidReason as VoidReason | null,
        voidNote: entry.voidNote,
        voidedOn:
          entry.voidedAt &&
          instantToLocalDateTime(entry.voidedAt, timeZone).date,
        /** Do cartão que já completou, com o prêmio ainda por usar. */
        completedCard: entry.card.status === "COMPLETED",
      })),
    };
  }

  /**
   * Selo posto ou tirado à mão, sempre com o motivo. `requestKey` é do pedido,
   * não do selo: toque duplo e nova tentativa depois de rede lenta repetem a
   * chave, e o selo entra uma vez só.
   */
  async adjust(
    customerId: string,
    input: { quantity: number; reason: string; requestKey: string },
  ): Promise<void> {
    const customer = await this.requireCustomer(customerId);
    await this.locked(async (transaction, now) => {
      const repeated = await transaction.loyaltyEntry.findFirst({
        where: { tenantId: this.tenantId, requestKey: input.requestKey },
        select: { quantity: true, reason: true },
      });
      if (repeated) {
        if (
          repeated.quantity === input.quantity &&
          repeated.reason === input.reason
        ) {
          return;
        }
        // A resposta se perdeu, e ela mudou o número antes de tentar de novo:
        // calar daria a impressão de que o segundo valeu.
        throw new AppError(
          "LOYALTY_REQUEST_ALREADY_APPLIED",
          "The previous adjustment was already recorded.",
          409,
        );
      }
      const holderId = await cardHolderId(
        transaction,
        this.tenantId,
        customerId,
      );
      await this.requireParticipating(transaction, holderId);
      const card = await openCardWithin(transaction, this.tenantId, holderId);
      if (!card) {
        throw new AppError(
          "LOYALTY_NOT_ENABLED",
          "The loyalty program is not enabled.",
          409,
        );
      }
      const before = await stampsOf(transaction, this.tenantId, card.id);
      const after = before + input.quantity;
      if (after < 0 || after > card.program.stampsRequired) {
        throw new AppError(
          "LOYALTY_ADJUSTMENT_OUT_OF_RANGE",
          "The adjustment does not fit this card.",
          409,
          { stamps: before, stampsRequired: card.program.stampsRequired },
        );
      }
      await transaction.loyaltyEntry.create({
        data: {
          tenantId: this.tenantId,
          cardId: card.id,
          kind: "MANUAL",
          quantity: input.quantity,
          reason: input.reason,
          requestKey: input.requestKey,
          createdBy: this.context.userId,
        },
      });
      await settleCardWithin(transaction, this.tenantId, card.id, now);
      await recordActivity(transaction, this.tenantId, {
        actor: actorFromContext(this.context),
        area: "CUSTOMERS",
        action: "loyalty.adjusted",
        entityType: "loyaltyCard",
        entityId: card.id,
        entityLabel: customer.name,
        changes: [{ field: "stamps", before, after }],
        details: { reason: input.reason },
      });
    });
  }

  /**
   * Cancela um selo dado por engano. Ele não some: fica riscado no extrato, com
   * quem cancelou, quando e por quê. O extra por voltar no prazo cai junto com a
   * visita. Se o cartão tinha completado por causa dele, o prêmio ainda não
   * usado cai e o cartão volta a contar; prêmio usado não se desfaz por aqui.
   */
  async cancelStamp(
    entryId: string,
    reason: string,
  ): Promise<{ customerId: string }> {
    return this.locked(async (transaction, now) => {
      const { tenantId } = this;
      const entry = await transaction.loyaltyEntry.findFirst({
        where: { tenantId, id: entryId },
        include: {
          card: {
            include: {
              customer: { select: { name: true } },
              reward: {
                include: { appointment: { select: { status: true } } },
              },
            },
          },
        },
      });
      if (!entry) {
        throw new AppError(
          "LOYALTY_STAMP_NOT_FOUND",
          "Stamp was not found.",
          404,
        );
      }
      const { card } = entry;
      const done = { customerId: card.customerId };
      // Dois toques, ou duas pessoas: o primeiro cancelou.
      if (entry.voidedAt) return done;
      const today = instantToLocalDateTime(
        now,
        await tenantTimeZone(transaction, tenantId),
      ).date;
      if (
        !["OPEN", "COMPLETED"].includes(card.status) ||
        (card.status === "COMPLETED" &&
          card.reward &&
          rewardState(card.reward, today) === "USED")
      ) {
        throw new AppError(
          "LOYALTY_STAMP_SPENT",
          "This stamp belongs to a card whose reward was already used.",
          409,
        );
      }
      const together = await transaction.loyaltyEntry.findMany({
        where: {
          tenantId,
          voidedAt: null,
          OR: [
            { id: entry.id },
            ...(entry.kind === "VISIT" && entry.appointmentId
              ? [{ appointmentId: entry.appointmentId, kind: "ON_TIME" }]
              : []),
          ],
        },
        select: { id: true, quantity: true },
      });
      const before = await stampsOf(transaction, tenantId, card.id);
      const after =
        before - together.reduce((sum, item) => sum + item.quantity, 0);
      if (after < 0) {
        throw new AppError(
          "LOYALTY_ADJUSTMENT_OUT_OF_RANGE",
          "The card would end up with fewer than zero stamps.",
          409,
          { stamps: before },
        );
      }
      await transaction.loyaltyEntry.updateMany({
        where: { tenantId, id: { in: together.map((item) => item.id) } },
        data: {
          voidedAt: now,
          voidReason: "OWNER",
          voidedBy: this.context.userId,
          voidNote: reason,
        },
      });
      await reopenCardWithin(transaction, tenantId, card.id, now);
      // Cancelar uma correção que tirava selo pode completar o cartão.
      await settleCardWithin(transaction, tenantId, card.id, now);
      await recordActivity(transaction, tenantId, {
        actor: actorFromContext(this.context),
        area: "CUSTOMERS",
        action: "loyalty.stamp_cancelled",
        entityType: "loyaltyCard",
        entityId: card.id,
        entityLabel: card.customer.name,
        changes: [{ field: "stamps", before, after }],
        details: { reason },
      });
      return done;
    });
  }

  /**
   * Tira a cliente da Fidelidade ou a traz de volta. Os selos ficam guardados;
   * visita feita enquanto ela estava fora não conta depois.
   */
  async setParticipation(
    customerId: string,
    participates: boolean,
    by: "CUSTOMER" | "OWNER" = "OWNER",
  ): Promise<void> {
    const customer = await this.requireCustomer(customerId);
    await this.locked(async (transaction, now) => {
      const holderId = await cardHolderId(
        transaction,
        this.tenantId,
        customerId,
      );
      if (participates && by === "CUSTOMER") {
        // Quem a profissional tirou só volta pela mão dela.
        const removed = await transaction.customer.count({
          where: {
            tenantId: this.tenantId,
            id: holderId,
            loyaltyOptOutBy: "OWNER",
          },
        });
        if (removed > 0) {
          throw new AppError(
            "LOYALTY_REMOVED_BY_OWNER",
            "The professional removed this customer from the program.",
            409,
          );
        }
      }
      const changed = await transaction.customer.updateMany({
        where: {
          tenantId: this.tenantId,
          id: holderId,
          loyaltyOptOutAt: participates ? { not: null } : null,
        },
        data: participates
          ? {
              loyaltyOptOutAt: null,
              loyaltyOptOutBy: null,
              loyaltyReturnedAt: now,
            }
          : { loyaltyOptOutAt: now, loyaltyOptOutBy: by },
      });
      if (changed.count === 0) return;
      await recordActivity(transaction, this.tenantId, {
        actor: actorFromContext(this.context),
        area: "CUSTOMERS",
        action: participates ? "loyalty.rejoined" : "loyalty.left",
        entityType: "customer",
        entityId: holderId,
        entityLabel: customer.name,
        details: { by },
      });
    });
  }

  /**
   * Código do link pessoal da dona do cartão (D-247): o mesmo toda vez, até ser
   * trocado. Trocar faz o anterior parar de abrir.
   */
  async areaCode(
    customerId: string,
    { rotate = false }: { rotate?: boolean } = {},
  ): Promise<string> {
    const customer = await this.requireCustomer(customerId);
    return this.locked(async (transaction, now) => {
      const { tenantId } = this;
      const holderId = await cardHolderId(transaction, tenantId, customerId);
      await this.requireParticipating(transaction, holderId);
      const card = await openCardWithin(transaction, tenantId, holderId);
      if (!card) {
        // Desligado o cartão, o link só faz sentido com prêmio a usar ou com
        // a indicação ligada.
        const today = instantToLocalDateTime(
          now,
          await tenantTimeZone(transaction, tenantId),
        ).date;
        const rewards = await transaction.loyaltyReward.count({
          where: {
            tenantId,
            customerId: holderId,
            cancelledAt: null,
            expiresOn: { gte: today },
          },
        });
        const inviting = (await accountAccess(transaction, tenantId)).referral
          ? await transaction.referralProgram.count({
              where: { tenantId, enabled: true },
            })
          : 0;
        if (rewards === 0 && inviting === 0) {
          throw new AppError(
            "LOYALTY_NOT_ENABLED",
            "The loyalty program is not enabled.",
            409,
          );
        }
      }
      const where = {
        tenantId_customerId: { tenantId, customerId: holderId },
      };
      const current = await transaction.customerAreaLink.findUnique({ where });
      const version = (current?.version ?? 1) + (rotate && current ? 1 : 0);
      const code = customerAreaCode(tenantId, holderId, version);
      const tokenHash = customerAreaHash(code);
      if (current?.tokenHash !== tokenHash) {
        await transaction.customerAreaLink.upsert({
          where,
          create: { tenantId, customerId: holderId, tokenHash, version },
          update: { tokenHash, version, rotatedAt: now },
        });
      }
      if (rotate) {
        await recordActivity(transaction, tenantId, {
          actor: actorFromContext(this.context),
          area: "CUSTOMERS",
          action: "loyalty.link_rotated",
          entityType: "customer",
          entityId: holderId,
          entityLabel: customer.name,
        });
      }
      return code;
    });
  }

  /**
   * Dá baixa no prêmio (ou o reserva, se o horário ainda vem). O serviço que
   * sai de graça passa a custar zero no atendimento, para o Faturamento não o
   * somar; o desconto entra pelo valor final que a profissional confirmou.
   */
  async useReward(
    rewardId: string,
    input: { appointmentId: string; finalValue?: number; standalone?: boolean },
    action = "loyalty.reward_used",
  ): Promise<RewardItem> {
    const timeZone = await tenantTimeZone(this.prisma, this.tenantId);
    const row = await this.locked(async (transaction, now) => {
      const reward = await this.requireReward(transaction, rewardId);
      const appointment = await transaction.appointment.findFirst({
        where: { tenantId: this.tenantId, id: input.appointmentId },
        include: { items: { orderBy: { createdAt: "asc" } } },
      });
      if (!appointment) {
        throw new AppError(
          "APPOINTMENT_NOT_FOUND",
          "Appointment was not found.",
          404,
        );
      }
      const today = instantToLocalDateTime(now, timeZone).date;
      const day = instantToLocalDateTime(appointment.startAt, timeZone).date;
      if (
        rewardState(reward, today) !== "AVAILABLE" ||
        reward.expiresOn < day
      ) {
        throw new AppError(
          "LOYALTY_REWARD_NOT_AVAILABLE",
          "This reward cannot be used on this appointment.",
          409,
        );
      }
      if (!["CONFIRMED", "COMPLETED"].includes(appointment.status)) {
        throw new AppError(
          "LOYALTY_APPOINTMENT_NOT_ATTENDED",
          "A cancelled or missed appointment cannot use a reward.",
          409,
        );
      }
      const family = await familyIds(
        transaction,
        this.tenantId,
        reward.customerId,
      );
      if (!family.includes(appointment.customerId)) {
        throw new AppError(
          "LOYALTY_REWARD_WRONG_CUSTOMER",
          "This reward belongs to another customer.",
          409,
        );
      }
      const taken = await transaction.loyaltyReward.count({
        where: { tenantId: this.tenantId, appointmentId: appointment.id },
      });
      if (taken > 0) {
        throw new AppError(
          "LOYALTY_REWARD_ALREADY_ATTACHED",
          "This appointment already has a reward.",
          409,
        );
      }
      const free =
        reward.kind === "SERVICE"
          ? appointment.items.find(
              (item) => item.serviceId === reward.serviceId,
            )
          : undefined;
      const paid =
        appointment.items.length === 0 ||
        appointment.items.some((item) => item.id !== free?.id);
      if (!paid && !input.standalone) {
        throw new AppError(
          "LOYALTY_REWARD_NEEDS_PAID_SERVICE",
          "The reward goes along with a paid service.",
          409,
        );
      }
      if (free) {
        await transaction.appointmentItem.updateMany({
          where: { tenantId: this.tenantId, id: free.id },
          data: { priceTypeSnapshot: "FIXED", priceSnapshot: 0 },
        });
      }
      if (input.finalValue !== undefined) {
        await setFinalValueWithin(transaction, {
          tenantId: this.tenantId,
          appointmentId: appointment.id,
          amount: input.finalValue,
          actor: this.context.userId,
          now,
        });
      }
      const updated = await transaction.loyaltyReward.update({
        where: { tenantId_id: { tenantId: this.tenantId, id: reward.id } },
        data: {
          appointmentId: appointment.id,
          attachedAt: now,
          attachedBy: this.context.userId,
          itemId: free?.id ?? null,
          previousPriceType: free?.priceTypeSnapshot ?? null,
          previousPrice: free?.priceSnapshot ?? null,
          appliedFinalValue: input.finalValue ?? null,
          previousFinalValue:
            input.finalValue === undefined ? null : appointment.finalValue,
        },
        include: rewardInclude,
      });
      await this.logReward(transaction, action, updated);
      return updated;
    });
    return this.toRewardItem(row, timeZone);
  }

  /**
   * A IA guarda o prêmio para um horário que ainda vem, combinado com a
   * cliente. Ela não dá baixa em visita feita, não registra valor final e não
   * libera prêmio sem serviço pago. Repetir o pedido devolve o que já vale.
   */
  async reserveReward(
    rewardId: string,
    appointmentId: string,
  ): Promise<RewardItem> {
    if (rewardId.startsWith(REFERRAL_REWARD_PREFIX)) {
      return this.reserveReward(
        await new ReferralService(this.prisma, this.context).rewardFor(
          rewardId,
          appointmentId,
        ),
        appointmentId,
      );
    }
    const [reward, appointment, now] = await Promise.all([
      this.prisma.loyaltyReward.findFirst({
        where: { tenantId: this.tenantId, id: rewardId },
        include: rewardInclude,
      }),
      this.prisma.appointment.findFirst({
        where: { tenantId: this.tenantId, id: appointmentId },
        select: { status: true, startAt: true },
      }),
      databaseNow(this.prisma),
    ]);
    if (
      reward?.appointmentId === appointmentId &&
      appointment?.status === "CONFIRMED"
    ) {
      return this.toRewardItem(
        reward,
        await tenantTimeZone(this.prisma, this.tenantId),
      );
    }
    if (
      appointment &&
      (appointment.status !== "CONFIRMED" || appointment.startAt <= now)
    ) {
      throw new AppError(
        "LOYALTY_APPOINTMENT_NOT_UPCOMING",
        "A reward can only be reserved for an upcoming appointment.",
        409,
      );
    }
    return this.useReward(
      rewardId,
      { appointmentId },
      "loyalty.reward_reserved",
    );
  }

  /** Baixa por engano: o prêmio volta, e o atendimento volta ao que era. */
  async undoReward(rewardId: string): Promise<RewardItem> {
    const timeZone = await tenantTimeZone(this.prisma, this.tenantId);
    const row = await this.locked(async (transaction) => {
      const reward = await this.requireReward(transaction, rewardId);
      if (reward.cancelledAt || !reward.appointmentId) {
        throw new AppError(
          "LOYALTY_REWARD_NOT_ATTACHED",
          "This reward is not on any appointment.",
          409,
        );
      }
      await restoreAppointmentWithin(transaction, this.tenantId, reward);
      const updated = await transaction.loyaltyReward.update({
        where: { tenantId_id: { tenantId: this.tenantId, id: reward.id } },
        data: DETACHED,
        include: rewardInclude,
      });
      await this.logReward(transaction, "loyalty.reward_undone", updated);
      return updated;
    });
    return this.toRewardItem(row, timeZone);
  }

  /** Etiquetas dos atendimentos na agenda do dia e no detalhe. */
  async appointments(ids: string[]): Promise<AppointmentLoyalty[]> {
    const appointments = await this.prisma.appointment.findMany({
      where: { tenantId: this.tenantId, id: { in: ids } },
      select: { id: true, customerId: true, startAt: true, status: true },
    });
    if (appointments.length === 0) return [];
    // Antes dos prêmios: ligar a amiga à indicação pode liberar o dela.
    const referrals = await new ReferralService(
      this.prisma,
      this.context,
    ).appointments(appointments);
    const timeZone = await tenantTimeZone(this.prisma, this.tenantId);
    const now = await databaseNow(this.prisma);
    const today = instantToLocalDateTime(now, timeZone).date;
    const customerIds = [...new Set(appointments.map((row) => row.customerId))];
    const relations = await this.prisma.customerRelation.findMany({
      where: {
        tenantId: this.tenantId,
        customerId: { in: customerIds },
        status: "CONFIRMED",
      },
      select: { customerId: true, relatedCustomerId: true },
    });
    const holders = new Map(
      relations.map((row) => [row.customerId, row.relatedCustomerId]),
    );
    const holderOf = (customerId: string) =>
      holders.get(customerId) ?? customerId;
    const holderIds = [...new Set(customerIds.map(holderOf))];
    const access = await accountAccess(this.prisma, this.tenantId);
    const [rows, projections] = await Promise.all([
      this.prisma.loyaltyReward.findMany({
        where: {
          tenantId: this.tenantId,
          customerId: { in: holderIds },
          cancelledAt: null,
          ...originFilter(access),
        },
        include: rewardInclude,
        orderBy: [{ expiresOn: "asc" }, { issuedAt: "asc" }],
      }),
      projectCards(this.prisma, {
        tenantId: this.tenantId,
        timeZone,
        holderIds,
        until: new Date(
          Math.max(...appointments.map((row) => row.startAt.getTime())),
        ),
      }),
    ]);
    const completing = new Set(
      projections.flatMap((card) => card.completingAppointmentId ?? []),
    );
    return appointments.map((appointment) => {
      const mine = rows.filter(
        (row) => row.customerId === holderOf(appointment.customerId),
      );
      const day = instantToLocalDateTime(appointment.startAt, timeZone).date;
      const attached = mine.find(
        (row) => row.appointmentId === appointment.id,
      );
      const usable = ["CONFIRMED", "COMPLETED"].includes(appointment.status);
      return {
        appointmentId: appointment.id,
        attached:
          attached && usable ? rewardItem(attached, today, timeZone) : null,
        available:
          attached || !usable
            ? []
            : mine
                .filter(
                  (row) =>
                    rewardState(row, today) === "AVAILABLE" &&
                    row.expiresOn >= day,
                )
                .map((row) => rewardItem(row, today, timeZone)),
        completesCard: access.card && completing.has(appointment.id),
        referredBy: referrals.get(appointment.id)?.referredBy ?? null,
        canNoteReferral:
          referrals.get(appointment.id)?.canNoteReferral ?? false,
      };
    });
  }

  private async cards(now: Date, timeZone: string, holderIds?: string[]) {
    const today = instantToLocalDateTime(now, timeZone).date;
    const monthEnd = new Date(now.getTime() + 62 * 86_400_000);
    const [projections, program] = await Promise.all([
      projectCards(this.prisma, {
        tenantId: this.tenantId,
        timeZone,
        holderIds,
        until: monthEnd,
      }),
      this.current(this.prisma),
    ]);
    const items = projections
      .map((card) => cardItem(card, today, program?.expiryNoticeDays ?? 30))
      .sort(
        (left, right) =>
          left.visitsLeft - right.visitsLeft ||
          left.stampsRequired -
            left.stamps -
            (right.stampsRequired - right.stamps) ||
          (left.customerName ?? "").localeCompare(
            right.customerName ?? "",
            "pt-BR",
          ),
      )
      .slice(0, LOYALTY_CARDS_LIMIT);
    return { items, projections };
  }

  private async pendingRewards(
    today: string,
    timeZone: string,
    access: AccountAccess,
  ): Promise<RewardItem[]> {
    const rows = await this.prisma.loyaltyReward.findMany({
      where: {
        tenantId: this.tenantId,
        cancelledAt: null,
        ...originFilter(access),
        OR: [
          { expiresOn: { gte: today } },
          { appointment: { status: "CONFIRMED" } },
        ],
      },
      include: rewardInclude,
      orderBy: [{ expiresOn: "asc" }, { issuedAt: "asc" }],
    });
    return rows
      .map((row) => rewardItem(row, today, timeZone))
      .filter((row) => ["AVAILABLE", "RESERVED"].includes(row.state));
  }

  private async programData(
    transaction: Prisma.TransactionClient,
    input: ProgramInput,
  ) {
    const wanted = [
      ...new Set([
        ...input.eligibleServiceIds,
        ...(input.reward.kind === "SERVICE" ? [input.reward.serviceId] : []),
      ]),
    ];
    const services = await transaction.service.findMany({
      where: { tenantId: this.tenantId, id: { in: wanted } },
      select: { id: true, name: true, active: true },
    });
    if (services.length !== wanted.length) {
      throw new AppError("SERVICE_NOT_FOUND", "Service was not found.", 404);
    }
    const { reward } = input;
    const service =
      reward.kind === "SERVICE"
        ? services.find((row) => row.id === reward.serviceId)
        : undefined;
    if (service && !service.active) {
      throw new AppError(
        "LOYALTY_REWARD_SERVICE_INACTIVE",
        "The reward service is not active.",
        409,
      );
    }
    return {
      stampsRequired: input.stampsRequired,
      rewardKind: reward.kind,
      rewardServiceId: service?.id ?? null,
      rewardName:
        reward.kind === "DISCOUNT"
          ? `Desconto de ${money(reward.amount)}`
          : (service?.name ?? ""),
      rewardAmount:
        reward.kind === "DISCOUNT" ? new Prisma.Decimal(reward.amount) : null,
      eligibleServiceIds: [...new Set(input.eligibleServiceIds)].sort(),
      onTimeBonus: input.onTimeBonus,
      expiryNoticeDays: input.expiryNoticeDays,
      rewardValidDays: input.rewardValidDays,
      reminderLine: input.reminderLine,
      cardColor: input.cardColor.toLowerCase(),
    };
  }

  private current(database: Pick<PrismaClient, "loyaltyProgram">) {
    return database.loyaltyProgram.findFirst({
      where: { tenantId: this.tenantId, endedAt: null },
    });
  }

  /** Uma escrita da Fidelidade por vez no negócio. */
  private locked<T>(
    work: (transaction: Prisma.TransactionClient, now: Date) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(async (transaction) => {
      await lockLoyalty(transaction, this.tenantId);
      return work(transaction, await databaseNow(transaction));
    });
  }

  private async requireCustomer(id: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { tenantId: this.tenantId, id },
      select: {
        id: true,
        name: true,
        loyaltyOptOutAt: true,
        loyaltyOptOutBy: true,
      },
    });
    if (!customer) {
      throw new AppError("CUSTOMER_NOT_FOUND", "Customer was not found.", 404);
    }
    return customer;
  }

  private async requireParticipating(
    transaction: Prisma.TransactionClient,
    holderId: string,
  ): Promise<void> {
    const out = await transaction.customer.count({
      where: {
        tenantId: this.tenantId,
        id: holderId,
        loyaltyOptOutAt: { not: null },
      },
    });
    if (out > 0) {
      throw new AppError(
        "LOYALTY_NOT_PARTICIPATING",
        "This customer left the loyalty program.",
        409,
      );
    }
  }

  private async requireReward(
    transaction: Prisma.TransactionClient,
    id: string,
  ): Promise<RewardRow> {
    const reward = await transaction.loyaltyReward.findFirst({
      where: { tenantId: this.tenantId, id },
      include: rewardInclude,
    });
    if (!reward) {
      throw new AppError(
        "LOYALTY_REWARD_NOT_FOUND",
        "Reward was not found.",
        404,
      );
    }
    return reward;
  }

  private async toRewardItem(
    row: RewardRow,
    timeZone: string,
  ): Promise<RewardItem> {
    const now = await databaseNow(this.prisma);
    return rewardItem(row, instantToLocalDateTime(now, timeZone).date, timeZone);
  }

  private logReward(
    transaction: Prisma.TransactionClient,
    action: string,
    reward: RewardRow,
  ): Promise<void> {
    return recordActivity(transaction, this.tenantId, {
      actor: actorFromContext(this.context),
      area: "CUSTOMERS",
      action,
      entityType: "loyaltyReward",
      entityId: reward.id,
      entityLabel: reward.customer.name,
      details: { reward: reward.name },
    });
  }
}

type VoidReason =
  | "APPOINTMENT_DELETED"
  | "NO_SHOW"
  | "OWNER"
  | "REFERRAL_UNDONE";

/**
 * Cartões em que ainda dá para cancelar selo: o aberto e o que completou com o
 * prêmio por usar. O engano que completa o cartão só aparece depois disso.
 */
const CORRECTABLE_CARD: Prisma.LoyaltyCardWhereInput = {
  OR: [
    { status: "OPEN" },
    {
      status: "COMPLETED",
      reward: {
        cancelledAt: null,
        OR: [
          { appointmentId: null },
          { appointment: { status: { not: "COMPLETED" } } },
        ],
      },
    },
  ],
};

/** Prêmio de função desligada fica guardado, sem aparecer (D-250). */
function originFilter(access: AccountAccess): Prisma.LoyaltyRewardWhereInput {
  if (access.card && access.referral) return {};
  if (access.card) return { referralSide: null };
  if (access.referral) return { referralSide: { not: null } };
  return { id: { in: [] } };
}

function sameProgram(
  current: ProgramRow,
  next: Omit<
    ProgramRow,
    "activatedAt" | "createdAt" | "createdBy" | "endedAt" | "id" | "tenantId"
  >,
): boolean {
  return (Object.keys(next) as Array<keyof typeof next>).every(
    (key) => String(current[key] ?? "") === String(next[key] ?? ""),
  );
}

function cardItem(
  card: CardProjection,
  today: string,
  noticeDays: number,
): CardItem {
  const expiresOn = stampsExpireOn(card.lastStampDate);
  return {
    id: card.cardId,
    customerId: card.customerId,
    customerName: card.customerName,
    stamps: card.stamps,
    stampsRequired: card.stampsRequired,
    visitsLeft: visitsLeft(card.stamps, card.stampsRequired, card.onTimeBonus),
    rewardName: card.rewardName,
    expiresOn,
    expiringSoon: card.stamps > 0 && expiresOn <= addDays(today, noticeDays),
    nextVisitDate: card.nextVisitDate,
    completesOn: card.completesOn,
  };
}

function rewardItem(
  row: RewardRow,
  today: string,
  timeZone: string,
): RewardItem {
  const state = rewardState(row, today);
  const attached = state === "RESERVED" || state === "USED";
  return {
    id: row.id,
    customerId: row.customerId,
    customerName: row.customer.name,
    kind: row.kind as RewardItem["kind"],
    origin: row.referralSide ? "REFERRAL" : "CARD",
    serviceId: row.serviceId,
    name: row.name,
    amount: row.amount?.toNumber() ?? null,
    state,
    issuedAt: row.issuedAt.toISOString(),
    expiresOn: row.expiresOn,
    appointmentId: attached ? row.appointmentId : null,
    appointmentDate:
      attached && row.appointment
        ? instantToLocalDateTime(row.appointment.startAt, timeZone).date
        : null,
  };
}
