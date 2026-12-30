import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import {
  addDays,
  addMinutes,
  databaseDate,
  databaseTimeToMinutes,
  instantToLocalDateTime,
  localDateTimeToInstant,
  overlaps,
  timeFromMinutes,
  weekdayIndex,
} from "../../shared/date-time/calendar-date-time.js";
import { AppError } from "../../shared/errors/app-error.js";
import type {
  AvailableSlot,
  GetAvailabilityInput,
} from "../calendar/calendar-provider.js";
import { databaseNow } from "../calendar/write-policy.js";
import {
  AvenlyServiceService,
  maxServiceBuffer,
} from "../services/avenly-service-service.js";
import {
  applyServiceDurations,
  totalDuration,
} from "../services/service-durations.js";

type DatabaseClient = PrismaClient | Prisma.TransactionClient;

interface Interval {
  start: number;
  end: number;
}

interface BusyInterval {
  start: Date;
  end: Date;
}

/** Regras de oferta do negocio (Goal009), lidas de `CalendarSettings`. */
export interface OfferRules {
  minLeadMinutes: number;
  maxLeadDays: number;
  granularityMinutes: number;
}

/** Horizonte de quem marca pelo app; o mesmo teto da configuracao da IA. */
const OWNER_MAX_LEAD_DAYS = 365;

export const OFFER_RULES_NOT_FOUND = "CALENDAR_SETTINGS_NOT_FOUND";

/** Horario liberado para um caso (`BookingGrant`, D-237). */
export interface AvailabilityGrant {
  startAt: Date;
}

export const OWNER_STEP_MINUTES = 15;

/**
 * Passo de quem marca pelo app: 15 minutos, sem perder os horarios da grade
 * do negocio (de 20 em 20, por exemplo, o passo comum e 5).
 */
export function ownerGranularity(configured: number): number {
  let step = OWNER_STEP_MINUTES;
  let rest = configured;
  while (rest > 0) [step, rest] = [rest, step % rest];
  return configured > 0 ? step : OWNER_STEP_MINUTES;
}

export class AvenlyAvailability {
  constructor(
    private readonly database: DatabaseClient,
    private readonly tenantId: string,
    private readonly timeZone: string,
    private readonly grant: AvailabilityGrant | null = null,
  ) {}

  async getAvailableSlots(
    input: GetAvailabilityInput,
  ): Promise<AvailableSlot[]> {
    // Consulta, nao escrita: a duracao ajustada (D-207) so muda o tamanho do
    // intervalo procurado, entao nao ha origem a conferir aqui — quem grava
    // (hold e confirmacao) e que recusa o ajuste vindo da IA.
    const services = applyServiceDurations(
      await new AvenlyServiceService(this.database, this.tenantId).requireActive(
        input.serviceIds,
      ),
      input.serviceDurations,
      "USER",
    );
    return this.findSlots({
      ...input,
      durationMinutes: totalDuration(services),
      bufferBeforeMinutes: maxServiceBuffer(services, "bufferBeforeMinutes"),
      bufferAfterMinutes: maxServiceBuffer(services, "bufferAfterMinutes"),
    });
  }

  async assertAvailable(input: {
    date: string;
    startTime: string;
    durationMinutes: number;
    /** Buffer externo do conjunto proposto (Goal009); zero para atendimento manual sem servico. */
    bufferBeforeMinutes?: number;
    bufferAfterMinutes?: number;
    excludeAppointmentId?: string;
    excludeHoldId?: string;
    /** Ver `GetAvailabilityInput.ownerBooking`. */
    ownerBooking?: boolean;
  }): Promise<{ startAt: Date; endAt: Date }> {
    const slots = await this.findSlots({
      startDate: input.date,
      days: 1,
      maxSlots: 2_000,
      serviceIds: [],
      durationMinutes: input.durationMinutes,
      bufferBeforeMinutes: input.bufferBeforeMinutes ?? 0,
      bufferAfterMinutes: input.bufferAfterMinutes ?? 0,
      excludeAppointmentId: input.excludeAppointmentId,
      excludeHoldId: input.excludeHoldId,
      ownerBooking: input.ownerBooking,
    });
    const slot = slots.find(
      (candidate) =>
        candidate.date === input.date &&
        candidate.startTime === input.startTime,
    );
    if (!slot) {
      throw new AppError(
        "SLOT_UNAVAILABLE",
        "Slot is unavailable for the service duration.",
        409,
      );
    }
    const startAt = localDateTimeToInstant(
      slot.date,
      slot.startTime,
      this.timeZone,
    );
    return { startAt, endAt: addMinutes(startAt, input.durationMinutes) };
  }

