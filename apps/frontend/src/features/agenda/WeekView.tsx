"use client";

import clsx from "clsx";
import Link from "next/link";
import {
  type CSSProperties,
  type MouseEvent,
  useEffect,
  useState,
} from "react";

import { type TimeBlock } from "@/data";
import { swatchProps } from "@/shared/serviceColor";
import { useResolvedTheme } from "@/shared/theme/AppearanceProvider";

import { agendaDayHref, appointmentHref } from "./agendaLinks";
import {
  addDays,
  type AgendaEntry,
  appointmentServiceColors,
  type AvailabilityRuleLike,
  BOOKING_STEP_MINUTES,
  describeEntry,
  entriesForDate,
  formatDuration,
  isClosedDay,
  isFullDayClosure,
  isoDate,
  minutesToTime,
  outsideHoursRanges,
  parseDate,
  type ServiceColorMap,
  serviceLegend,
} from "./occupancy";
import { entryPlacement, layoutDayEntries } from "./timeGrid";
import {
  abbreviateClientName,
  LIGHT_INK,
  weekBarLabelInk,
} from "./weekBarLabel";

const WEEKDAY_LABELS = ["SEG", "TER", "QUA", "QUI", "SEX", "SÁB", "DOM"];
const MAP_START_HOUR = 8;
const MAP_END_HOUR = 20;

function mapBounds(allEntries: AgendaEntry[]): {
  endHour: number;
  hours: number[];
  startHour: number;
} {
  // O dia inteiro fechado vai de 0h a 24h e esticava a semana toda: os
  // atendimentos iam parar fora da tela (revisão de 2026-12-25).
  const entries = allEntries.filter((entry) => !isFullDayClosure(entry));
  const startHour = Math.min(
    MAP_START_HOUR,
    ...entries.map((entry) => Math.floor(entry.startMinutes / 60)),
  );
  const endHour = Math.max(
    MAP_END_HOUR,
    ...entries.map((entry) => Math.ceil(entry.endMinutes / 60)),
  );
  const hours: number[] = [];
  for (let hour = startHour; hour <= endHour; hour += 1) hours.push(hour);
  return { endHour, hours, startHour };
}

function weekRangeLabel(days: Date[]): string {
  const first = days[0];
  const last = days[days.length - 1];
  if (!first || !last) return "";
  const monthName = (value: Date) =>
    new Intl.DateTimeFormat("pt-BR", { month: "long" }).format(value);
  if (first.getMonth() === last.getMonth()) {
    return `${first.getDate()} – ${last.getDate()} de ${monthName(last)}`;
  }
  return `${first.getDate()} de ${monthName(first)} – ${last.getDate()} de ${monthName(last)}`;
}

/** A parte da entrada que cabe na grade: só o bloqueio de dia inteiro passa dela. */
function withinGrid(
  entry: AgendaEntry,
  startHour: number,
  endHour: number,
): AgendaEntry {
  return {
    ...entry,
    endMinutes: Math.min(entry.endMinutes, endHour * 60),
    startMinutes: Math.max(entry.startMinutes, startHour * 60),
  };
}

/**
 * O quarto de hora tocado dentro da hora (D-236): a hora continua um botão só,
 * grande o bastante para o dedo. Pelo teclado não há posição: vale a hora cheia.
 */
function quarterAt(event: MouseEvent<HTMLElement>): number {
  if (event.type === "click" && event.detail === 0) return 0;
  const { height, top } = event.currentTarget.getBoundingClientRect();
  if (height <= 0) return 0;
  const quarter = Math.floor(((event.clientY - top) / height) * 4);
  return Math.min(3, Math.max(0, quarter)) * BOOKING_STEP_MINUTES;
}

function gridHours(startHour: number, endHour: number): number[] {
  return Array.from(
    { length: endHour - startHour },
    (_, index) => startHour + index,
  );
}

function longDayLabel(day: Date): string {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "numeric",
    month: "long",
    weekday: "long",
  }).format(day);
}

/** "quinta, 15 de outubro": o nome do cabeçalho diz o dia que ele mostra. */
function shortDayLabel(day: Date): string {
  return longDayLabel(day).replace("-feira", "");
}

function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

