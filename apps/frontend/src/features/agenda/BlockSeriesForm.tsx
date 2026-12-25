"use client";

import clsx from "clsx";
import { type FormEvent, useEffect, useMemo, useState } from "react";

import {
  type Appointment,
  type BlockSeries,
  type BlockSeriesRuleInput,
  type CalendarState,
  type TimeBlockKind,
} from "@/data";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { recall } from "@/shared/runtime/sessionMemory";
import { Button } from "@/shared/ui/Button";
import { DateField, TimeField } from "@/shared/ui/pickers/PickerFields";

import { agendaDayHref } from "./agendaLinks";
import {
  forgetAgendaChanges,
  recalledCalendar,
  rememberCalendar,
} from "./agendaMemory";
import {
  AppointmentFlowShell,
  ReadOnlyState,
  Summary,
  SummaryRow,
} from "./AppointmentFlowShell";
import { BLOCK_DRAFT_KEY, type BlockDraft } from "./BlockForm";
import { blockRefusalText } from "./blockRefusal";
import {
  addDays,
  customerLabel,
  formatDate,
  isoDate,
  parseDate,
  requestError,
  seriesConflicts,
  type SeriesOccurrenceConflict,
  serviceNames,
  timeBlockKindLabel,
} from "./occupancy";

const WEEKDAY_LABELS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
/** Segunda primeiro, como no resto da Agenda; o valor gravado continua 0=domingo. */
const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
/**
 * Término sugerido. Antes era hoje, e a série criada com o que já vinha na tela
 * quase sempre dava erro (revisão de 2026-12-25).
 */
const DEFAULT_LENGTH_DAYS = 90;

type Termination = "count" | "date";

const KINDS: Array<{ kind: TimeBlockKind; title: string }> = [
  { kind: "BLOCK", title: "Bloqueio" },
  { kind: "PERSONAL", title: "Compromisso pessoal" },
];

/**
 * Série finita de bloqueio/compromisso (Goal009/Goal016). O contrato recusa
 * data final e contagem juntas (`400 INVALID_BLOCK_SERIES_TERMINATION`) — a
 * tela escolhe exatamente uma das duas, nunca as duas nem nenhuma.
 */
