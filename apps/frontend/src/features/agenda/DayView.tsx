"use client";

import clsx from "clsx";
import Link from "next/link";
import {
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import {
type Appointment,   appointmentStatusLabel, type TimeBlock
} from "@/data";
import { swatchProps } from "@/shared/serviceColor";

import { agendaDayHref, appointmentHref } from "./agendaLinks";
import {
  addDays,
  type AgendaEntry,
  appointmentServiceColors,
  type AvailabilityRuleLike,
  BOOKING_STEP_MINUTES,
  datesWithActiveAppointment,
  daySummaryHeading,
  describeEntry,
  entriesForDate,
  formatDate,
  formatDuration,
  isClosedDay,
  isFullDayClosure,
  isoDate,
  minutesToTime,
  outsideHoursRanges,
  parseDate,
  type ServiceColorMap,
  startOfWeek,
} from "./occupancy";
import { entryPlacement, layoutDayEntries } from "./timeGrid";

const WEEKDAY_LABELS = ["SEG", "TER", "QUA", "QUI", "SEX", "SÁB", "DOM"];

/**
 * Dia: a grade das 24 horas (D-240, pedido de 2026-12-27: "como no Google
 * Agenda"). Cada atendimento ocupa o lugar e o tamanho dele no tempo, e tocar
 * em qualquer horário vazio abre o "Novo" ali, também no dia sem nada marcado e
 * fora do expediente, que fica sombreado.
 */
export function DayView({
  availabilityRules = null,
  currentAppointmentId,
  date,
  entries,
  hasAvailability = null,
  hiddenWeekdays = [],
  onCreateAt,
  onSelectAppointment,
  onSelectBlock,
  onSelectDay,
  selectedAppointmentId,
  selectedBlockId,
  serviceColors,
}: {
  /** O expediente: fora dele a grade fica sombreada, e continua tocável. */
  availabilityRules?: AvailabilityRuleLike[] | null;
  /** Agendamento aberto ao lado (coluna da Agenda, D-110): a linha dele leva `aria-current="page"`. */
  currentAppointmentId?: string | null;
  date: string;
  entries: AgendaEntry[];
  /** `null` quando a disponibilidade não pôde ser lida: o motivo some, o resto continua. */
  hasAvailability?: boolean | null;
  hiddenWeekdays?: number[];
  /** Horário vazio abre o "Novo" nesse dia e hora; ausente sem permissão de criar. */
  onCreateAt?: (date: string, time: string) => void;
  /** Presente só a partir de 1024px (duas colunas): seleciona em vez de navegar. */
  onSelectAppointment?: (appointment: Appointment) => void;
  onSelectBlock?: (block: TimeBlock) => void;
  onSelectDay: (date: Date) => void;
  selectedAppointmentId?: string | null;
  selectedBlockId?: string | null;
  /** serviceId para colorToken, lido do catálogo; vazio deixa o traço neutro. */
  serviceColors?: ServiceColorMap;
}) {
  const now = useNow();
  const today = isoDate(now);
  const isToday = date === today;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const dayEntries = entriesForDate(entries, date);
  const rows = dayEntries
    .filter(isListedEntry)
    .sort((left, right) => left.startMinutes - right.startMinutes);
  const appointmentCount = dayEntries.filter(
    (entry) => entry.kind === "appointment",
  ).length;
  const blockCount = dayEntries.filter(
    (entry) => entry.kind === "block",
  ).length;
  const closedByOwner = dayEntries.some(isClosedDay);
  const closedDay = rows.length === 0 && hasAvailability === false;
  const weekStart = startOfWeek(parseDate(date));
  const activeDates = datesWithActiveAppointment(entries);
  // No passado não se marca; hoje, só do próximo quarto de hora em diante.
  const createFrom = !onCreateAt || date < today ? null : isToday ? nowMinutes : 0;

  return (
    <section
      aria-label={`Agenda de ${formatDate(date)}`}
      className="agenda-calendar agenda-day-panel"
    >
      <WeekStrip
        activeDates={activeDates}
        hiddenWeekdays={hiddenWeekdays}
        onSelectDay={onSelectDay}
        selectedDate={date}
        today={today}
        weekStart={weekStart}
      />
      <div className={clsx("agenda-day-summary", closedDay && "is-closed")}>
        <strong>
          {closedDay
            ? closedDayHeading(date, isToday)
            : daySummaryHeading(date, isToday)}
        </strong>
        <span>
          {closedDay
            ? "você não atende neste dia"
            : rows.length === 0 && createFrom !== null
              ? "toque num horário para agendar"
              : daySummaryLabel(appointmentCount, blockCount, closedByOwner)}
        </span>
      </div>
      <DayGrid
        createFrom={createFrom}
        date={date}
        nowMinutes={isToday ? nowMinutes : null}
        offHours={closedDay ? [[0, MINUTES_PER_DAY]] : offHours(availabilityRules, date, dayEntries)}
        onCreate={(minutes) => onCreateAt?.(date, minutesToTime(minutes))}
        renderEntry={(entry) => (
          <DayRow
            currentAppointmentId={currentAppointmentId}
            entry={entry}
            isPast={isPast(entry, date, today, nowMinutes)}
            onSelectAppointment={onSelectAppointment}
            onSelectBlock={onSelectBlock}
            returnTo={agendaDayHref(date)}
            selectedAppointmentId={selectedAppointmentId}
            selectedBlockId={selectedBlockId}
            serviceColors={serviceColors}
          />
        )}
        rows={rows}
      />
    </section>
  );
}

function closedDayHeading(date: string, isToday: boolean): string {
  if (isToday) return daySummaryHeading(date, true);
  const parsed = parseDate(date);
  const weekday = new Intl.DateTimeFormat("pt-BR", { weekday: "long" })
    .format(parsed)
    .replace(/-feira$/, "");
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${parsed.getDate()}`;
}

const MINUTES_PER_DAY = 24 * 60;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
/** Onde a grade abre quando nada no dia diz outra coisa. */
const DEFAULT_OPEN_MINUTES = 8 * 60;
/** Espaço acima do horário em que a grade abre. */
const LEAD_MINUTES = 20;

/** Fora do expediente, descontado o horário extra liberado para a data. */
function offHours(
  rules: AvailabilityRuleLike[] | null,
  date: string,
  entries: AgendaEntry[],
): Array<[number, number]> {
  let ranges = outsideHoursRanges(
    rules,
    parseDate(date).getDay(),
    0,
    MINUTES_PER_DAY,
  );
  for (const extra of entries) {
    if (extra.kind !== "exception-extra") continue;
    ranges = ranges.flatMap(([from, to]): Array<[number, number]> => [
      [from, Math.min(to, extra.startMinutes)],
      [Math.max(from, extra.endMinutes), to],
    ]);
  }
  return ranges.filter(([from, to]) => to > from);
}

/** Dia inteiro e horário extra não disputam lugar na grade: ficam no topo. */
function isAllDay(entry: AgendaEntry): boolean {
  return isFullDayClosure(entry) || entry.kind === "exception-extra";
}

function DayGrid({
  createFrom,
  date,
  nowMinutes,
  offHours: off,
  onCreate,
  renderEntry,
  rows,
}: {
  /** Primeiro minuto em que se pode marcar; `null` esconde os horários tocáveis. */
  createFrom: number | null;
  date: string;
  /** Agora, se o dia é hoje. */
  nowMinutes: number | null;
  offHours: Array<[number, number]>;
  onCreate: (minutes: number) => void;
  renderEntry: (entry: AgendaEntry) => ReactNode;
  rows: AgendaEntry[];
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const allDay = rows.filter(isAllDay);
  const timed = rows.filter((entry) => !isAllDay(entry));
  useFillHeight(scrollRef);

  // Abre onde o dia começa: hoje, uma hora antes de agora; nos outros, no
  // primeiro atendimento ou na abertura, o que vier antes.
  const opening = off[0]?.[0] === 0 && off[0][1] < MINUTES_PER_DAY ? off[0][1] : DEFAULT_OPEN_MINUTES;
  const openAt =
    nowMinutes === null
      ? Math.min(opening, ...timed.map((entry) => entry.startMinutes))
      : nowMinutes - 60;
  const openAtRef = useRef(openAt);
  useLayoutEffect(() => {
    openAtRef.current = openAt;
  });
  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const pixelsPerMinute = (element.firstElementChild?.clientHeight ?? 0) / MINUTES_PER_DAY;
    element.scrollTop = Math.max(
      0,
      (openAtRef.current - LEAD_MINUTES) * pixelsPerMinute,
    );
  }, [date]);

  return (
    <>
      {allDay.length > 0 && (
        <ul className="agenda-day-list agenda-day-allday">
          {allDay.map((entry) => (
            <li className="agenda-day-item" key={entry.key}>
              {renderEntry(entry)}
            </li>
          ))}
        </ul>
      )}
      <div
        aria-label="Horários do dia"
        className="agenda-day-scroll"
        ref={scrollRef}
        role="region"
        // Sem horário tocável, a região ainda rola pelo teclado.
        tabIndex={createFrom === null ? 0 : undefined}
      >
        <div className="agenda-day-grid">
          <div aria-hidden="true" className="agenda-day-axis">
            {HOURS.slice(1).map((hour) => (
              <span key={hour} style={at(hour * 60)}>
                {minutesToTime(hour * 60)}
              </span>
            ))}
          </div>
          <div className="agenda-day-canvas">
            {off.map(([from, to]) => (
              <span
                aria-hidden="true"
                className="agenda-day-off"
                data-testid="day-off-hours"
                key={from}
                style={at(from, to)}
              />
            ))}
            {timed.length > 0 && (
              <ul className="agenda-day-entries">
                {layoutDayEntries(timed).map(({ entry, lane }) => (
                  <li
                    className={clsx(
                      "agenda-day-item",
                      `is-${entry.kind}`,
                      entry.endMinutes - entry.startMinutes < 40 && "is-short",
                    )}
                    key={entry.key}
                    style={entryPlacement(entry, 0, lane)}
                  >
                    {renderEntry(entry)}
                  </li>
                ))}
              </ul>
            )}
            {createFrom !== null &&
              HOURS.filter((hour) => (hour + 1) * 60 > createFrom).map((hour) => (
                <HourSlot
                  date={date}
                  from={Math.max(hour * 60, nextStep(createFrom))}
                  hour={hour}
                  key={hour}
                  onCreate={onCreate}
                />
              ))}
            {nowMinutes !== null && (
              <span
                className="agenda-day-now"
                data-testid="day-now"
                style={at(nowMinutes)}
              >
                <span className="sr-only">Agora, {minutesToTime(nowMinutes)}</span>
              </span>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

function at(from: number, to?: number): CSSProperties {
  return {
    "--span": to === undefined ? undefined : (to - from) / 60,
    "--start": from / 60,
  } as CSSProperties;
}

function nextStep(minutes: number): number {
  return Math.ceil(minutes / BOOKING_STEP_MINUTES) * BOOKING_STEP_MINUTES;
}

/**
 * Uma hora vazia é um botão só, grande para o dedo, e o toque cai no quarto de
 * hora em que foi dado, como na Semana (D-236). O horário aparece sob o mouse e
 * enquanto o dedo está na tela. Pelo teclado não há posição: vale o começo.
 */
function HourSlot({
  date,
  from,
  hour,
  onCreate,
}: {
  date: string;
  /** O começo da hora, ou o próximo quarto de hora se ela já começou. */
  from: number;
  hour: number;
  onCreate: (minutes: number) => void;
}) {
  const [aimed, setAimed] = useState(from);
  function aim(event: MouseEvent<HTMLElement>): number {
    const { height, top } = event.currentTarget.getBoundingClientRect();
    if (event.detail === 0 && event.type === "click") return from;
    if (height <= 0) return from;
    const quarter = Math.min(
      3,
      Math.max(0, Math.floor(((event.clientY - top) / height) * 4)),
    );
    return Math.max(from, hour * 60 + quarter * BOOKING_STEP_MINUTES);
  }
  const day = new Intl.DateTimeFormat("pt-BR", {
    day: "numeric",
    month: "long",
    weekday: "long",
  }).format(parseDate(date));
  // Faltam menos de quinze minutos para a hora acabar: a seguinte assume.
  if (from >= (hour + 1) * 60) return null;
  return (
    <button
      aria-label={`Novo às ${minutesToTime(from)}, ${day}`}
      className="agenda-day-slot"
      onClick={(event) => onCreate(aim(event))}
      onMouseMove={(event) => setAimed(aim(event))}
      onPointerDown={(event) => setAimed(aim(event))}
      style={at(hour * 60)}
      type="button"
    >
      <span
        aria-hidden="true"
        className="agenda-day-slot-aim"
        style={at(Math.max(from, aimed) - hour * 60)}
      >
        {minutesToTime(Math.max(from, aimed))}
      </span>
    </button>
  );
}

/**
 * A grade rola dentro do espaço que sobra na tela, e os dias da semana ficam à
 * vista. Mede o topo dela e a estica até a borda de baixo, ou até a barra
 * inferior onde ela fica no fluxo (tablet).
 */
function useFillHeight(ref: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    function fit() {
      if (!element) return;
      const top = element.getBoundingClientRect().top + window.scrollY;
      const navHeight = Math.max(
        0,
        ...Array.from(
          document.querySelectorAll('nav[class*="bottom-nav"]'),
          (nav) => nav.getBoundingClientRect().height,
        ),
      );
      element.style.height = `${Math.max(MIN_GRID_HEIGHT, window.innerHeight - top - navHeight)}px`;
    }
    fit();
    // O aviso da casca e outras faixas acima podem entrar depois: qualquer
    // nó novo na página, ou mudança de tamanho, mede de novo no próximo quadro.
    let frame = 0;
    function refit() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    }
    window.addEventListener("resize", refit);
    const resizes =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(refit);
    resizes?.observe(document.body);
    const mutations = new MutationObserver(refit);
    mutations.observe(document.body, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", refit);
      resizes?.disconnect();
      mutations.disconnect();
    };
  }, [ref]);
}

/** Celular deitado: a grade nunca some, e a página rola. */
const MIN_GRID_HEIGHT = 320;

/** Intervalo só aparece depois do atendimento a que pertence. */
function isListedEntry(entry: AgendaEntry): boolean {
  if (entry.kind !== "buffer") return true;
  return (
    entry.appointment !== undefined &&
    entry.startMinutes >= timeOfAppointmentEnd(entry.appointment)
  );
}

function timeOfAppointmentEnd(appointment: Appointment): number {
  const [hours = 0, minutes = 0] = appointment.endTime.split(":").map(Number);
  return hours * 60 + minutes;
}

function isPast(
  entry: AgendaEntry,
  date: string,
  today: string,
  nowMinutes: number,
): boolean {
  if (date < today) return true;
  if (date > today) return false;
  return entry.endMinutes <= nowMinutes;
}

function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

function WeekStrip({
  activeDates,
  hiddenWeekdays,
  onSelectDay,
  selectedDate,
  today,
  weekStart,
}: {
  activeDates: Set<string>;
  hiddenWeekdays: number[];
  onSelectDay: (date: Date) => void;
  selectedDate: string;
  today: string;
  weekStart: Date;
}) {
  const hiddenSet = new Set(hiddenWeekdays);
  const days = Array.from({ length: 7 }, (_, index) =>
    addDays(weekStart, index),
  ).filter((day) => !hiddenSet.has(day.getDay()));

  return (
    <div className="agenda-week-strip" role="group" aria-label="Dias da semana">
      {days.map((day) => {
        const iso = isoDate(day);
        return (
          <button
            aria-current={iso === selectedDate ? "date" : undefined}
            className={clsx(
              "agenda-week-strip-day",
              iso === selectedDate && "is-selected",
              iso === today && "is-today",
              iso < today && "is-past",
            )}
            key={iso}
            onClick={() => onSelectDay(day)}
            type="button"
          >
            <span className="agenda-week-strip-label">
              {WEEKDAY_LABELS[(day.getDay() + 6) % 7]}
            </span>
            <span className="agenda-week-strip-number">{day.getDate()}</span>
            {activeDates.has(iso) ? (
              <span aria-hidden="true" className="agenda-week-strip-dot" />
            ) : (
              <span aria-hidden="true" className="agenda-week-strip-gap" />
            )}
          </button>
        );
      })}
    </div>
  );
}

function DayRow({
  currentAppointmentId,
  entry,
  isPast,
  onSelectAppointment,
  onSelectBlock,
  returnTo,
  selectedAppointmentId,
  selectedBlockId,
  serviceColors,
}: {
  currentAppointmentId?: string | null;
  entry: AgendaEntry;
  isPast: boolean;
  onSelectAppointment?: (appointment: Appointment) => void;
  onSelectBlock?: (block: TimeBlock) => void;
  /** O dia desta lista: o detalhe aberto pela linha volta a ele (D-167). */
  returnTo: string;
  selectedAppointmentId?: string | null;
  selectedBlockId?: string | null;
  serviceColors?: ServiceColorMap;
}) {
  const time = minutesToTime(entry.startMinutes);
  const block = entry.timeBlock;
  const appointment = entry.appointment;
  const className = clsx(
    "agenda-day-row",
    `is-${entry.kind}`,
    isPast && "is-past",
  );

  if (entry.kind === "buffer") {
    return (
      <div className="agenda-day-row is-buffer">
        <span aria-hidden="true" />
        <span aria-hidden="true" />
        <span className="agenda-day-buffer-text">
          intervalo · {entry.endMinutes - entry.startMinutes} min
        </span>
      </div>
    );
  }

  if (entry.kind === "appointment" && appointment) {
    const presentation = describeEntry(entry);
    const current =
      Boolean(currentAppointmentId) && appointment.id === currentAppointmentId;
    const selected = appointment.id === selectedAppointmentId;
    const content = (
      <AppointmentContent
        appointment={appointment}
        isPast={isPast}
        serviceColors={serviceColors}
        title={presentation.title}
      />
    );
    // O atendimento aberto ao lado (painel do Dia ou coluna da rota) fica
    // destacado, e não só pela cor: `aria-current` acompanha a classe
    // (pedido de 2026-10-12).
    const rowClass = clsx(
      className,
      presentation.isNoShow && "is-no-show",
      (onSelectAppointment ? selected : current) && "is-selected",
    );
    // A partir de 1024px a lista seleciona em vez de navegar: o painel de
    // detalhe abre ao lado, na mesma tela (Goal069 §2). Abaixo disso,
    // `onSelectAppointment` não é passado e o link navega como sempre.
    if (onSelectAppointment) {
      return (
        <button
          aria-current={selected ? "true" : undefined}
          aria-pressed={selected}
          className={rowClass}
          onClick={() => onSelectAppointment(appointment)}
          type="button"
        >
          {content}
        </button>
      );
    }
    return (
      <Link
        aria-current={current ? "page" : undefined}
        className={rowClass}
        href={appointmentHref(appointment.id, returnTo)}
      >
        {content}
      </Link>
    );
  }

  const content = <OccurrenceContent entry={entry} time={time} />;
  // Bloqueio abre a folha modal (D-166): a linha não fica destacada como
  // atendimento selecionado; `aria-pressed` diz que a folha é dela.
  const rowClass = className;

  // Bloqueio e compromisso pessoal levam às ações da ocorrência: remover ou
  // mover só esta, ou editar a série a partir daqui (Goal016, item 5).
  if (block && onSelectBlock) {
    return (
      <button
        aria-pressed={block.id === selectedBlockId}
        className={rowClass}
        onClick={() => onSelectBlock(block)}
        type="button"
      >
        {content}
      </button>
    );
  }

  return <div className={clsx(rowClass, "is-readonly")}>{content}</div>;
}

function AppointmentContent({
  appointment,
  isPast,
  serviceColors,
  title,
}: {
  appointment: Appointment;
  isPast: boolean;
  serviceColors?: ServiceColorMap;
  title: string;
}) {
  const status = appointment.status.toUpperCase();
  const colors = appointmentServiceColors(
    appointment,
    serviceColors ?? new Map(),
  );
  const parts = colors.length > 0 ? colors : [null];
  const meta = [
    `${appointment.startTime}–${appointment.endTime}`,
    serviceLabel(appointment),
    isPast ? null : priceLabel(appointment),
  ].filter((part): part is string => Boolean(part));
  // Agendado, e ninguém confirmou ainda que a cliente vem (D-242).
  const waiting =
    status !== "COMPLETED" &&
    status !== "NO_SHOW" &&
    !appointment.presenceConfirmedAt;

  return (
    <>
      <span aria-hidden="true" className="agenda-day-stripe">
        {parts.map((color, index) => (
          <span
            className="agenda-day-stripe-part"
            {...swatchProps(color)}
            key={index}
          />
        ))}
      </span>
      <span className="agenda-day-body">
        <span className="agenda-day-main">
          <strong className="agenda-day-name">{title}</strong>
          <span className="agenda-day-meta">{meta.join(" · ")}</span>
        </span>
        <span
          className={clsx(
            "agenda-day-status",
            status === "NO_SHOW" && "is-no-show",
            status === "COMPLETED" && "is-completed",
            waiting && "is-waiting",
          )}
        >
          {status === "NO_SHOW" ? (
            <BanIcon size={12} strokeWidth={2.25} />
          ) : status === "COMPLETED" ? (
            <CheckIcon size={12} strokeWidth={3} />
          ) : waiting ? (
            <span aria-hidden="true" className="agenda-day-status-dot" />
          ) : (
            <CheckIcon size={12} strokeWidth={3} />
          )}
          <span className="agenda-day-status-text">
            {appointmentStatusLabel(appointment)}
          </span>
        </span>
      </span>
    </>
  );
}

function OccurrenceContent({
  entry,
  time,
}: {
  entry: AgendaEntry;
  time: string;
}) {
  const presentation = describeEntry(entry);
  const duration = formatDuration(entry.endMinutes - entry.startMinutes);

  let body: ReactNode;
  if (entry.kind === "block") {
    body = (
      <span className="agenda-day-pill">
        <BanIcon size={15} strokeWidth={2} />
        <strong className="agenda-day-pill-title">{presentation.title}</strong>
        <span className="agenda-day-pill-meta">bloqueio · {duration}</span>
      </span>
    );
  } else if (entry.kind === "personal") {
    body = (
      <span className="agenda-day-personal">
        <PersonIcon />
        <strong className="agenda-day-personal-title">
          {presentation.title}
        </strong>
        <span className="agenda-day-personal-meta">
          · compromisso pessoal · {duration}
        </span>
      </span>
    );
  } else {
    // "Dia fechado · Feriado": o tipo saía como "exceção · indisponibilidade ·
    // 24 h", e a hora como 00:00 (revisão de 2026-12-25).
    body = (
      <span className="agenda-day-personal">
        <strong className="agenda-day-personal-title">
          {presentation.title}
        </strong>
        {!isClosedDay(entry) && (
          <span className="agenda-day-personal-meta">· {duration}</span>
        )}
        {presentation.detail && (
          <span className="agenda-day-personal-reason">
            {presentation.detail}
          </span>
        )}
      </span>
    );
  }

  return (
    <>
      <span className="agenda-day-time">{isClosedDay(entry) ? "" : time}</span>
      <span aria-hidden="true" />
      {body}
    </>
  );
}

function serviceLabel(appointment: Appointment): string {
  return (
    appointment.services.map((service) => service.name).join(" + ") ||
    appointment.title ||
    "Serviço não informado"
  );
}

function priceLabel(appointment: Appointment): string | null {
  const changed = appointment.finalValue ?? null;
  const totalPrice = changed ?? appointment.totalPrice;
  const totalPriceType =
    changed === null ? appointment.totalPriceType : "FIXED";
  if (totalPrice === null || totalPrice === undefined) return null;
  if (totalPriceType === "NONE") return null;
  const digits = Number.isInteger(totalPrice) ? 0 : 2;
  const amount = new Intl.NumberFormat("pt-BR", {
    currency: "BRL",
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
    style: "currency",
  }).format(totalPrice);
  return totalPriceType === "STARTING_AT" ? `a partir de ${amount}` : amount;
}

function daySummaryLabel(
  appointmentCount: number,
  blockCount: number,
  closed: boolean,
): string {
  const parts = [
    appointmentCount === 0
      ? "nenhum atendimento"
      : `${appointmentCount} ${appointmentCount === 1 ? "atendimento" : "atendimentos"}`,
  ];
  if (blockCount > 0) {
    parts.push(`${blockCount} ${blockCount === 1 ? "bloqueio" : "bloqueios"}`);
  }
  if (closed) {
    if (appointmentCount === 0) parts.shift();
    parts.push("dia fechado");
  }
  return parts.join(" · ");
}

function CheckIcon({
  size,
  strokeWidth,
}: {
  size: number;
  strokeWidth: number;
}) {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={strokeWidth}
      viewBox="0 0 24 24"
      width={size}
    >
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

function BanIcon({ size, strokeWidth }: { size: number; strokeWidth: number }) {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={strokeWidth}
      viewBox="0 0 24 24"
      width={size}
    >
      <circle cx="12" cy="12" r="8" />
      <path d="M6.5 6.5l11 11" />
    </svg>
  );
}

function PersonIcon() {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height={15}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      viewBox="0 0 24 24"
      width={15}
    >
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </svg>
  );
}
