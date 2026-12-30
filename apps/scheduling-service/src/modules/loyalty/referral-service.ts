import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import type { InternalRequestContext } from "../../shared/auth/internal-auth.js";
import {
  addDays,
  instantToLocalDateTime,
} from "../../shared/date-time/calendar-date-time.js";
import { ALL_TENANTS, withDbScope } from "../../shared/db-scope.js";
import { AppError } from "../../shared/errors/app-error.js";
import {
  normalizePhone,
  phoneEquivalenceCandidates,
} from "../../shared/phone/phone.js";
import { actorFromContext, recordActivity } from "../activity/activity-log.js";
import { databaseNow } from "../calendar/write-policy.js";
import { appointmentValueCents } from "../revenue/revenue-report.js";
import { type AreaLook, lookOf } from "./customer-area-look.js";
import {
  accountAccess,
  cardHolderId,
  familyIds,
  lockLoyalty,
  tenantTimeZone,
} from "./loyalty-ledger.js";
import {
  giveFriendWithin,
  giveReferrerWithin,
  linkFriends,
  linkFriendWithin,
  releaseReferrerWithin,
  takeBackWithin,
} from "./referral-ledger.js";
import {
  ASK_REFERRAL_DAYS,
  foldCode,
  INVITE_CODE_PATTERN,
  LATE_REFERRAL_DAYS,
  money,
  newInviteCode,
  newShareCode,
  offerText,
  readTerms,
  stampsName,
} from "./referral-rules.js";

/**
 * Indique e ganhe (D-249): a recompensa que a profissional escolhe, o convite
 * de cada cliente e os três jeitos de registrar quem veio por quem — link,
 * conversa e à mão.
 */

const LIST_LIMIT = 200;
const QUESTIONS_LIMIT = 20;
/** Prêmio de quem ainda não é cliente: só existe de verdade no agendamento. */
export const REFERRAL_REWARD_PREFIX = "referral:";

type Transaction = Prisma.TransactionClient;
type Database = PrismaClient | Transaction;
type ProgramRow = Prisma.ReferralProgramGetPayload<object>;
type ReferralRow = Prisma.ReferralGetPayload<object>;
type Status = "COMPLETED" | "CONFIRMED" | "PENDING";

export type ReferralRewardInput =
  | { kind: "DISCOUNT"; amount: number }
  | { kind: "SERVICE"; serviceId: string }
  | { kind: "STAMPS"; stamps: number }
  | { kind: "TEXT"; text: string };

export interface ReferralProgramInput {
  friend: ReferralRewardInput;
  referrer: ReferralRewardInput;
  rewardValidDays: number;
}

export interface ReferralItem {
  id: string;
  status: Status;
  source: "CONVERSATION" | "LINK" | "OWNER";
  friendCustomerId: string | null;
  friendName: string | null;
  referrerId: string | null;
  referrerName: string | null;
  /** Nome que a amiga disse, enquanto falta escolher quem foi. */
  claimedName: string | null;
  registeredOn: string;
  cameOn: string | null;
  /** Quanto ela já deixou, só no que está concluído. */
  revenue: number;
}

/** Quem indicou: escolhida na lista ou pelo código que a amiga trouxe. */
export type ReferrerChoice =
  | { referrerId: string }
  | { referrerCode: string };

/** O link do convite e o código para dizer em voz alta. */
export interface InviteCodes {
  code: string;
  shareCode: string;
}

export interface ConversationReferral {
  friendOffer: string | null;
  friendKind: ReferralRewardInput["kind"] | null;
  referrerOffer: string | null;
  /** Situação de quem escreve, como amiga indicada. */
  status: "CONFIRMED" | "ELIGIBLE" | "NONE" | "PENDING";
  /** A cliente que pode mandar o convite às amigas. */
  inviterId: string | null;
  /** O benefício de quem ainda não é cliente. */
  reward: {
    id: string;
    name: string;
    kind: "DISCOUNT" | "SERVICE" | "TEXT";
    serviceId: string | null;
    amount: number | null;
    expiresOn: string;
    reservedFor: null;
  } | null;
}

function programItem(row: ProgramRow) {
  return {
    enabled: row.enabled,
    friend: readTerms(row.friendReward),
    referrer: readTerms(row.referrerReward),
    rewardValidDays: row.rewardValidDays,
  };
}