  /**
   * O registro de um atendimento que ja comecou (D-257): expediente, dia
   * fechado, grade e antecedencia nao valem para tras. So outro compromisso no
   * mesmo horario ocupa, e a falta nao ocupou horario nenhum.
   */
  async assertUnoccupied(input: {
    startAt: Date;
    durationMinutes: number;
    excludeAppointmentId: string;
  }): Promise<{ startAt: Date; endAt: Date }> {
    const { startAt } = input;
    const endAt = addMinutes(startAt, input.durationMinutes);
    const during = { startAt: { lt: endAt }, endAt: { gt: startAt } };
    const now = await databaseNow(this.database);
    const taken = await Promise.all([
      this.database.appointment.findFirst({
        where: {
          tenantId: this.tenantId,
          status: { notIn: ["CANCELLED", "NO_SHOW"] },
          id: { not: input.excludeAppointmentId },
          ...during,
        },
        select: { id: true },
      }),
      this.database.timeBlock.findFirst({
        where: { tenantId: this.tenantId, ...during },
        select: { id: true },
      }),
      this.database.appointmentHold.findFirst({
        where: {
          tenantId: this.tenantId,
          consumedAt: null,
          releasedAt: null,
          expiresAt: { gt: now },
          ...during,
        },
        select: { id: true },
      }),
    ]);
    if (taken.some(Boolean)) {
      throw new AppError(
        "SLOT_UNAVAILABLE",
        "The time is taken by another entry of the calendar.",
        409,
      );
    }
    return { startAt, endAt };
  }

  /** Regras de oferta vigentes do tenant (Goal009): sempre lidas do banco, nunca decididas por quem chama. */
  async offerRules(): Promise<OfferRules> {
    const settings = await this.database.calendarSettings.findUnique({
      where: { tenantId: this.tenantId },
    });
    if (!settings) {
      throw new AppError(
        OFFER_RULES_NOT_FOUND,
        "Calendar settings were not found for this tenant.",
        404,
      );
    }
    return {
      minLeadMinutes: settings.minLeadMinutes,
      maxLeadDays: settings.maxLeadDays,
      granularityMinutes: settings.granularityMinutes,
    };
  }

  /**
   * Maior buffer externo efetivamente gravado nas linhas vigentes do tenant
   * (Goal009). Serve para alargar a janela de busca de ocupacao, nunca para
   * calcular ocupacao: cada vizinho continua ocupando o proprio snapshot.
   */
  private async maxNeighborBuffer(): Promise<{
    before: number;
    after: number;
  }> {
    const [appointments, holds] = await Promise.all([
      this.database.appointment.aggregate({
        where: { tenantId: this.tenantId, status: { not: "CANCELLED" } },
        _max: {
          bufferBeforeMinutesSnapshot: true,
          bufferAfterMinutesSnapshot: true,
        },
      }),
      this.database.appointmentHold.aggregate({
        where: {
          tenantId: this.tenantId,
          consumedAt: null,
          releasedAt: null,
        },
        _max: {
          proposedBufferBeforeMinutes: true,
          proposedBufferAfterMinutes: true,
        },
      }),
    ]);
    return {
      before: Math.max(
        0,
        appointments._max.bufferBeforeMinutesSnapshot ?? 0,
        holds._max.proposedBufferBeforeMinutes ?? 0,
      ),
      after: Math.max(
        0,
        appointments._max.bufferAfterMinutesSnapshot ?? 0,
        holds._max.proposedBufferAfterMinutes ?? 0,
      ),
    };
  }

