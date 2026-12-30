"use client";

import clsx from "clsx";
import {
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { type AvailabilitySlot } from "@/data";
import { Icon } from "@/shared/icons/Icon";
import { prefersReducedMotion } from "@/shared/motion/reducedMotion";
import { DatePicker } from "@/shared/ui/pickers/DatePicker";
import { capitalize } from "@/shared/ui/pickers/dateTime";
import { PickerPopover } from "@/shared/ui/pickers/PickerPopover";

import { weekdayShort } from "./NewAppointmentFields";
import { addDays, isoDate, parseDate } from "./occupancy";

/** Cliente, serviço e horário, nesta ordem (D-258). */
export type BookingStep = 0 | 1 | 2;

/**
 * O topo do novo agendamento: diz em que passo a pessoa está, mostra o que ela
 * já escolheu e, tocado, volta para trocar. Substitui o resumo que se repetia
 * no meio da tela.
 */
export function BookingSteps({
  onGo,
  reachable,
  step,
  values,
}: {
  onGo: (step: BookingStep) => void;
  /** Até que passo dá para ir com o que já foi escolhido. */
  reachable: BookingStep;
  step: BookingStep;
  values: readonly [string, string, string];
}) {
  return (
    <ol aria-label="Passos" className="booking-steps">
      {(["Cliente", "Serviço", "Horário"] as const).map((label, index) => (
        <li key={label}>
          <button
            aria-current={index === step ? "step" : undefined}
            aria-label={`${label}: ${
              values[index] || (index === step ? "escolha" : "a escolher")
            }`}
            className={clsx(
              "booking-step",
              (index <= step || values[index]) && "is-filled",
            )}
            disabled={index > reachable}
            onClick={() => onGo(index as BookingStep)}
            type="button"
          >
            <span className="booking-step-label">{label}</span>
            <span className="booking-step-value">
              {values[index] || (index === step ? "Escolha" : "A escolher")}
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}

/** Quatro semanas: o que quase todo agendamento usa; o resto é do calendário. */
const STRIP_DAYS = 28;

/**
 * Os dias numa linha só, do tamanho da tela. Rola com o dedo ou pelas setas; o
 * calendário abre num painel para uma data distante.
 */
export function DayStrip({
  closedWeekdays,
  onChange,
  title,
  titleRef,
  value,
}: {
  closedWeekdays?: readonly number[];
  onChange: (value: string) => void;
  title: string;
  titleRef: RefObject<HTMLHeadingElement | null>;
  value: string;
}) {
  const today = isoDate(new Date());
  const [start, setStart] = useState(today);
  const [open, setOpen] = useState(false);
  const calendarRef = useRef<HTMLButtonElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const shown = useRef(false);
  const days = Array.from({ length: STRIP_DAYS }, (_, index) =>
    isoDate(addDays(parseDate(start), index)),
  );
  // A data escolhida longe daqui leva a faixa até ela.
  if (!days.includes(value)) {
    const next = value < today ? value : value > start ? value : today;
    if (next !== start) setStart(next);
  }

  useLayoutEffect(() => {
    const strip = stripRef.current;
    const day = strip?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!strip || !day || typeof strip.scrollTo !== "function") return;
    const smooth = shown.current && !prefersReducedMotion();
    shown.current = true;
    strip.scrollTo({
      behavior: smooth ? "smooth" : "auto",
      left: day.offsetLeft - (strip.clientWidth - day.offsetWidth) / 2,
    });
  }, [start, value]);

  function page(direction: 1 | -1) {
    const strip = stripRef.current;
    if (typeof strip?.scrollBy !== "function") return;
    strip.scrollBy({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
      left: direction * strip.clientWidth * 0.8,
    });
  }

  return (
    <section aria-label="Dia" className="booking-days">
      <div className="booking-days-head">
        <h2 aria-live="polite" ref={titleRef} tabIndex={-1}>
          {title}
        </h2>
        <button
          aria-label="Dias anteriores"
          className="booking-round is-arrow"
          onClick={() => page(-1)}
          type="button"
        >
          <Icon name="chevron-left" />
        </button>
        <button
          aria-label="Próximos dias"
          className="booking-round is-arrow"
          onClick={() => page(1)}
          type="button"
        >
          <Icon name="chevron-right" />
        </button>
        <button
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label="Abrir calendário"
          className="booking-round"
          onClick={() => setOpen((current) => !current)}
          ref={calendarRef}
          type="button"
        >
          <Icon name="calendar" />
        </button>
      </div>
      <div className="booking-strip" ref={stripRef}>
        {days.map((day) => {
          const date = parseDate(day);
          return (
            <button
              aria-label={fullDate(day)}
              aria-pressed={day === value}
              className="booking-day"
              data-closed={closedWeekdays?.includes(date.getDay()) || undefined}
              data-month-start={
                (date.getDate() === 1 && day !== start) || undefined
              }
              data-today={day === today || undefined}
              key={day}
              onClick={() => onChange(day)}
              type="button"
            >
              <span>{weekdayShort(day)}</span>
              <strong>{date.getDate()}</strong>
            </button>
          );
        })}
      </div>
      {open && (
        <PickerPopover
          anchorRef={calendarRef}
          label="Escolher outra data"
          onClose={(reason) => {
            setOpen(false);
            if (reason === "escape") calendarRef.current?.focus();
          }}
          preferredWidth={360}
        >
          <DatePicker
            autoFocus
            closedWeekdays={closedWeekdays}
            collapseOnPick={false}
            min={today}
            onChange={(day) => {
              setOpen(false);
              calendarRef.current?.focus();
              onChange(day);
            }}
            startExpanded
            value={value}
          />
        </PickerPopover>
      )}
    </section>
  );
}

/** Manhã de um lado; tarde e noite do outro. */
const COLUMNS = [
  [{ from: "00:00", label: "Manhã", until: "12:00" }],
  [
    { from: "12:00", label: "Tarde", until: "18:00" },
    { from: "18:00", label: "Noite", until: "24:00" },
  ],
] as const;

/**
 * Os horários livres por período, lado a lado quando cabem. Quatro por linha:
 * de 15 em 15 minutos, cada linha é uma hora. A grade ocupa a largura toda: a
 * sobra vira botão maior, e não espaço vazio.
 */
export function SlotBoard({
  onChoose,
  selected,
  slots,
}: {
  onChoose: (time: string) => void;
  selected: string;
  slots: readonly AvailabilitySlot[];
}) {
  const times = slots.map((slot) => slot.startTime);
  // Horário digitado à mão não está entre os oferecidos, mas foi escolhido.
  if (selected && !times.includes(selected)) times.push(selected);
  times.sort();
  const columns = COLUMNS.map((periods) =>
    periods
      .map(({ from, label, until }) => ({
        label,
        times: times.filter((time) => time >= from && time < until),
      }))
      .filter((period) => period.times.length > 0),
  ).filter((column) => column.length > 0);
  return (
    <div className="booking-periods">
      {columns.map((column) => (
        <div className="booking-column" key={column[0]?.label}>
          {column.map((period) => (
            <div
              aria-label={period.label}
              className="booking-period"
              key={period.label}
              role="group"
            >
              <span aria-hidden="true" className="booking-period-label">
                {period.label}
              </span>
              <div className="booking-slots">
                {period.times.map((time) => (
                  <label className="booking-slot" key={time}>
                    <input
                      checked={selected === time}
                      name="start-time"
                      onChange={() => onChoose(time)}
                      type="radio"
                    />
                    <span>{time}</span>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** Enquanto a agenda responde, a mesma grade: nada pula quando ela chega. */
export function SlotBoardLoading() {
  return (
    <div className="booking-periods" role="status">
      <span className="sr-only">Consultando disponibilidade…</span>
      {[8, 12].map((count) => (
        <div aria-hidden="true" className="booking-period" key={count}>
          <span className="booking-period-label skeleton" />
          <div className="booking-slots">
            {Array.from({ length: count }, (_, index) => (
              <span className="booking-slot-skeleton skeleton" key={index} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * O rodapé de cada passo: voltar, o que está escolhido e o próximo. Faz parte
 * da altura da tela, então nunca cobre o conteúdo nem deixa sobra embaixo.
 */
export function BookingFooter({
  children,
  error,
  onBack,
  backLabel,
  summary,
}: {
  backLabel?: string;
  children: ReactNode;
  error?: ReactNode;
  onBack?: () => void;
  summary?: ReactNode;
}) {
  return (
    <div className="booking-footer">
      {error}
      <div className="booking-footer-row">
        {onBack && (
          <button
            aria-label={backLabel}
            className="booking-round"
            onClick={onBack}
            type="button"
          >
            <Icon name="chevron-left" />
          </button>
        )}
        {summary && <div className="booking-footer-summary">{summary}</div>}
        {children}
      </div>
    </div>
  );
}

function fullDate(day: string): string {
  return capitalize(
    new Intl.DateTimeFormat("pt-BR", { dateStyle: "full" }).format(
      parseDate(day),
    ),
  );
}