export class ReferralService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly context: InternalRequestContext,
  ) {}

  private get tenantId(): string {
    return this.context.tenantId;
  }

  // --- Regra ----------------------------------------------------------------

  async program() {
    const row = await this.prisma.referralProgram.findUnique({
      where: { tenantId: this.tenantId },
    });
    return { program: row && programItem(row) };
  }

  /** Vale para as próximas indicações; as registradas guardam a regra delas. */
  async saveProgram(input: ReferralProgramInput) {
    const { tenantId } = this;
    const row = await this.locked(async (transaction, now) => {
      const data = {
        enabled: true,
        friendReward: await this.termsOf(transaction, input.friend),
        referrerReward: await this.termsOf(transaction, input.referrer),
        rewardValidDays: input.rewardValidDays,
        updatedBy: this.context.userId,
      };
      const current = await transaction.referralProgram.findUnique({
        where: { tenantId },
      });
      const saved = await transaction.referralProgram.upsert({
        where: { tenantId },
        create: { tenantId, ...data, activatedAt: now },
        update: { ...data, ...(current?.enabled ? {} : { activatedAt: now }) },
      });
      await this.log(
        transaction,
        current?.enabled ? "referral.updated" : "referral.enabled",
        { area: "SETTINGS", entityId: tenantId },
      );
      return saved;
    });
    return { program: programItem(row) };
  }

  /** Nenhuma indicação nova; as registradas ainda premiam quem indicou. */
  async turnOff() {
    await this.locked(async (transaction) => {
      const off = await transaction.referralProgram.updateMany({
        where: { tenantId: this.tenantId, enabled: true },
        data: { enabled: false },
      });
      if (off.count === 0) return;
      await this.log(transaction, "referral.disabled", {
        area: "SETTINGS",
        entityId: this.tenantId,
      });
    });
    return this.program();
  }

  // --- Convite --------------------------------------------------------------

  /** Os mesmos códigos toda vez, da responsável quando ela depende de alguém. */
  async inviteCodes(customerId: string): Promise<InviteCodes> {
    const { tenantId } = this;
    await this.requireCustomer(this.prisma, customerId);
    return this.locked(async (transaction) => {
      await this.requireProgram(transaction);
      const holderId = await cardHolderId(transaction, tenantId, customerId);
      const holder = await this.requireCustomer(transaction, holderId);
      if (holder.loyaltyOptOutAt) {
        throw new AppError(
          "LOYALTY_NOT_PARTICIPATING",
          "This customer left the loyalty program.",
          409,
        );
      }
      const where = {
        tenantId_customerId: { tenantId, customerId: holderId },
      };
      const invite = await transaction.referralInvite.upsert({
        where,
        create: { tenantId, customerId: holderId, code: newInviteCode() },
        update: {},
      });
      const { code } = invite;
      if (invite.shareCode) return { code, shareCode: invite.shareCode };
      // A trava do negócio está tomada: quem não existe agora não aparece
      // antes de gravar.
      let shareCode = newShareCode(holder.name);
      while (
        (await transaction.referralInvite.count({
          where: { tenantId, shareCode },
        })) > 0
      ) {
        shareCode = newShareCode(holder.name);
      }
      await transaction.referralInvite.update({ where, data: { shareCode } });
      return { code, shareCode };
    });
  }

  // --- Quem veio por quem ---------------------------------------------------

  /** O que espera a profissional: "qual Maria?" e "alguém indicou?". */
  async questions() {
    const { tenantId } = this;
    const [timeZone, now, program, pending] = await Promise.all([
      tenantTimeZone(this.prisma, tenantId),
      databaseNow(this.prisma),
      this.prisma.referralProgram.findUnique({ where: { tenantId } }),
      this.prisma.referral.findMany({
        where: { tenantId, status: "PENDING" },
        include: { friend: { select: { name: true } } },
        orderBy: { createdAt: "asc" },
        take: LIST_LIMIT,
      }),
    ]);
    return {
      pending: pending.map((row) => ({
        id: row.id,
        friendCustomerId: row.friendCustomerId,
        friendName: row.friend?.name ?? row.friendName,
        claimedName: row.claimedName,
        registeredOn: instantToLocalDateTime(row.createdAt, timeZone).date,
      })),
      firstVisits: program?.enabled
        ? await this.unexplainedFirstVisits(program.activatedAt, now, timeZone)
        : [],
    };
  }

  private async unexplainedFirstVisits(
    activatedAt: Date,
    now: Date,
    timeZone: string,
  ) {
    const { tenantId } = this;
    const since = new Date(
      Math.max(
        activatedAt.getTime(),
        now.getTime() - ASK_REFERRAL_DAYS * 86_400_000,
      ),
    );
    const customers = await this.prisma.customer.findMany({
      where: {
        tenantId,
        referredBy: null,
        // Filho de cliente não chegou por indicação.
        relations: { none: { status: "CONFIRMED" } },
        appointments: {
          some: { status: "COMPLETED", startAt: { gte: since }, endAt: { lt: now } },
          none: { status: "COMPLETED", startAt: { lt: since } },
        },
      },
      select: {
        id: true,
        name: true,
        normalizedPhone: true,
        appointments: {
          where: { status: "COMPLETED" },
          orderBy: { startAt: "asc" },
          take: 1,
          select: { id: true, startAt: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: QUESTIONS_LIMIT,
    });
    const asked = [];
    for (const customer of customers) {
      const [visit] = customer.appointments;
      const seen = await this.firstVisitAt(
        this.prisma,
        customer.id,
        customer.normalizedPhone,
      );
      // O mesmo número já tinha sido atendido com outro cadastro.
      if (!visit || !seen || seen < since) continue;
      asked.push({
        customerId: customer.id,
        customerName: customer.name,
        appointmentId: visit.id,
        visitedOn: instantToLocalDateTime(visit.startAt, timeZone).date,
      });
    }
    return asked;
  }

  async overview() {
    const { tenantId } = this;
    await linkFriends(this.prisma, tenantId);
    const [{ program }, questions, timeZone, rows] = await Promise.all([
      this.program(),
      this.questions(),
      tenantTimeZone(this.prisma, tenantId),
      this.prisma.referral.findMany({
        where: { tenantId, status: { in: ["CONFIRMED", "COMPLETED"] } },
        include: itemInclude,
        orderBy: { createdAt: "desc" },
      }),
    ]);
    const revenue = await this.revenueByCustomer(
      rows.flatMap((row) => row.friendCustomerId ?? []),
    );
    const items = rows.map((row) => referralItem(row, timeZone, revenue));
    const ranking = new Map<
      string,
      { customerId: string; name: string | null; came: number; waiting: number; revenue: number }
    >();
    for (const item of items) {
      if (!item.referrerId) continue;
      const line = ranking.get(item.referrerId) ?? {
        customerId: item.referrerId,
        name: item.referrerName,
        came: 0,
        waiting: 0,
        revenue: 0,
      };
      if (item.status === "COMPLETED") line.came += 1;
      else line.waiting += 1;
      line.revenue = roundMoney(line.revenue + item.revenue);
      ranking.set(item.referrerId, line);
    }
    return {
      program,
      questions,
      totals: {
        came: items.filter((item) => item.status === "COMPLETED").length,
        waiting: items.filter((item) => item.status === "CONFIRMED").length,
        revenue: roundMoney(
          items.reduce((sum, item) => sum + item.revenue, 0),
        ),
      },
      ranking: [...ranking.values()]
        .sort(
          (left, right) =>
            right.came - left.came ||
            right.waiting - left.waiting ||
            (left.name ?? "").localeCompare(right.name ?? "", "pt-BR"),
        )
        .slice(0, LIST_LIMIT),
      items: items.slice(0, LIST_LIMIT),
    };
  }

  /** O que o perfil mostra: por quem veio e quem indicou. */
  async customer(customerId: string) {
    const { tenantId } = this;
    const customer = await this.requireCustomer(this.prisma, customerId);
    await linkFriends(this.prisma, tenantId, [customerId]);
    const [timeZone, now, program, mine, referred] = await Promise.all([
      tenantTimeZone(this.prisma, tenantId),
      databaseNow(this.prisma),
      this.prisma.referralProgram.findUnique({ where: { tenantId } }),
      this.prisma.referral.findFirst({
        where: {
          tenantId,
          friendCustomerId: customerId,
          status: { not: "DISMISSED" },
        },
        include: itemInclude,
      }),
      this.prisma.referral.findMany({
        where: {
          tenantId,
          referrerId: customerId,
          status: { in: ["CONFIRMED", "COMPLETED"] },
        },
        include: itemInclude,
        orderBy: { createdAt: "desc" },
        take: LIST_LIMIT,
      }),
    ]);
    const enabled = program?.enabled ?? false;
    const revenue = await this.revenueByCustomer(
      referred.flatMap((row) => row.friendCustomerId ?? []),
    );
    return {
      enabled,
      canInvite: enabled && !customer.loyaltyOptOutAt,
      referredBy: mine && referralItem(mine, timeZone, new Map()),
      canNote:
        enabled &&
        !mine &&
        (await this.isNew(this.prisma, customer, now)),
      referred: referred.map((row) => referralItem(row, timeZone, revenue)),
    };
  }

  /** Quem indicou, por atendimento: aparece até a primeira visita dela. */
  async appointments(
    rows: Array<{
      id: string;
      customerId: string;
      startAt: Date;
      status: string;
    }>,
  ): Promise<
    Map<string, { referredBy: ReferralItem | null; canNoteReferral: boolean }>
  > {
    const { tenantId } = this;
    const found = new Map<
      string,
      { referredBy: ReferralItem | null; canNoteReferral: boolean }
    >();
    const customerIds = [...new Set(rows.map((row) => row.customerId))];
    if (
      customerIds.length === 0 ||
      !(await accountAccess(this.prisma, tenantId)).referral
    ) {
      return found;
    }
    await linkFriends(this.prisma, tenantId, customerIds);
    const [timeZone, now, program, referrals, attended, dependents] =
      await Promise.all([
        tenantTimeZone(this.prisma, tenantId),
        databaseNow(this.prisma),
        this.prisma.referralProgram.findUnique({ where: { tenantId } }),
        this.prisma.referral.findMany({
          where: { tenantId, friendCustomerId: { in: customerIds } },
          include: itemInclude,
        }),
        this.prisma.appointment.groupBy({
          by: ["customerId"],
          where: {
            tenantId,
            customerId: { in: customerIds },
            status: "COMPLETED",
          },
          _min: { startAt: true },
        }),
        this.prisma.customerRelation.findMany({
          where: {
            tenantId,
            customerId: { in: customerIds },
            status: "CONFIRMED",
          },
          select: { customerId: true },
        }),
      ]);
    const first = new Map(
      attended.map((row) => [row.customerId, row._min.startAt]),
    );
    const guarded = new Set(dependents.map((row) => row.customerId));
    const oldest = lateLimit(now);
    for (const row of rows) {
      if (!["CONFIRMED", "COMPLETED"].includes(row.status)) continue;
      const referral = referrals.find(
        (item) => item.friendCustomerId === row.customerId,
      );
      const firstVisit = first.get(row.customerId);
      const isFirst = !firstVisit || firstVisit >= row.startAt;
      const shown =
        referral &&
        referral.status !== "DISMISSED" &&
        (referral.completedAppointmentId === row.id ||
          (referral.status !== "COMPLETED" && isFirst));
      const canNoteReferral =
        (program?.enabled ?? false) &&
        !referral &&
        isFirst &&
        !guarded.has(row.customerId) &&
        (!firstVisit || firstVisit >= oldest);
      if (shown || canNoteReferral) {
        found.set(row.id, {
          referredBy: shown ? referralItem(referral, timeZone, new Map()) : null,
          canNoteReferral,
        });
      }
    }
    return found;
  }

  /** À mão: a profissional diz quem indicou. */
  async register(
    input: { friendCustomerId: string } & ReferrerChoice,
  ): Promise<ReferralItem> {
    const { tenantId } = this;
    const timeZone = await tenantTimeZone(this.prisma, tenantId);
    return this.locked(async (transaction, now) => {
      const friend = await this.requireCustomer(
        transaction,
        input.friendCustomerId,
      );
      const referrerId = await this.referrerFrom(transaction, input);
      const program = await this.requireProgram(transaction);
      const existing = await this.referralOf(transaction, friend);
      if (existing && ["CONFIRMED", "COMPLETED"].includes(existing.status)) {
        throw new AppError(
          "REFERRAL_ALREADY_REGISTERED",
          "The first registered referral is the one that counts.",
          409,
        );
      }
      if (!(await this.isNew(transaction, friend, now))) {
        throw notNew();
      }
      await this.requireReferrer(transaction, referrerId, {
        customerId: friend.id,
        phone: friend.normalizedPhone,
      });
      const row = existing
        ? await transaction.referral.update({
            where: { tenantId_id: { tenantId, id: existing.id } },
            data: {
              friendCustomerId: friend.id,
              ...(existing.status === "DISMISSED" ? termsData(program) : {}),
            },
          })
        : await transaction.referral.create({
            data: {
              tenantId,
              friendCustomerId: friend.id,
              friendPhone: friend.normalizedPhone,
              friendName: friend.name,
              source: "OWNER",
              status: "PENDING",
              createdBy: this.context.userId,
              ...termsData(program),
            },
          });
      return this.confirmWithin(transaction, row, referrerId, now, timeZone);
    });
  }

  /** A amiga disse um nome; a profissional escolhe qual cliente é. */
  async resolve(
    referralId: string,
    choice: ReferrerChoice,
  ): Promise<ReferralItem> {
    const { tenantId } = this;
    // Ela pode ter virado cliente depois da conversa: o benefício sai já.
    await linkFriends(this.prisma, tenantId);
    const timeZone = await tenantTimeZone(this.prisma, tenantId);
    return this.locked(async (transaction, now) => {
      const row = await this.requireReferral(transaction, referralId);
      if (row.status !== "PENDING") {
        throw new AppError(
          "REFERRAL_ALREADY_REGISTERED",
          "The first registered referral is the one that counts.",
          409,
        );
      }
      const seen = await this.firstVisitAt(
        transaction,
        row.friendCustomerId,
        row.friendPhone,
      );
      if (seen && seen < lateLimit(now)) throw notNew();
      const referrerId = await this.referrerFrom(transaction, choice);
      await this.requireReferrer(transaction, referrerId, {
        customerId: row.friendCustomerId,
        phone: row.friendPhone,
      });
      return this.confirmWithin(transaction, row, referrerId, now, timeZone);
    });
  }

  /**
   * Era a outra Maria. Só a profissional troca. O que a primeira ganhou e não
   * usou passa para a certa; o que ela já usou fica com ela, e a certa recebe o
   * dela do mesmo jeito. A amiga não perde nada.
   */
  async changeReferrer(
    referralId: string,
    choice: ReferrerChoice,
  ): Promise<ReferralItem> {
    const { tenantId } = this;
    const timeZone = await tenantTimeZone(this.prisma, tenantId);
    return this.locked(async (transaction, now) => {
      const row = await this.requireReferral(transaction, referralId);
      if (!["CONFIRMED", "COMPLETED"].includes(row.status)) {
        throw new AppError(
          "REFERRAL_NOT_REGISTERED",
          "Only a registered referral can change hands.",
          409,
        );
      }
      const chosen = await this.referrerFrom(transaction, choice);
      await this.requireReferrer(transaction, chosen, {
        customerId: row.friendCustomerId,
        phone: row.friendPhone,
      });
      const referrerId = await cardHolderId(transaction, tenantId, chosen);
      const include = itemInclude;
      const where = { tenantId_id: { tenantId, id: row.id } };
      // Dois toques, ou a mesma pessoa escolhida de novo.
      if (referrerId === row.referrerId) {
        return referralItem(
          await transaction.referral.findUniqueOrThrow({ where, include }),
          timeZone,
          new Map(),
        );
      }
      const before = row.referrerId
        ? (await this.requireCustomer(transaction, row.referrerId)).name
        : null;
      if (row.status === "COMPLETED") {
        await releaseReferrerWithin(transaction, row, now);
      }
      const updated = await transaction.referral.update({
        where,
        data: { referrerId },
        include,
      });
      if (row.status === "COMPLETED") {
        await giveReferrerWithin(transaction, updated, now);
      }
      await this.log(transaction, "referral.changed", {
        entityId: row.id,
        label: await this.friendLabel(transaction, row),
        details: { before, referrer: updated.referrer?.name ?? null },
      });
      return referralItem(updated, timeZone, new Map());
    });
  }

  /**
   * "Ninguém indicou" e "anotei errado": o que ainda não foi usado sai dos dois
   * lados, e a pergunta não volta.
   */
  async dismiss(referralId: string): Promise<void> {
    await this.locked(async (transaction, now) => {
      const row = await this.requireReferral(transaction, referralId);
      if (row.status === "DISMISSED") return;
      await takeBackWithin(
        transaction,
        this.tenantId,
        row.id,
        ["FRIEND", "REFERRER"],
        now,
      );
      await transaction.referral.update({
        where: { tenantId_id: { tenantId: this.tenantId, id: row.id } },
        data: {
          status: "DISMISSED",
          referrerId: null,
          completedAt: null,
          completedAppointmentId: null,
        },
      });
      // Uma dúvida descartada não é notícia; uma indicação desfeita é.
      if (row.status === "PENDING") return;
      await this.log(transaction, "referral.undone", {
        entityId: row.id,
        label: await this.friendLabel(transaction, row),
      });
    });
  }

  /** Resposta "ninguém" para quem veio pela primeira vez. */
  async nobody(customerId: string): Promise<void> {
    await this.locked(async (transaction) => {
      const friend = await this.requireCustomer(transaction, customerId);
      const program = await this.requireProgram(transaction);
      if (await this.referralOf(transaction, friend)) return;
      await transaction.referral.create({
        data: {
          tenantId: this.tenantId,
          friendCustomerId: friend.id,
          friendPhone: friend.normalizedPhone,
          friendName: friend.name,
          source: "OWNER",
          status: "DISMISSED",
          createdBy: this.context.userId,
          ...termsData(program),
        },
      });
    });
  }

  // --- Conversa ---------------------------------------------------------------

  /** O que a IA sabe da indicação de quem escreve. Nunca diz quem indicou. */
  async byPhone(phone: string): Promise<ConversationReferral | null> {
    const { tenantId } = this;
    if (!(await accountAccess(this.prisma, tenantId)).referral) return null;
    const phones = phoneEquivalenceCandidates(normalizePhone(phone));
    const customers = await this.prisma.customer.findMany({
      where: { tenantId, normalizedPhone: { in: phones } },
      orderBy: { createdAt: "asc" },
      select: { id: true, loyaltyOptOutAt: true },
    });
    await linkFriends(
      this.prisma,
      tenantId,
      customers.map((customer) => customer.id),
    );
    const [row, referral] = await Promise.all([
      this.prisma.referralProgram.findUnique({ where: { tenantId } }),
      this.prisma.referral.findFirst({
        where: { tenantId, friendPhone: { in: phones } },
      }),
    ]);
    const program = row?.enabled ? row : null;
    const waiting =
      referral && ["CONFIRMED", "PENDING"].includes(referral.status)
        ? referral
        : null;
    if (!program && !waiting) return null;
    const friendTerms = waiting
      ? readTerms(waiting.friendReward)
      : program && readTerms(program.friendReward);
    const attended = waiting
      ? null
      : await this.firstVisitAt(this.prisma, null, phones[0]);
    const today = instantToLocalDateTime(
      await databaseNow(this.prisma),
      await tenantTimeZone(this.prisma, tenantId),
    ).date;
    return {
      friendOffer: friendTerms && offerText(friendTerms),
      friendKind: friendTerms && friendTerms.kind,
      referrerOffer: program && offerText(readTerms(program.referrerReward)),
      status: waiting
        ? (waiting.status as "CONFIRMED" | "PENDING")
        : !referral && !attended
          ? "ELIGIBLE"
          : "NONE",
      inviterId:
        program && customers.every((customer) => !customer.loyaltyOptOutAt)
          ? (customers[0]?.id ?? null)
          : null,
      reward:
        waiting?.status === "CONFIRMED" &&
        !waiting.friendCustomerId &&
        friendTerms &&
        friendTerms.kind !== "STAMPS"
          ? {
              id: `${REFERRAL_REWARD_PREFIX}${waiting.id}`,
              name: friendTerms.name,
              kind: friendTerms.kind,
              serviceId: friendTerms.serviceId,
              amount: friendTerms.amount,
              expiresOn: addDays(today, waiting.rewardValidDays),
              reservedFor: null,
            }
          : null,
    };
  }

  /**
   * Chegou pelo convite, disse o código ou só um nome. Convite e código já
   * dizem quem indicou; o nome fica para a profissional escolher. Quem não pode ser indicada não
   * muda nada, e a resposta não conta o motivo.
   */
  async fromConversation(input: {
    phone: string;
    name?: string | null;
    code?: string;
    referredBy?: string;
  }): Promise<{ registered: boolean; referral: ConversationReferral | null }> {
    const { tenantId } = this;
    const registered = await this.locked(async (transaction, now) => {
      if (!(await accountAccess(transaction, tenantId)).referral) return false;
      const program = await transaction.referralProgram.findUnique({
        where: { tenantId },
      });
      if (!program?.enabled) return false;
      const phone = normalizePhone(input.phone);
      const phones = phoneEquivalenceCandidates(phone);
      const existing = await transaction.referral.findFirst({
        where: { tenantId, friendPhone: { in: phones } },
      });
      if (existing && ["CONFIRMED", "COMPLETED"].includes(existing.status)) {
        return false;
      }
      if (await this.firstVisitAt(transaction, null, phone)) return false;
      const invite = input.code
        ? await this.inviteBy(transaction, input.code, existing?.claimedName)
        : null;
      if (invite) {
        if (await this.sameFamily(transaction, invite.customerId, { customerId: null, phone })) {
          return false;
        }
      } else if (input.code || !input.referredBy || existing) {
        return false;
      }
      const data = {
        ...(input.referredBy ? { claimedName: input.referredBy } : {}),
        source: invite && invite.code === input.code ? "LINK" : "CONVERSATION",
        status: "PENDING",
        ...termsData(program),
      };
      const row = existing
        ? await transaction.referral.update({
            where: { tenantId_id: { tenantId, id: existing.id } },
            data,
          })
        : await transaction.referral.create({
            data: {
              tenantId,
              friendPhone: phone,
              friendName: input.name?.trim() || null,
              createdBy: this.context.userId,
              ...data,
            },
          });
      const customer = row.friendCustomerId
        ? null
        : await transaction.customer.findFirst({
            where: {
              tenantId,
              normalizedPhone: { in: phones },
              referredBy: null,
            },
            orderBy: { createdAt: "asc" },
            select: { id: true },
          });
      if (customer) {
        await linkFriendWithin(transaction, tenantId, row.id, customer.id, now);
      }
      if (invite) {
        await this.confirmWithin(
          transaction,
          await this.requireReferral(transaction, row.id),
          invite.customerId,
          now,
          await tenantTimeZone(transaction, tenantId),
        );
      } else {
        await this.log(transaction, "referral.claimed", {
          entityId: row.id,
          label: await this.friendLabel(transaction, row),
          details: { claimedName: input.referredBy ?? null },
        });
      }
      return true;
    });
    return { registered, referral: await this.byPhone(input.phone) };
  }

  /**
   * O prêmio de quem ainda não era cliente vira prêmio de verdade no horário
   * marcado. Só vale para um atendimento do mesmo telefone.
   */
  async rewardFor(virtualId: string, appointmentId: string): Promise<string> {
    const { tenantId } = this;
    const id = virtualId.slice(REFERRAL_REWARD_PREFIX.length);
    return this.locked(async (transaction, now) => {
      const [referral, appointment] = await Promise.all([
        this.requireReferral(transaction, id),
        transaction.appointment.findFirst({
          where: { tenantId, id: appointmentId },
          select: {
            customerId: true,
            customer: { select: { normalizedPhone: true } },
          },
        }),
      ]);
      const phones = referral.friendPhone
        ? phoneEquivalenceCandidates(referral.friendPhone)
        : [];
      if (
        !referral.friendCustomerId &&
        appointment?.customer.normalizedPhone &&
        phones.includes(appointment.customer.normalizedPhone)
      ) {
        await linkFriendWithin(
          transaction,
          tenantId,
          id,
          appointment.customerId,
          now,
        );
      }
      const reward = await transaction.loyaltyReward.findFirst({
        where: {
          tenantId,
          referralId: id,
          referralSide: "FRIEND",
          cancelledAt: null,
        },
        select: { id: true },
      });
      if (!reward) {
        throw new AppError(
          "LOYALTY_REWARD_NOT_FOUND",
          "Reward was not found.",
          404,
        );
      }
      return reward.id;
    });
  }

  // --- apoio ------------------------------------------------------------------

  private async confirmWithin(
    transaction: Transaction,
    row: ReferralRow,
    referrerId: string,
    now: Date,
    timeZone: string,
  ): Promise<ReferralItem> {
    const { tenantId } = this;
    const confirmed = await transaction.referral.update({
      where: { tenantId_id: { tenantId, id: row.id } },
      data: {
        status: "CONFIRMED",
        referrerId: await cardHolderId(transaction, tenantId, referrerId),
      },
      include: itemInclude,
    });
    await giveFriendWithin(transaction, confirmed, now);
    await this.log(transaction, "referral.registered", {
      entityId: row.id,
      label: await this.friendLabel(transaction, confirmed),
      details: { referrer: confirmed.referrer?.name ?? null },
    });
    return referralItem(confirmed, timeZone, new Map());
  }

  private async referrerFrom(
    transaction: Transaction,
    choice: ReferrerChoice,
  ): Promise<string> {
    if ("referrerId" in choice) {
      return (await this.requireCustomer(transaction, choice.referrerId)).id;
    }
    const invite = await this.inviteBy(transaction, choice.referrerCode);
    if (!invite) {
      throw new AppError(
        "REFERRAL_CODE_NOT_FOUND",
        "This referral code was not found.",
        404,
      );
    }
    return invite.customerId;
  }

  /**
   * De quem é o código, do link ou falado. Só os quatro números valem quando
   * ela já tinha dito o nome: "a Maria me indicou", e depois "4821".
   */
  private inviteBy(
    transaction: Transaction,
    said: string,
    claimedName?: string | null,
  ) {
    const code = foldCode(said);
    const shareCode = /^\d{4}$/u.test(code)
      ? foldCode(claimedName?.trim().split(/\s+/u)[0] ?? "").slice(0, 10) + code
      : code;
    return transaction.referralInvite.findFirst({
      where: {
        tenantId: this.tenantId,
        OR: [{ code }, { shareCode }],
        customer: { loyaltyOptOutAt: null },
      },
    });
  }

  private async termsOf(
    transaction: Transaction,
    input: ReferralRewardInput,
  ): Promise<Prisma.InputJsonObject> {
    const terms = { serviceId: null, amount: null, stamps: null };
    switch (input.kind) {
      case "DISCOUNT":
        return {
          ...terms,
          kind: input.kind,
          name: `Desconto de ${money(input.amount)}`,
          amount: input.amount,
        };
      case "TEXT":
        return { ...terms, kind: input.kind, name: input.text };
      case "STAMPS": {
        const card = await transaction.loyaltyProgram.count({
          where: { tenantId: this.tenantId, endedAt: null },
        });
        const access = await accountAccess(transaction, this.tenantId);
        if (card === 0 || !access.card) {
          throw new AppError(
            "LOYALTY_NOT_ENABLED",
            "The loyalty program is not enabled.",
            409,
          );
        }
        return {
          ...terms,
          kind: input.kind,
          name: stampsName(input.stamps),
          stamps: input.stamps,
        };
      }
      case "SERVICE": {
        const service = await transaction.service.findFirst({
          where: { tenantId: this.tenantId, id: input.serviceId },
          select: { active: true, name: true },
        });
        if (!service) {
          throw new AppError("SERVICE_NOT_FOUND", "Service was not found.", 404);
        }
        if (!service.active) {
          throw new AppError(
            "LOYALTY_REWARD_SERVICE_INACTIVE",
            "The reward service is not active.",
            409,
          );
        }
        return {
          ...terms,
          kind: input.kind,
          name: service.name,
          serviceId: input.serviceId,
        };
      }
    }
  }

  private async requireProgram(database: Database): Promise<ProgramRow> {
    const program = await database.referralProgram.findUnique({
      where: { tenantId: this.tenantId },
    });
    if (
      !program?.enabled ||
      !(await accountAccess(database, this.tenantId)).referral
    ) {
      throw new AppError(
        "REFERRAL_NOT_ENABLED",
        "The referral program is not enabled.",
        409,
      );
    }
    return program;
  }

  private async requireCustomer(database: Database, id: string) {
    const customer = await database.customer.findFirst({
      where: { tenantId: this.tenantId, id },
      select: {
        id: true,
        name: true,
        normalizedPhone: true,
        loyaltyOptOutAt: true,
      },
    });
    if (!customer) {
      throw new AppError("CUSTOMER_NOT_FOUND", "Customer was not found.", 404);
    }
    return customer;
  }

  private async requireReferral(
    database: Database,
    id: string,
  ): Promise<ReferralRow> {
    const row = await database.referral.findFirst({
      where: { tenantId: this.tenantId, id },
    });
    if (!row) {
      throw new AppError("REFERRAL_NOT_FOUND", "Referral was not found.", 404);
    }
    return row;
  }

  /** A indicação da pessoa, pelo cadastro ou pelo telefone dela. */
  private referralOf(
    database: Database,
    friend: { id: string; normalizedPhone: string | null },
  ): Promise<ReferralRow | null> {
    return database.referral.findFirst({
      where: {
        tenantId: this.tenantId,
        OR: [
          { friendCustomerId: friend.id },
          ...(friend.normalizedPhone
            ? [
                {
                  friendPhone: {
                    in: phoneEquivalenceCandidates(friend.normalizedPhone),
                  },
                },
              ]
            : []),
        ],
      },
    });
  }

  /** Primeira visita concluída da pessoa ou de quem usa o mesmo telefone. */
  private async firstVisitAt(
    database: Database,
    customerId: string | null,
    phone: string | null,
  ): Promise<Date | null> {
    const first = await database.appointment.findFirst({
      where: {
        tenantId: this.tenantId,
        status: "COMPLETED",
        customer: {
          OR: [
            ...(customerId ? [{ id: customerId }] : []),
            ...(phone
              ? [{ normalizedPhone: { in: phoneEquivalenceCandidates(phone) } }]
              : []),
          ],
        },
      },
      orderBy: { startAt: "asc" },
      select: { startAt: true },
    });
    return first?.startAt ?? null;
  }

  private async isNew(
    database: Database,
    friend: { id: string; normalizedPhone: string | null },
    now: Date,
  ): Promise<boolean> {
    const first = await this.firstVisitAt(
      database,
      friend.id,
      friend.normalizedPhone,
    );
    return !first || first >= lateLimit(now);
  }

  private async requireReferrer(
    transaction: Transaction,
    referrerId: string,
    friend: { customerId: string | null; phone: string | null },
  ): Promise<void> {
    await this.requireCustomer(transaction, referrerId);
    if (await this.sameFamily(transaction, referrerId, friend)) {
      throw new AppError(
        "REFERRAL_SELF",
        "A person cannot refer herself or her own family card.",
        409,
      );
    }
  }

  /** A própria pessoa, o mesmo telefone ou alguém do mesmo cartão. */
  private async sameFamily(
    transaction: Transaction,
    referrerId: string,
    friend: { customerId: string | null; phone: string | null },
  ): Promise<boolean> {
    const { tenantId } = this;
    const holderId = await cardHolderId(transaction, tenantId, referrerId);
    const family = await familyIds(transaction, tenantId, holderId);
    if (friend.customerId && family.includes(friend.customerId)) return true;
    if (!friend.phone) return false;
    return (
      (await transaction.customer.count({
        where: {
          tenantId,
          id: { in: family },
          normalizedPhone: { in: phoneEquivalenceCandidates(friend.phone) },
        },
      })) > 0
    );
  }

  private async revenueByCustomer(
    customerIds: string[],
  ): Promise<Map<string, number>> {
    if (customerIds.length === 0) return new Map();
    const visits = await this.prisma.appointment.findMany({
      where: {
        tenantId: this.tenantId,
        customerId: { in: customerIds },
        status: "COMPLETED",
      },
      select: {
        customerId: true,
        finalValue: true,
        items: { select: { priceTypeSnapshot: true, priceSnapshot: true } },
      },
    });
    const total = new Map<string, number>();
    for (const visit of visits) {
      const cents = appointmentValueCents({
        finalValue: visit.finalValue,
        items: visit.items.map((item) => ({
          priceType: item.priceTypeSnapshot,
          price: item.priceSnapshot,
        })),
      });
      total.set(
        visit.customerId,
        (total.get(visit.customerId) ?? 0) + (cents ?? 0) / 100,
      );
    }
    return total;
  }

  private async friendLabel(
    database: Database,
    row: ReferralRow,
  ): Promise<string | null> {
    if (!row.friendCustomerId) return row.friendName;
    const { name } = await this.requireCustomer(database, row.friendCustomerId);
    return name;
  }

  private log(
    transaction: Transaction,
    action: string,
    input: {
      area?: "CUSTOMERS" | "SETTINGS";
      entityId: string;
      label?: string | null;
      details?: Record<string, string | null>;
    },
  ): Promise<void> {
    return recordActivity(transaction, this.tenantId, {
      actor: actorFromContext(this.context),
      area: input.area ?? "CUSTOMERS",
      action,
      entityType: input.area === "SETTINGS" ? "referralProgram" : "referral",
      entityId: input.entityId,
      entityLabel: input.label ?? null,
      ...(input.details ? { details: input.details } : {}),
    });
  }

  private locked<T>(
    work: (transaction: Transaction, now: Date) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(async (transaction) => {
      await lockLoyalty(transaction, this.tenantId);
      return work(transaction, await databaseNow(transaction));
    });
  }
}

const itemInclude = {
  friend: { select: { name: true } },
  referrer: { select: { name: true } },
} satisfies Prisma.ReferralInclude;

function referralItem(
  row: Prisma.ReferralGetPayload<{ include: typeof itemInclude }>,
  timeZone: string,
  revenue: ReadonlyMap<string, number>,
): ReferralItem {
  return {
    id: row.id,
    status: row.status as Status,
    source: row.source as ReferralItem["source"],
    friendCustomerId: row.friendCustomerId,
    friendName: row.friend?.name ?? row.friendName,
    referrerId: row.referrerId,
    referrerName: row.referrer?.name ?? null,
    claimedName: row.claimedName,
    registeredOn: instantToLocalDateTime(row.createdAt, timeZone).date,
    cameOn:
      row.completedAt &&
      instantToLocalDateTime(row.completedAt, timeZone).date,
    revenue: roundMoney(revenue.get(row.friendCustomerId ?? "") ?? 0),
  };
}

function termsData(program: ProgramRow) {
  return {
    friendReward: program.friendReward as Prisma.InputJsonObject,
    referrerReward: program.referrerReward as Prisma.InputJsonObject,
    rewardValidDays: program.rewardValidDays,
  };
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function lateLimit(now: Date): Date {
  return new Date(now.getTime() - LATE_REFERRAL_DAYS * 86_400_000);
}

function notNew(): AppError {
  return new AppError(
    "REFERRAL_FRIEND_NOT_NEW",
    "This person was already a customer.",
    409,
  );
}

export interface ReferralInvitePage {
  tenantId: string;
  offer: string;
  /** O código de quem convidou, para ir na mensagem; nulo se ainda não tem. */
  shareCode: string | null;
  /** O visual da página de quem convidou, se ela escolheu um (D-265). */
  look: AreaLook | null;
}

/**
 * A página do convite, para a amiga: a oferta e o código falado, o mesmo que
 * quem convidou vê e manda (D-262). Código inventado, de quem
 * saiu ou de negócio com a indicação desligada dão o mesmo `null`.
 */
export async function readReferralInvite(
  prisma: PrismaClient,
  code: string,
): Promise<ReferralInvitePage | null> {
  if (!INVITE_CODE_PATTERN.test(code)) return null;
  // Única leitura sem negócio definido: a que descobre de quem é o código.
  const invite = await withDbScope(ALL_TENANTS, async () =>
    prisma.referralInvite.findUnique({
      where: { code },
      select: {
        tenantId: true,
        shareCode: true,
        customer: {
          select: {
            loyaltyOptOutAt: true,
            areaLink: { select: { lookColor: true, lookTheme: true } },
          },
        },
      },
    }),
  );
  if (!invite || invite.customer.loyaltyOptOutAt) return null;
  const { shareCode, tenantId } = invite;
  return withDbScope(tenantId, async () => {
    const program = await prisma.referralProgram.findUnique({
      where: { tenantId },
    });
    if (
      !program?.enabled ||
      !(await accountAccess(prisma, tenantId)).referral
    ) {
      return null;
    }
    return {
      tenantId,
      offer: offerText(
        readTerms(program.friendReward),
        await discreetServices(prisma, tenantId),
      ),
      shareCode,
      look: lookOf(invite.customer.areaLink),
    };
  });
}

/** Serviços que a cliente vê só como "Atendimento". */
export async function discreetServices(
  prisma: PrismaClient,
  tenantId: string,
): Promise<Set<string>> {
  const rows = await prisma.service.findMany({
    where: { tenantId, discreet: true },
    select: { id: true },
  });
  return new Set(rows.map((row) => row.id));
}

/** O bloco de indicação da área da cliente: a oferta e quantas já vieram. */
export async function areaReferral(
  prisma: PrismaClient,
  context: InternalRequestContext,
  customerId: string,
  hidden: ReadonlySet<string>,
) {
  const { tenantId } = context;
  const program = await prisma.referralProgram.findUnique({
    where: { tenantId },
  });
  if (!program?.enabled || !(await accountAccess(prisma, tenantId)).referral) {
    return null;
  }
  return {
    friendOffer: offerText(readTerms(program.friendReward), hidden),
    referrerOffer: offerText(readTerms(program.referrerReward), hidden),
    ...(await new ReferralService(prisma, context).inviteCodes(customerId)),
    came: await prisma.referral.count({
      where: { tenantId, referrerId: customerId, status: "COMPLETED" },
    }),
  };
}
