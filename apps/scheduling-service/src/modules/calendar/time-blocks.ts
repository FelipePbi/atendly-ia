import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import {
  addMinutes,
  localDateTimeToInstant,
} from "../../shared/date-time/calendar-date-time.js";
import { AppError } from "../../shared/errors/app-error.js";
import {
  calendarDaysBetween,
  lockCalendarDays,
  runCalendarWrite,
} from "./write-policy.js";

/**
 * Bloqueio de agenda sob a política única de escrita (Goal008).
 *
 * Bloquear ocupa tempo e desbloquear libera tempo, exatamente como confirmar
 * e cancelar: as duas operações rodam na mesma transação `Serializable`, com
 * lock de todos os dias que o intervalo cobre. A checagem de conflito com
 * atendimentos acontece **dentro** da transação — feita fora dela, ela
 * responderia sobre um estado que já podia ter mudado quando a linha fosse
 * gravada.
 */

interface TimeBlockScope {
  tenantId: string;
  timeZone: string;
}

/**
 * Resumo da série que a ocorrência segue, lido junto com o bloco para a folha
 * de ações da Agenda dizer "Repete toda terça" sem uma segunda leitura
 * (pedido de 2026-10-12).
 */
export const TIME_BLOCK_SERIES_SUMMARY = {
  series: {
    select: { daysOfWeek: true, occurrenceCount: true, seriesEndDate: true },
  },
} as const;

export async function createTimeBlock(
  prisma: PrismaClient,
  input: TimeBlockScope & {
    startAt: Date;
    endAt: Date;
    reason: string | null;
    kind?: "BLOCK" | "PERSONAL";
    title?: string | null;
  },
) {
  return runCalendarWrite(prisma, async (transaction) => {
    await lockCalendarDays(
      transaction,
      input.tenantId,
      calendarDaysBetween(input.startAt, input.endAt, input.timeZone),
    );
    return createTimeBlockRow(transaction, input);
  });
}

/**
 * Grava a linha do bloco dentro de uma transacao ja aberta e com os dias
 * afetados ja travados por quem chamou — usada pela criacao avulsa acima e
 * pela materializacao de ocorrencias de uma serie (Goal009), que trava todos
 * os dias da serie de uma vez, em ordem estavel, antes de criar qualquer
 * ocorrencia.
 */
export async function createTimeBlockRow(
  transaction: Prisma.TransactionClient,
  input: {
    tenantId: string;
    startAt: Date;
    endAt: Date;
    reason: string | null;
    kind?: "BLOCK" | "PERSONAL";
    title?: string | null;
    seriesId?: string;
    occurrenceDate?: string;
    /**
     * A pessoa ja viu o conflito e decidiu bloquear por cima, com motivo. Sem
     * este sinal a serie forcada era recusada aqui sempre (revisao de
     * 2026-12-25).
     */
    overlapAuthorized?: boolean;
  },
) {
  const conflict = input.overlapAuthorized
    ? null
    : await transaction.appointment.findFirst({
        where: {
          tenantId: input.tenantId,
          status: { not: "CANCELLED" },
          startAt: { lt: input.endAt },
          endAt: { gt: input.startAt },
        },
        select: { id: true },
      });
  if (conflict) {
    throw new AppError(
      "TIME_BLOCK_APPOINTMENT_CONFLICT",
      "Time block overlaps an existing appointment.",
      409,
      { appointmentId: conflict.id },
    );
  }
  return transaction.timeBlock.create({
    data: {
      tenantId: input.tenantId,
      startAt: input.startAt,
      endAt: input.endAt,
      reason: input.reason,
      kind: input.kind ?? "BLOCK",
      title: input.title ?? null,
      seriesId: input.seriesId,
      occurrenceDate: input.occurrenceDate
        ? new Date(`${input.occurrenceDate}T00:00:00.000Z`)
        : undefined,
    },
  });
}

// Leitura da grade (Goal016): janela local -> instante, mesma conversao que
// a checagem de conflito de excecao ja faz. A janela e obrigatoria — sem ela
// a rota seria uma varredura sem limite do tenant inteiro.
export async function listTimeBlocks(
  prisma: PrismaClient,
  input: TimeBlockScope & { startDate: string; endDate: string },
) {
  const rangeStart = localDateTimeToInstant(
    input.startDate,
    "00:00",
    input.timeZone,
  );
  const rangeEnd = addMinutes(
    localDateTimeToInstant(input.endDate, "00:00", input.timeZone),
    24 * 60,
  );
  return prisma.timeBlock.findMany({
    where: {
      tenantId: input.tenantId,
      startAt: { lt: rangeEnd },
      endAt: { gt: rangeStart },
    },
    include: TIME_BLOCK_SERIES_SUMMARY,
    orderBy: [{ startAt: "asc" }],
  });
}

export async function removeTimeBlock(
  prisma: PrismaClient,
  input: TimeBlockScope & { id: string },
): Promise<void> {
  await runCalendarWrite(prisma, async (transaction) => {
    const block = await transaction.timeBlock.findFirst({
      where: { id: input.id, tenantId: input.tenantId },
    });
    if (!block) timeBlockNotFound();
    await lockCalendarDays(
      transaction,
      input.tenantId,
      calendarDaysBetween(block.startAt, block.endAt, input.timeZone),
    );
    const deleted = await transaction.timeBlock.deleteMany({
      where: { id: input.id, tenantId: input.tenantId },
    });
    if (deleted.count === 0) timeBlockNotFound();
  });
}

function timeBlockNotFound(): never {
  throw new AppError("TIME_BLOCK_NOT_FOUND", "Time block was not found.", 404);
}