  private async findSlots(
    input: GetAvailabilityInput & {
      durationMinutes: number;
      bufferBeforeMinutes: number;
      bufferAfterMinutes: number;
      excludeAppointmentId?: string;
      /**
       * O hold que **esta sendo consumido** por esta mutacao. Ele e o unico
       * que nao ocupa: para qualquer outro pedido, inclusive outro hold, ele
       * continua sendo tempo tomado.
       */
      excludeHoldId?: string;
    },
  ): Promise<AvailableSlot[]> {
    if (input.durationMinutes <= 0) {
      throw new AppError(
        "INVALID_SERVICE_DURATION",
        "Appointment duration must be positive.",
        400,
      );
    }

    const endDateExclusive = addDays(input.startDate, input.days);
    const rangeStart = localDateTimeToInstant(
      input.startDate,
      "00:00",
      this.timeZone,
    );
    const rangeEnd = localDateTimeToInstant(
      endDateExclusive,
      "00:00",
      this.timeZone,
    );
    const databaseStartDate = new Date(`${input.startDate}T00:00:00.000Z`);
    const databaseEndDate = new Date(`${endDateExclusive}T00:00:00.000Z`);

    // Vigencia do hold pelo relogio do **banco**: dentro de uma transacao,
    // `now()` e constante, entao ler uma vez e filtrar por ela e o mesmo que
    // comparar no `WHERE` — e nao depende do relogio do processo.
    const now = await databaseNow(this.database);

    // Janela de busca alargada pelo buffer (Goal009).
    //
    // O vizinho ocupa `[startAt - bufferBefore, endAt + bufferAfter]`, mas o
    // `WHERE` so compara as colunas cruas. Consultado apenas o intervalo
    // pedido, um atendimento que termina exatamente no inicio do range com
    // `bufferAfter` — ou que comeca logo depois do fim dele com
    // `bufferBefore` — nao apareceria, e o slot que a ocupacao estendida dele
    // alcanca seria oferecido como livre. Isso morde de verdade em
    // `assertAvailable`, que consulta `days: 1`: a fronteira da meia-noite e
    // exatamente onde o vizinho do dia anterior mora.
    //
    // O alargamento usa o maior buffer efetivamente gravado no tenant (nao ha
    // teto de buffer no catalogo, entao nao existe constante segura) somado ao
    // buffer do proprio conjunto proposto, que estende o candidato para fora
    // do range pelo outro lado. E um superconjunto: nenhum vizinho relevante
    // fica de fora, e o que entra a mais e descartado pelo teste de
    // sobreposicao adiante.
    const neighborBuffer = await this.maxNeighborBuffer();
    const searchStart = addMinutes(
      rangeStart,
      -(input.bufferBeforeMinutes + neighborBuffer.after),
    );
    const searchEnd = addMinutes(
      rangeEnd,
      input.bufferAfterMinutes + neighborBuffer.before,
    );

    const [settings, rules, exceptions, timeBlocks, appointments, holds] =
      await Promise.all([
        this.database.calendarSettings.findUnique({
          where: { tenantId: this.tenantId },
        }),
        this.database.availabilityRule.findMany({
          where: { tenantId: this.tenantId, active: true },
        }),
        this.database.availabilityException.findMany({
          where: {
            tenantId: this.tenantId,
            date: { gte: databaseStartDate, lt: databaseEndDate },
          },
        }),
        this.database.timeBlock.findMany({
          where: {
            tenantId: this.tenantId,
            startAt: { lt: searchEnd },
            endAt: { gt: searchStart },
          },
        }),
        this.database.appointment.findMany({
          where: {
            tenantId: this.tenantId,
            status: { not: "CANCELLED" },
            startAt: { lt: searchEnd },
            endAt: { gt: searchStart },
            ...(input.excludeAppointmentId
              ? { id: { not: input.excludeAppointmentId } }
              : {}),
          },
        }),
        // Hold vigente ocupa como um atendimento. Vencido, consumido ou
        // liberado nao aparece aqui — e por isso que nao ha worker: a propria
        // consulta de disponibilidade e quem "expira" o hold.
        this.database.appointmentHold.findMany({
          where: {
            tenantId: this.tenantId,
            consumedAt: null,
            releasedAt: null,
            expiresAt: { gt: now },
            startAt: { lt: searchEnd },
            endAt: { gt: searchStart },
            ...(input.excludeHoldId
              ? { id: { not: input.excludeHoldId } }
              : {}),
          },
        }),
      ]);
    if (!settings) {
      throw new AppError(
        OFFER_RULES_NOT_FOUND,
        "Calendar settings were not found for this tenant.",
        404,
      );
    }

    // Regras de oferta (Goal009): aplicadas aqui, dentro do motor. A
    // antecedencia minima e maxima vale so para a IA (decisao do dono,
    // 2026-12-26): a profissional so nao marca no passado nem alem de um ano.
    const minLeadMinutes = input.ownerBooking ? 0 : settings.minLeadMinutes;
    const maxLeadDays = input.ownerBooking
      ? OWNER_MAX_LEAD_DAYS
      : settings.maxLeadDays;
    const earliestAllowed = addMinutes(now, minLeadMinutes);
    // O ultimo dia vale inteiro (revisao de 2026-12-25): contado em horas a
    // partir de agora, o dia que a tela promete ("nao marca nada depois de 25
    // de marco") so oferecia horarios ate a hora em que a cliente perguntou.
    const horizonEnd = localDateTimeToInstant(
      addDays(
        instantToLocalDateTime(now, this.timeZone).date,
        maxLeadDays + 1,
      ),
      "00:00",
      this.timeZone,
    );
    // A profissional marca de 15 em 15 minutos (pedido de 2026-12-27); a
    // granularidade configurada e a que a IA oferece as clientes.
    const granularityMinutes = input.ownerBooking
      ? ownerGranularity(settings.granularityMinutes)
      : settings.granularityMinutes;

    // Ocupacao estendida por buffer (Goal009): o atendimento e o hold ocupam
    // `[start - bufferBefore, end + bufferAfter]` do snapshot/proposta
    // gravados na linha — nunca recalculados do catalogo. O bloco nao tem
    // buffer, so o atendimento tem.
    const busy: BusyInterval[] = [
      ...timeBlocks.map((block) => ({
        start: block.startAt,
        end: block.endAt,
      })),
      ...appointments.map((appointment) => ({
        start: addMinutes(
          appointment.startAt,
          -appointment.bufferBeforeMinutesSnapshot,
        ),
        end: addMinutes(
          appointment.endAt,
          appointment.bufferAfterMinutesSnapshot,
        ),
      })),
      ...holds.map((hold) => ({
        start: addMinutes(hold.startAt, -hold.proposedBufferBeforeMinutes),
        end: addMinutes(hold.endAt, hold.proposedBufferAfterMinutes),
      })),
    ];
    const slots: AvailableSlot[] = [];
    const granted = this.grantedSlot(input, now, {
      busy: busy.slice(timeBlocks.length),
      rangeEnd,
      rangeStart,
    });
    if (granted) slots.push(granted);

    for (let offset = 0; offset < input.days; offset += 1) {
      const date = addDays(input.startDate, offset);
      const intervals = resolveIntervals(
        rules
          .filter((rule) => rule.dayOfWeek === weekdayIndex(date))
          .map((rule) => ({
            start: databaseTimeToMinutes(rule.startTime),
            end: databaseTimeToMinutes(rule.endTime),
          })),
        exceptions
          .filter((exception) => databaseDate(exception.date) === date)
          .map((exception) => ({
            available: exception.available,
            start:
              exception.startTime === null
                ? 0
                : databaseTimeToMinutes(exception.startTime),
            end:
              exception.endTime === null
                ? 24 * 60
                : databaseTimeToMinutes(exception.endTime),
          })),
      );

      for (const interval of intervals) {
        const intervalEnd = instantForMinute(date, interval.end, this.timeZone);
        for (
          let start = interval.start;
          start < interval.end;
          start += granularityMinutes
        ) {
          const startAt = instantForMinute(date, start, this.timeZone);
          const endAt = addMinutes(startAt, input.durationMinutes);
          if (endAt > intervalEnd) break;
          if (startAt < earliestAllowed) continue;
          if (startAt >= horizonEnd) continue;
          const extendedStart = addMinutes(startAt, -input.bufferBeforeMinutes);
          const extendedEnd = addMinutes(endAt, input.bufferAfterMinutes);
          if (
            busy.some((item) =>
              overlaps(extendedStart, extendedEnd, item.start, item.end),
            )
          ) {
            continue;
          }

          const localEnd = instantToLocalDateTime(endAt, this.timeZone);
          const startTime = timeFromMinutes(start);
          if (granted?.date === date && granted.startTime === startTime) {
            continue;
          }
          slots.push({
            date,
            startTime,
            endTime: localEnd.time,
          });
          if (slots.length >= input.maxSlots) return bySlot(slots);
        }
      }
    }

    return bySlot(slots);
  }

