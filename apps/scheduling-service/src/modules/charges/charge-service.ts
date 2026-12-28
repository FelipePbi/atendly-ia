import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import type { InternalRequestContext } from "../../shared/auth/internal-auth.js";
import { instantToLocalDateTime } from "../../shared/date-time/calendar-date-time.js";
import { AppError } from "../../shared/errors/app-error.js";
import { actorFromContext, recordActivity } from "../activity/activity-log.js";

/**
 * Cobranças (D-244): quem ficou devendo, quanto e até quando prometeu pagar.
 *
 * É um caderno, não um caixa: marcar que a cliente deve não muda o valor do
 * atendimento nem o Faturamento, e "recebi" só baixa o que está em aberto.
 */

export type ChargeStatus = "CANCELLED" | "OPEN" | "PAID";

/** Uma leitura nunca traz mais que isto; `total` diz quantas havia. */
export const CHARGES_LIMIT = 500;

const CENT = new Prisma.Decimal("0.01");

const chargeInclude = {
  customer: { select: { name: true, phone: true } },
  appointment: {
    select: {
      startAt: true,
      title: true,
      items: {
        select: { serviceNameSnapshot: true },
        orderBy: { createdAt: "asc" },
      },
    },
  },
} satisfies Prisma.ChargeInclude;

type ChargeRow = Prisma.ChargeGetPayload<{ include: typeof chargeInclude }>;

export interface ChargeItem {
  id: string;
  customerId: string;
  customerName: string | null;
  customerPhone: string | null;
  appointmentId: string | null;
  /** Dia do atendimento, no fuso do negócio. */
  appointmentDate: string | null;
  services: string[];
  amount: number;
  paidAmount: number;
  remaining: number;
  dueDate: string | null;
  note: string | null;
  status: ChargeStatus;
  settledAt: string | null;
  lastRemindedAt: string | null;
  remindCount: number;
  createdAt: string;
}

export interface CreateChargeInput {
  appointmentId?: string;
  customerId?: string;
  amount: number;
  dueDate?: string | null;
  note?: string | null;
}

export interface UpdateChargeInput {
  amount?: number;
  dueDate?: string | null;
  note?: string | null;
}

function toItem(row: ChargeRow, timeZone: string): ChargeItem {
  const services =
    row.appointment?.items.map((item) => item.serviceNameSnapshot) ?? [];
  return {
    id: row.id,
    customerId: row.customerId,
    customerName: row.customer.name,
    customerPhone: row.customer.phone,
    appointmentId: row.appointmentId,
    appointmentDate: row.appointment
      ? instantToLocalDateTime(row.appointment.startAt, timeZone).date
      : null,
    services:
      services.length === 0 && row.appointment?.title
        ? [row.appointment.title]
        : services,
    amount: row.amount.toNumber(),
    paidAmount: row.paidAmount.toNumber(),
    remaining: row.amount.minus(row.paidAmount).toNumber(),
    dueDate: row.dueDate,
    note: row.note,
    status: row.status as ChargeStatus,
    settledAt: row.settledAt?.toISOString() ?? null,
    lastRemindedAt: row.lastRemindedAt?.toISOString() ?? null,
    remindCount: row.remindCount,
    createdAt: row.createdAt.toISOString(),
  };
}