export function WeekView({
  availabilityRules = null,
  entries,
  hiddenWeekdays = [],
  onCreateAt,
  onSelectBlock,
  onSelectDay,
  onShowHiddenDays,
  selectedBlockId = null,
  selectedDate = null,
  serviceColors,
  start,
}: {
  availabilityRules?: AvailabilityRuleLike[] | null;
  entries: AgendaEntry[];
  hiddenWeekdays?: number[];
  /** Hora vazia da grade abre o "Novo" da Agenda nesse dia e hora; ausente sem permissão de criar. */
  onCreateAt?: (date: string, time: string) => void;
  /** Bloqueio e compromisso pessoal abrem as ações da ocorrência, como no Dia. */
  onSelectBlock?: (block: TimeBlock) => void;
  /**
   * O cabeçalho de um dia o escolhe para o resumo abaixo da grade, sem sair
   * da Semana (pedido de 2026-10-12); "Abrir dia" no resumo é que leva ao Dia.
   */
  onSelectDay: (date: Date) => void;
  /** Abre "Dias visíveis", a partir do aviso de dia oculto com atendimento. */
  onShowHiddenDays?: () => void;
  selectedBlockId?: string | null;
  /** O dia escolhido: coluna com fundo suave e número cheio, com `aria-pressed`. */
  selectedDate?: string | null;
  /** serviceId para colorToken, lido do catálogo; vazio deixa o traço neutro. */
  serviceColors?: ServiceColorMap;
  start: string;
}) {
  const colors: ServiceColorMap = serviceColors ?? new Map();
  const startDate = parseDate(start);
  const hiddenSet = new Set(hiddenWeekdays);
  const days = Array.from({ length: 7 }, (_, index) =>
    addDays(startDate, index),
  ).filter((day) => !hiddenSet.has(day.getDay()));
  const now = useNow();
  const today = isoDate(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const dayIsos = new Set(days.map(isoDate));
  const weekEntries = entries.filter((entry) => dayIsos.has(entry.date));
  const { endHour, hours, startHour } = mapBounds(weekEntries);
  const appointmentCount = weekEntries.filter(
    (entry) => entry.kind === "appointment",
  ).length;
  const hiddenNotice = hiddenDaysNotice(entries, startDate, hiddenSet);
  const legend = serviceLegend(weekEntries, colors);
  const hasUncolored = legend.some((item) => item.color === null);
  const windowStyle = {
    "--hours": endHour - startHour,
    "--visible-days": days.length,
  } as CSSProperties;

  return (
    <section
      aria-label="Mapa da semana"
      className="week-map"
      style={windowStyle}
    >
      <div className="week-map-summary">
        <span className="week-map-range">{weekRangeLabel(days)}</span>
        <span className="week-map-count">
          {appointmentCount}{" "}
          {appointmentCount === 1 ? "atendimento" : "atendimentos"}
        </span>
      </div>
      {hiddenNotice && (
        <p className="week-map-hidden">
          {hiddenNotice}
          {onShowHiddenDays && (
            <button onClick={onShowHiddenDays} type="button">
              Mostrar
            </button>
          )}
        </p>
      )}
      <div className="week-map-board">
        <div className="week-map-axis" aria-hidden="true">
          {hours.map((hour) => (
            <span
              // Todas as horas, uma sim e outra não em destaque: dá para achar
              // onde tocar sem encher o eixo (pedido de 2026-12-30).
              className={clsx(
                "week-map-hour",
                (hour - startHour) % 2 === 1 && "is-between",
              )}
              key={hour}
              style={{ "--at": hour - startHour } as CSSProperties}
            >
              {hour}h
            </span>
          ))}
        </div>
        <div className="week-map-days">
          {days.map((day) => {
            const iso = isoDate(day);
            const isToday = iso === today;
            const allDayEntries = entriesForDate(entries, iso);
            const closure = allDayEntries.find(isClosedDay);
            const dayEntries = allDayEntries.filter(
              (entry) => !isClosedDay(entry),
            );
            const outside = outsideHoursRanges(
              availabilityRules,
              day.getDay(),
              startHour * 60,
              endHour * 60,
            );
            const isSelected = iso === selectedDate;
            return (
              <div
                className={clsx("week-map-day", isSelected && "is-selected")}
                key={iso}
              >
                {/* Nome acessivel comeca pelo texto visivel ("QUI 15"),
                    WCAG 2.5.3: quem usa comando de voz diz o que ve. */}
                <button
                  aria-pressed={isSelected}
                  className={clsx(
                    "week-map-head",
                    isToday && "is-today",
                    isSelected && "is-selected",
                  )}
                  onClick={() => onSelectDay(day)}
                  type="button"
                >
                  <span className="week-map-weekday">
                    {WEEKDAY_LABELS[(day.getDay() + 6) % 7]}
                  </span>
                  <span className="week-map-date">{day.getDate()}</span>
                  <span className="sr-only">
                    {`, mostrar ${shortDayLabel(day)}`}
                  </span>
                </button>
                <div
                  className={clsx("week-map-column", closure && "is-closed")}
                >
                  {closure && (
                    <p className="week-map-closed">
                      <span>Fechado</span>
                      {closure.exception?.reason && (
                        <span className="sr-only">
                          : {closure.exception.reason}
                        </span>
                      )}
                    </p>
                  )}
                  {/* Fechado vale para a coluna toda: a sombra de "fora do
                      horário" por cima apagava a palavra e o hachurado. */}
                  {(closure ? [] : outside).map(([from, to]) => (
                    <span
                      aria-hidden="true"
                      className="week-map-off"
                      data-testid="week-off-hours"
                      key={from}
                      style={
                        {
                          "--span": (to - from) / 60,
                          "--start": from / 60 - startHour,
                        } as CSSProperties
                      }
                    />
                  ))}
                  {/* Uma hora vazia é um botão por baixo das barras: a barra
                   * por cima recebe o clique dela, o resto da hora abre o
                   * "Novo" (validação de 2026-10-12: clicar na grade não fazia nada). */}
                  {onCreateAt &&
                    gridHours(startHour, endHour).map((hour) => {
                      const time = `${String(hour).padStart(2, "0")}:00`;
                      return (
                        <button
                          aria-label={`Novo às ${time}, ${longDayLabel(day)}`}
                          className="week-map-slot"
                          key={hour}
                          onClick={(event) =>
                            onCreateAt(
                              iso,
                              minutesToTime(hour * 60 + quarterAt(event)),
                            )
                          }
                          data-time={time}
                          // O fundo e o horário escrito acompanham o quarto
                          // de hora sob o mouse.
                          onMouseMove={(event) => {
                            const minutes = quarterAt(event);
                            const slot = event.currentTarget;
                            slot.style.setProperty(
                              "--quarter",
                              String(minutes / BOOKING_STEP_MINUTES),
                            );
                            slot.dataset.time = minutesToTime(
                              hour * 60 + minutes,
                            );
                          }}
                          style={
                            { "--start": hour - startHour } as CSSProperties
                          }
                          type="button"
                        />
                      );
                    })}
                  {layoutDayEntries(dayEntries).map(({ entry, lane }) => (
                    <WeekEntryBar
                      colors={colors}
                      endHour={endHour}
                      entry={entry}
                      // Ontem também passou: só hoje esmaecia, e a semana
                      // anterior parecia por vir (revisão de 2026-12-25).
                      isPast={
                        iso < today ||
                        (isToday && entry.endMinutes <= nowMinutes)
                      }
                      key={entry.key}
                      lane={lane}
                      onSelectBlock={onSelectBlock}
                      selectedBlockId={selectedBlockId}
                      startHour={startHour}
                    />
                  ))}
                  {isToday &&
                    nowMinutes >= startHour * 60 &&
                    nowMinutes <= endHour * 60 && (
                      <span
                        aria-hidden="true"
                        className="week-map-now"
                        style={
                          {
                            "--start": nowMinutes / 60 - startHour,
                          } as CSSProperties
                        }
                      />
                    )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {legend.length > 0 && (
        <ul aria-label="Legenda de serviços" className="week-map-legend">
          {legend
            .filter((item) => item.color !== null)
            .map((item) => (
              <li key={item.key}>
                <span
                  aria-hidden="true"
                  className="week-map-dot"
                  {...swatchProps(item.color)}
                />
                {item.name}
              </li>
            ))}
          {hasUncolored && (
            <li>
              <span aria-hidden="true" className="week-map-dot is-none" />
              Sem cor definida
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

/** "1 dia oculto com 10 atendimentos"; sem atendimento escondido, nada a dizer. */
function hiddenDaysNotice(
  entries: AgendaEntry[],
  startDate: Date,
  hidden: Set<number>,
): string | null {
  let count = 0;
  let days = 0;
  for (let index = 0; index < 7; index += 1) {
    const day = addDays(startDate, index);
    if (!hidden.has(day.getDay())) continue;
    const inDay = entriesForDate(entries, isoDate(day)).filter(
      (entry) => entry.kind === "appointment",
    ).length;
    if (inDay === 0) continue;
    count += inDay;
    days += 1;
  }
  if (days === 0) return null;
  return `${days === 1 ? "1 dia oculto" : `${days} dias ocultos`} com ${count} ${count === 1 ? "atendimento" : "atendimentos"}`;
}

function WeekEntryBar({
  colors,
  endHour,
  entry,
  isPast,
  lane,
  onSelectBlock,
  selectedBlockId,
  startHour,
}: {
  colors: ServiceColorMap;
  endHour: number;
  entry: AgendaEntry;
  isPast: boolean;
  lane: { index: number; total: number };
  onSelectBlock?: (block: TimeBlock) => void;
  selectedBlockId: string | null;
  startHour: number;
}) {
  const theme = useResolvedTheme();
  const presentation = describeEntry(entry);
  const timeRange = `${minutesToTime(entry.startMinutes)}–${minutesToTime(entry.endMinutes)}`;
  // Nome e serviço no nome acessível, sem perder o tipo (`typeLabel`): sem ele,
  // um bloqueio e um compromisso com o mesmo título ficam com o mesmo nome
  // acessível (D-089, item 2). `presentation.detail` já traz "<serviço> ·
  // <duração>" para atendimento.
  const label = `${presentation.typeLabel}: ${[
    presentation.title,
    presentation.detail,
    timeRange,
    presentation.statusText,
  ]
    .filter(Boolean)
    .join(", ")}`;

  const appointment = entry.kind === "appointment" ? entry.appointment : null;
  const tokens = appointment
    ? appointmentServiceColors(appointment, colors)
    : [];
  const labelInk = weekBarLabelInk(tokens, isPast, theme);
  const serviceText = appointment
    ? appointment.services.map((service) => service.name).join(" + ") ||
      appointment.title ||
      "Serviço não informado"
    : null;
  const subText =
    serviceText ??
    (entry.kind === "block" || entry.kind === "personal"
      ? `${entry.kind === "personal" ? "compromisso pessoal" : "bloqueio"}${
          entry.kind === "block"
            ? ` · ${formatDuration(entry.endMinutes - entry.startMinutes)}`
            : ""
        }`
      : presentation.detail);

  const className = clsx("week-bar", `is-${entry.kind}`, {
    "is-no-show": presentation.isNoShow,
    "is-past": isPast,
  });
  const style = entryPlacement(
    withinGrid(entry, startHour, endHour),
    startHour,
    lane,
  );
  const content = (
    <>
      {appointment && (
        <>
          <i
            aria-hidden="true"
            className={clsx("week-bar-stripe", tokens.length > 1 && "is-split")}
          >
            {(tokens.length > 0 ? tokens : [null]).map((token, index) => (
              <b {...swatchProps(token)} key={`${token}-${index}`} />
            ))}
          </i>
          <span className="week-bar-text">
            <span className="week-bar-name">{presentation.title}</span>
            <span className="week-bar-sub is-inline">{subText}</span>
          </span>
          {/* Celular (pedido de 2026-10-12): o nome abreviado, na cor que
           * contrasta com o traço; só visual, o nome acessível é o `label`. */}
          <span
            aria-hidden="true"
            className={clsx(
              "week-bar-label",
              labelInk === LIGHT_INK && "is-light",
            )}
            style={{ color: labelInk }}
          >
            {appointment.customer?.name?.trim()
              ? abbreviateClientName(appointment.customer.name)
              : presentation.title}
          </span>
        </>
      )}
      {!appointment && (
        <span className="week-bar-text">
          <span className="week-bar-name">{presentation.title}</span>
          <span className="week-bar-sub">{subText}</span>
        </span>
      )}
    </>
  );

  // O cartão abre o mesmo detalhe do Dia e do Mês (validação de 2026-10-12:
  // clicar no atendimento na Semana não fazia nada).
  if (appointment) {
    return (
      <Link
        aria-label={label}
        className={className}
        href={appointmentHref(appointment.id, agendaDayHref(appointment.date))}
        style={style}
      >
        {content}
      </Link>
    );
  }

  const block = entry.timeBlock;
  if (block && onSelectBlock) {
    return (
      <button
        aria-label={label}
        aria-pressed={block.id === selectedBlockId}
        className={className}
        onClick={() => onSelectBlock(block)}
        style={style}
        type="button"
      >
        {content}
      </button>
    );
  }

  return (
    <div aria-label={label} className={className} style={style}>
      {content}
    </div>
  );
}