  /**
   * O horario que a profissional liberou para este caso (D-237): dispensa
   * expediente, dia fechado, bloqueio dela e antecedencia. Outro atendimento
   * ou reserva continua ocupando, e o passado nao volta.
   */
  private grantedSlot(
    input: {
      bufferAfterMinutes: number;
      bufferBeforeMinutes: number;
      durationMinutes: number;
    },
    now: Date,
    window: { busy: BusyInterval[]; rangeEnd: Date; rangeStart: Date },
  ): AvailableSlot | null {
    const startAt = this.grant?.startAt;
    if (!startAt || startAt < now) return null;
    if (startAt < window.rangeStart || startAt >= window.rangeEnd) return null;
    const endAt = addMinutes(startAt, input.durationMinutes);
    const taken = window.busy.some((item) =>
      overlaps(
        addMinutes(startAt, -input.bufferBeforeMinutes),
        addMinutes(endAt, input.bufferAfterMinutes),
        item.start,
        item.end,
      ),
    );
    if (taken) return null;
    const start = instantToLocalDateTime(startAt, this.timeZone);
    return {
      date: start.date,
      startTime: start.time,
      endTime: instantToLocalDateTime(endAt, this.timeZone).time,
    };
  }
}

function bySlot(slots: AvailableSlot[]): AvailableSlot[] {
  return slots.sort((left, right) =>
    `${left.date}T${left.startTime}`.localeCompare(
      `${right.date}T${right.startTime}`,
    ),
  );
}