export class ChargeService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly context: InternalRequestContext,
    private readonly timeZone: string,
  ) {}

  private get tenantId(): string {
    return this.context.tenantId;
  }

  /**
   * Em aberto: a que vence primeiro no alto, sem prazo por último. Quitadas: a
   * mais recente primeiro.
   */
  async list(query: {
    status: "open" | "paid";
    customerId?: string;
    appointmentId?: string;
    limit?: number;
  }): Promise<{ today: string; total: number; items: ChargeItem[] }> {
    const where: Prisma.ChargeWhereInput = {
      tenantId: this.tenantId,
      status: query.status === "open" ? "OPEN" : "PAID",
      customerId: query.customerId,
      appointmentId: query.appointmentId,
    };
    const [total, rows] = await Promise.all([
      this.prisma.charge.count({ where }),
      this.prisma.charge.findMany({
        where,
        include: chargeInclude,
        orderBy:
          query.status === "open"
            ? [
                { dueDate: { sort: "asc", nulls: "last" } },
                { createdAt: "asc" },
              ]
            : [{ settledAt: "desc" }],
        take: Math.min(query.limit ?? CHARGES_LIMIT, CHARGES_LIMIT),
      }),
    ]);
    return {
      today: instantToLocalDateTime(new Date(), this.timeZone).date,
      total,
      items: rows.map((row) => toItem(row, this.timeZone)),
    };
  }

  async get(id: string): Promise<ChargeItem> {
    return toItem(await this.find(this.prisma, id), this.timeZone);
  }

  /**
   * Marca a dívida. Num atendimento que já teve cobrança (quitada ou
   * cancelada), a mesma linha volta a valer; com uma em aberto, recusa.
   */
  async create(input: CreateChargeInput): Promise<ChargeItem> {
    const customerId = await this.customerFor(input);
    const values = {
      customerId,
      amount: input.amount,
      paidAmount: 0,
      dueDate: input.dueDate ?? null,
      note: input.note?.trim() || null,
      status: "OPEN",
      settledAt: null,
      lastRemindedAt: null,
      createdBy: this.context.userId,
    };
    const row = await this.prisma.$transaction(async (transaction) => {
      if (input.appointmentId) {
        const reopened = await transaction.charge.updateMany({
          where: {
            tenantId: this.tenantId,
            appointmentId: input.appointmentId,
            status: { not: "OPEN" },
          },
          data: values,
        });
        if (reopened.count === 1) {
          return transaction.charge.findFirstOrThrow({
            where: {
              tenantId: this.tenantId,
              appointmentId: input.appointmentId,
            },
            include: chargeInclude,
          });
        }
      }
      try {
        return await transaction.charge.create({
          data: {
            ...values,
            tenantId: this.tenantId,
            appointmentId: input.appointmentId ?? null,
          },
          include: chargeInclude,
        });
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        ) {
          throw new AppError(
            "CHARGE_ALREADY_OPEN",
            "This appointment already has an open charge.",
            409,
          );
        }
        throw error;
      }
    });
    await this.log("charge.created", row, [
      { field: "amount", before: null, after: row.amount.toNumber() },
      ...(row.dueDate
        ? [{ field: "dueDate", before: null, after: row.dueDate }]
        : []),
    ]);
    return toItem(row, this.timeZone);
  }

  async update(id: string, input: UpdateChargeInput): Promise<ChargeItem> {
    const current = await this.find(this.prisma, id);
    this.requireOpen(current);
    if (
      input.amount !== undefined &&
      current.paidAmount.greaterThanOrEqualTo(input.amount)
    ) {
      throw new AppError(
        "CHARGE_AMOUNT_BELOW_PAID",
        "The amount must be greater than what was already paid.",
        409,
      );
    }
    return this.write(current, {
      amount: input.amount,
      dueDate: input.dueDate,
      note: input.note === undefined ? undefined : input.note?.trim() || null,
    });
  }

  /** Entrou dinheiro. O que completa o valor quita a cobrança. */
  async pay(id: string, amount: number): Promise<ChargeItem> {
    const current = await this.find(this.prisma, id);
    this.requireOpen(current);
    const paid = current.paidAmount.plus(amount);
    if (paid.greaterThan(current.amount)) {
      throw new AppError(
        "CHARGE_PAYMENT_ABOVE_REMAINING",
        "The payment is greater than the remaining amount.",
        409,
      );
    }
    const settled = current.amount.minus(paid).lessThan(CENT);
    const item = await this.write(current, {
      paidAmount: paid,
      ...(settled ? { status: "PAID", settledAt: new Date() } : {}),
    });
    await this.log(settled ? "charge.settled" : "charge.paid", current, [
      { field: "amount", before: null, after: amount },
    ]);
    return item;
  }

  /** Marcada por engano, ou a profissional abriu mão. */
  async cancel(id: string): Promise<ChargeItem> {
    const current = await this.find(this.prisma, id);
    this.requireOpen(current);
    const item = await this.write(current, {
      status: "CANCELLED",
      settledAt: new Date(),
    });
    await this.log("charge.cancelled", current, []);
    return item;
  }

  /** A mensagem de cobrança chegou à cliente. */
  async reminded(id: string): Promise<ChargeItem> {
    const current = await this.find(this.prisma, id);
    return toItem(
      await this.prisma.charge.update({
        where: { id: current.id },
        data: { lastRemindedAt: new Date(), remindCount: { increment: 1 } },
        include: chargeInclude,
      }),
      this.timeZone,
    );
  }

  /** Grava só se ninguém mexeu desde a leitura: dois "Recebi" não somam. */
  private async write(
    current: ChargeRow,
    data: Prisma.ChargeUpdateManyMutationInput,
  ): Promise<ChargeItem> {
    const written = await this.prisma.charge.updateMany({
      where: {
        id: current.id,
        tenantId: this.tenantId,
        status: "OPEN",
        updatedAt: current.updatedAt,
      },
      data,
    });
    if (written.count === 0) {
      throw new AppError(
        "CHARGE_CHANGED",
        "This charge changed in the meantime.",
        409,
      );
    }
    return this.get(current.id);
  }

  private async customerFor(input: CreateChargeInput): Promise<string> {
    if (input.appointmentId) {
      const appointment = await this.prisma.appointment.findFirst({
        where: { tenantId: this.tenantId, id: input.appointmentId },
        select: { customerId: true, status: true },
      });
      if (!appointment) {
        throw new AppError(
          "APPOINTMENT_NOT_FOUND",
          "Appointment was not found.",
          404,
        );
      }
      if (["CANCELLED", "NO_SHOW"].includes(appointment.status)) {
        throw new AppError(
          "CHARGE_APPOINTMENT_NOT_ATTENDED",
          "A cancelled or missed appointment has nothing to charge.",
          409,
        );
      }
      return appointment.customerId;
    }
    const customer = await this.prisma.customer.findFirst({
      where: { tenantId: this.tenantId, id: input.customerId },
      select: { id: true },
    });
    if (!customer) {
      throw new AppError("CUSTOMER_NOT_FOUND", "Customer was not found.", 404);
    }
    return customer.id;
  }

  private async find(
    database: Pick<PrismaClient, "charge">,
    id: string,
  ): Promise<ChargeRow> {
    const row = await database.charge.findFirst({
      where: { tenantId: this.tenantId, id },
      include: chargeInclude,
    });
    if (!row) {
      throw new AppError("CHARGE_NOT_FOUND", "Charge was not found.", 404);
    }
    return row;
  }

  private requireOpen(row: ChargeRow): void {
    if (row.status !== "OPEN") {
      throw new AppError(
        "CHARGE_NOT_OPEN",
        "This charge is no longer open.",
        409,
      );
    }
  }

  private log(
    action: string,
    row: ChargeRow,
    changes: Array<{
      field: string;
      before: string | number | null;
      after: string | number | null;
    }>,
  ): Promise<void> {
    return recordActivity(this.prisma, this.tenantId, {
      actor: actorFromContext(this.context),
      area: "CUSTOMERS",
      action,
      entityType: "charge",
      entityId: row.id,
      entityLabel: row.customer.name,
      changes,
    });
  }
}