export function BlockSeriesForm() {
  // O calendário que a Agenda já leu nesta aba entra na hora (D-167); a
  // leitura abaixo revalida. Sem ele, a tela carrega como antes (D-168).
  const [calendar, setCalendar] = useState<CalendarState | null>(
    recalledCalendar,
  );
  // "Repetir em dias fixos" traz o que "Bloquear horário" já tinha.
  const [draft] = useState(() => recall<BlockDraft>(BLOCK_DRAFT_KEY));
  const [kind, setKind] = useState<TimeBlockKind>(draft?.kind ?? "BLOCK");
  const [title, setTitle] = useState(draft?.title ?? "");
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>(() =>
    draft?.date ? [parseDate(draft.date).getDay()] : [],
  );
  const [startTime, setStartTime] = useState(draft?.startTime || "09:00");
  const [endTime, setEndTime] = useState(draft?.endTime || "10:00");
  const [seriesStartDate, setSeriesStartDate] = useState(
    draft?.date || isoDate(new Date()),
  );
  const [termination, setTermination] = useState<Termination>("date");
  const [seriesEndDate, setSeriesEndDate] = useState(() =>
    defaultEnd(draft?.date || isoDate(new Date())),
  );
  const [occurrenceCount, setOccurrenceCount] = useState(4);
  const [created, setCreated] = useState<BlockSeries | null>(null);
  const [conflict, setConflict] = useState<{
    conflicts: SeriesOccurrenceConflict[];
    reason: string;
    reasonError: string | null;
  } | null>(null);
  const [loading, setLoading] = useState(calendar === null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getProductServices()
      .calendar.getCalendar(controller.signal)
      .then((result) => {
        setCalendar(result);
        rememberCalendar(result);
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted)
          setError(requestError(caught, "Não foi possível carregar a agenda."));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  function toggleDay(day: number) {
    setDaysOfWeek((value) =>
      value.includes(day)
        ? value.filter((item) => item !== day)
        : [...value, day].sort(),
    );
  }

  function buildRule(): BlockSeriesRuleInput | null {
    if (daysOfWeek.length === 0) {
      setError("Escolha pelo menos um dia da semana.");
      return null;
    }
    if (startTime >= endTime) {
      setError("O fim deve ser posterior ao início.");
      return null;
    }
    if (seriesStartDate < isoDate(new Date())) {
      setError("Comece a série hoje ou numa data à frente.");
      return null;
    }
    if (termination === "date" && seriesEndDate < seriesStartDate) {
      setError("A data final deve ser posterior ao início da série.");
      return null;
    }
    if (termination === "count" && occurrenceCount <= 0) {
      setError("O número de repetições deve ser maior que zero.");
      return null;
    }
    return {
      daysOfWeek,
      endTime,
      kind,
      occurrenceCount: termination === "count" ? occurrenceCount : undefined,
      seriesEndDate: termination === "date" ? seriesEndDate : undefined,
      seriesStartDate,
      startTime,
      title: title.trim() || null,
    };
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const rule = buildRule();
    if (!rule) return;
    setBusy(true);
    setError(null);
    try {
      setCreated(
        await getProductServices().calendar.createBlockSeries({ rule }),
      );
      forgetAgendaChanges();
      setConflict(null);
    } catch (caught) {
      const conflicts = seriesConflicts(caught);
      if (conflicts) {
        setConflict({ conflicts, reason: "", reasonError: null });
        return;
      }
      setError(blockRefusalText(caught, "Não foi possível criar a série."));
    } finally {
      setBusy(false);
    }
  }

  async function skipConflicts() {
    if (!conflict || busy) return;
    setBusy(true);
    setError(null);
    try {
      const rule = buildRule();
      if (!rule) return;
      setCreated(
        await getProductServices().calendar.createBlockSeries({
          rule,
          skipConflicts: true,
        }),
      );
      forgetAgendaChanges();
      setConflict(null);
    } catch (caught) {
      setError(blockRefusalText(caught, "Não foi possível criar a série."));
    } finally {
      setBusy(false);
    }
  }

  async function forceOverlap() {
    if (!conflict || busy) return;
    const reason = conflict.reason.trim();
    if (!reason) {
      setConflict({
        ...conflict,
        reasonError: "Informe o motivo da sobreposição.",
      });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const rule = buildRule();
      if (!rule) return;
      setCreated(
        await getProductServices().calendar.createBlockSeries({
          forceOverlapReason: reason,
          rule,
        }),
      );
      forgetAgendaChanges();
      setConflict(null);
    } catch (caught) {
      setError(blockRefusalText(caught, "Não foi possível criar a série."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppointmentFlowShell
      calendar={calendar}
      description="Repita um bloqueio ou compromisso pessoal em dias fixos da semana, com início e fim definidos."
      loading={loading}
      title="Criar série de bloqueio"
    >
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!loading && calendar && !calendar.capabilities.manageAvailability ? (
        <ReadOnlyState operation="criar séries de bloqueio" />
      ) : created ? (
        <div className="agenda-flow-layout">
          <section className="agenda-form-card">
            <p className="eyebrow">Série criada</p>
            <h2>{created.title ?? timeBlockKindLabel(created.kind)}</h2>
            <div className="agenda-summary-list">
              <SummaryRow
                label="Tipo"
                value={timeBlockKindLabel(created.kind)}
              />
              <SummaryRow
                label="Dias"
                value={created.daysOfWeek
                  .map((day) => WEEKDAY_LABELS[day])
                  .join(", ")}
              />
              <SummaryRow
                label="Horário"
                value={`${created.startTime}–${created.endTime}`}
              />
              <SummaryRow
                label="Término"
                value={
                  created.seriesEndDate
                    ? `Até ${formatDate(created.seriesEndDate)}`
                    : `${created.occurrenceCount ?? "-"} ocorrências`
                }
              />
            </div>
            <div className="agenda-form-footer">
              <Button href={agendaDayHref(created.seriesStartDate)}>
                Voltar à agenda
              </Button>
            </div>
          </section>
        </div>
      ) : conflict ? (
        <SeriesConflictPanel
          busy={busy}
          conflicts={conflict.conflicts}
          onChooseAnother={() => setConflict(null)}
          onForce={() => void forceOverlap()}
          onReasonChange={(value) =>
            setConflict({ ...conflict, reason: value, reasonError: null })
          }
          onSkip={() => void skipConflicts()}
          reason={conflict.reason}
          reasonError={conflict.reasonError}
        />
      ) : (
        <div className="agenda-flow-layout">
          <form
            className="agenda-form-card block-series-form"
            onSubmit={(event) => void submit(event)}
          >
            <h2>Tipo</h2>
            <fieldset>
              <legend className="sr-only">Tipo de série</legend>
              <div
                aria-label="Tipo"
                className="block-series-options"
                role="radiogroup"
              >
                {KINDS.map((option) => (
                  <label
                    className={clsx(
                      "block-series-option",
                      kind === option.kind && "is-selected",
                    )}
                    key={option.kind}
                  >
                    <input
                      checked={kind === option.kind}
                      className="sr-only"
                      name="series-kind"
                      onChange={() => setKind(option.kind)}
                      type="radio"
                      value={option.kind}
                    />
                    {option.title}
                  </label>
                ))}
              </div>
            </fieldset>

            <h2>Dias e horário</h2>
            <fieldset>
              <legend className="sr-only">Dias da semana</legend>
              <div
                aria-label="Dias da semana"
                className="block-series-options"
                role="group"
              >
                {WEEKDAY_ORDER.map((day) => (
                  <label
                    className={clsx(
                      "block-series-option",
                      daysOfWeek.includes(day) && "is-selected",
                    )}
                    key={day}
                  >
                    <input
                      checked={daysOfWeek.includes(day)}
                      className="sr-only"
                      onChange={() => toggleDay(day)}
                      type="checkbox"
                    />
                    {WEEKDAY_LABELS[day]}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="agenda-form-grid">
              <label className="field is-wide">
                <span>Título (opcional)</span>
                <input
                  maxLength={200}
                  onChange={(event) => setTitle(event.target.value)}
                  value={title}
                />
              </label>
              <label className="field">
                <span>Início</span>
                <TimeField
                  required
                  value={startTime}
                  onValueChange={(value) => setStartTime(value)}
                />
              </label>
              <label className="field">
                <span>Fim</span>
                <TimeField
                  required
                  value={endTime}
                  onValueChange={(value) => setEndTime(value)}
                />
              </label>
              <label className="field">
                <span>Início da série</span>
                <DateField
                  min={isoDate(new Date())}
                  required
                  value={seriesStartDate}
                  onValueChange={(value) => {
                    setSeriesStartDate(value);
                    if (value && value > seriesEndDate) {
                      setSeriesEndDate(defaultEnd(value));
                    }
                  }}
                />
              </label>
            </div>

            <h2>Término</h2>
            <fieldset>
              <legend className="sr-only">Como a série termina</legend>
              <div className="agenda-form-grid">
                <div className="field">
                  <label>
                    <input
                      checked={termination === "date"}
                      name="termination"
                      onChange={() => setTermination("date")}
                      type="radio"
                    />{" "}
                    Até uma data
                  </label>
                  <DateField
                    aria-label="Data final da série"
                    disabled={termination !== "date"}
                    min={seriesStartDate}
                    value={seriesEndDate}
                    onValueChange={(value) => setSeriesEndDate(value)}
                  />
                </div>
                <div className="field">
                  <label>
                    <input
                      checked={termination === "count"}
                      name="termination"
                      onChange={() => setTermination("count")}
                      type="radio"
                    />{" "}
                    Número de repetições
                  </label>
                  <input
                    aria-label="Número de repetições da série"
                    disabled={termination !== "count"}
                    min={1}
                    type="number"
                    value={occurrenceCount}
                    onChange={(event) =>
                      setOccurrenceCount(Number(event.target.value))
                    }
                  />
                </div>
              </div>
            </fieldset>

            <div className="agenda-form-footer">
              <Button href="/agenda" variant="secondary">
                Cancelar
              </Button>
              <Button loading={busy} type="submit">
                Criar série
              </Button>
            </div>
          </form>
          <Summary title="Resumo">
            <SummaryRow
              label="Tipo"
              value={KINDS.find((option) => option.kind === kind)?.title ?? ""}
            />
            <SummaryRow
              label="Dias"
              value={
                daysOfWeek.length
                  ? daysOfWeek.map((day) => WEEKDAY_LABELS[day]).join(", ")
                  : "-"
              }
            />
            <SummaryRow label="Horário" value={`${startTime}–${endTime}`} />
            <SummaryRow
              label="Término"
              value={
                termination === "date"
                  ? `Até ${formatDate(seriesEndDate)}`
                  : `${occurrenceCount} ocorrências`
              }
            />
          </Summary>
        </div>
      )}
    </AppointmentFlowShell>
  );
}

function defaultEnd(start: string): string {
  return isoDate(addDays(parseDate(start), DEFAULT_LENGTH_DAYS));
}

/**
 * Quem são os atendimentos do conflito: a recusa só traz a data e o id, e a
 * tela pedia uma decisão sem dizer de qual cliente (revisão de 2026-12-25).
 * Sem a leitura, a lista fica só com as datas.
 */
function useConflictingAppointments(
  conflicts: SeriesOccurrenceConflict[],
): ReadonlyMap<string, Appointment> {
  const [found, setFound] = useState<ReadonlyMap<string, Appointment>>(
    new Map(),
  );
  const range = useMemo(() => {
    const dates = conflicts.map((item) => item.date).sort();
    const [startDate] = dates;
    const endDate = dates.at(-1);
    return startDate && endDate ? { endDate, startDate } : null;
  }, [conflicts]);
  useEffect(() => {
    if (!range) return;
    const controller = new AbortController();
    Promise.resolve()
      .then(() =>
        getProductServices().calendar.listAppointments(
          range,
          controller.signal,
        ),
      )
      .then((list) => {
        if (controller.signal.aborted) return;
        setFound(new Map((list ?? []).map((item) => [item.id, item])));
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [range]);
  return found;
}

/**
 * Conflito de série: cada ocorrência listada cobre um atendimento confirmado.
 * A tela mostra a lista antes de perguntar — pular só estas ocorrências ou
 * forçar a sobreposição com motivo — porque é uma decisão humana (Goal009).
 */
export function SeriesConflictPanel({
  busy,
  conflicts,
  onChooseAnother,
  onForce,
  onReasonChange,
  onSkip,
  reason,
  reasonError,
}: {
  busy: boolean;
  conflicts: SeriesOccurrenceConflict[];
  onChooseAnother: () => void;
  onForce: () => void;
  onReasonChange: (value: string) => void;
  onSkip: () => void;
  reason: string;
  reasonError: string | null;
}) {
  const appointments = useConflictingAppointments(conflicts);
  return (
    <section
      aria-labelledby="series-conflict-title"
      className="agenda-conflict"
    >
      <p className="eyebrow">Conflito na série</p>
      <h2 id="series-conflict-title">
        {conflicts.length === 1
          ? "1 data já tem atendimento marcado"
          : `${conflicts.length} datas já têm atendimento marcado`}
      </h2>
      {conflicts.length === 0 ? (
        <p className="muted">
          Não foi possível listar as ocorrências em conflito. A série foi
          recusada mesmo assim.
        </p>
      ) : (
        <ul className="agenda-conflict-list">
          {conflicts.map((item) => {
            const appointment = appointments.get(item.appointmentId);
            return (
              <li key={`${item.date}-${item.appointmentId}`}>
                <strong>{formatDate(item.date)}</strong>
                {appointment && (
                  <span>
                    {appointment.startTime}–{appointment.endTime} ·{" "}
                    {customerLabel(appointment)} · {serviceNames(appointment)}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <label className="field">
        <span>Motivo da sobreposição (para forçar)</span>
        <textarea
          aria-invalid={reasonError ? true : undefined}
          maxLength={500}
          onChange={(event) => onReasonChange(event.target.value)}
          rows={3}
          value={reason}
        />
      </label>
      {reasonError && (
        <p className="form-error" role="alert">
          {reasonError}
        </p>
      )}
      <p className="muted">
        Pular bloqueia só as outras datas. Forçar bloqueia todas: os
        atendimentos acima continuam marcados, e o motivo fica no bloqueio.
      </p>
      <div className="agenda-form-footer">
        <Button
          disabled={busy}
          onClick={onChooseAnother}
          type="button"
          variant="secondary"
        >
          Ajustar a série
        </Button>
        <Button
          loading={busy}
          onClick={onSkip}
          type="button"
          variant="secondary"
        >
          Pular estas ocorrências
        </Button>
        <Button loading={busy} onClick={onForce} type="button" variant="danger">
          Forçar sobreposição
        </Button>
      </div>
    </section>
  );
}