function resolveIntervals(
  rules: Interval[],
  exceptions: Array<Interval & { available: boolean }>,
): Interval[] {
  const additions = exceptions
    .filter((exception) => exception.available)
    .map(({ start, end }) => ({ start, end }));
  const removals = exceptions
    .filter((exception) => !exception.available)
    .map(({ start, end }) => ({ start, end }));
  let intervals = mergeIntervals([...rules, ...additions]);
  for (const removal of removals) {
    intervals = intervals.flatMap((interval) => subtract(interval, removal));
  }
  return mergeIntervals(intervals);
}

function mergeIntervals(intervals: Interval[]): Interval[] {
  const sorted = intervals
    .filter((interval) => interval.start < interval.end)
    .sort((left, right) => left.start - right.start);
  const merged: Interval[] = [];
  for (const interval of sorted) {
    const previous = merged.at(-1);
    if (!previous || interval.start > previous.end) {
      merged.push({ ...interval });
    } else {
      previous.end = Math.max(previous.end, interval.end);
    }
  }
  return merged;
}

function subtract(interval: Interval, removal: Interval): Interval[] {
  if (removal.end <= interval.start || removal.start >= interval.end) {
    return [interval];
  }
  const result: Interval[] = [];
  if (removal.start > interval.start) {
    result.push({ start: interval.start, end: removal.start });
  }
  if (removal.end < interval.end) {
    result.push({ start: removal.end, end: interval.end });
  }
  return result;
}

function instantForMinute(
  date: string,
  minute: number,
  timeZone: string,
): Date {
  if (minute === 24 * 60) {
    return localDateTimeToInstant(addDays(date, 1), "00:00", timeZone);
  }
  return localDateTimeToInstant(date, timeFromMinutes(minute), timeZone);
}
