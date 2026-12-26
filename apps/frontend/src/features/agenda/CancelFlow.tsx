"use client";

import clsx from "clsx";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { type Appointment, type CalendarState } from "@/data";
import { Icon } from "@/shared/icons/Icon";
import { PushedBar } from "@/shared/layout/PushedBar";
import { useDeferredLoading } from "@/shared/motion/useDeferredLoading";
import { getProductServices } from "@/shared/runtime/ProductRuntime";

import { appointmentHref } from "./agendaLinks";
import {
  forgetAgendaChanges,
  recalledAppointment,
  recalledCalendar,
  rememberAppointment,
} from "./agendaMemory";
import { longDayLabel } from "./AppointmentDetail";
import { AppointmentFlowShell, ReadOnlyState } from "./AppointmentFlowShell";
import {
  bookingError,
  canChangeBooking,
  closedBookingMessage,
  customerHasPhone,
  NO_PHONE_NOTICE,
  useAttemptKey,
} from "./bookingRules";
import { customerLabel, parseDate, serviceNames } from "./occupancy";

const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Cancelamento em um passo (quadro A8, D-110 (e)): a própria sheet é a
 * confirmação — "Cancelar agendamento" cancela no toque. Abaixo de 1024 px ela
 * sobe sobre o detalhe, que fica inerte atrás; de 1024 px em diante é o
 * diálogo central do quadro de paisagem e desktop. O acordo comercial
 * gravado na criação (Goal007) é imutável e não é tocado aqui.
 */
export function CancelFlow({
  appointmentId,
  returnTo,
}: {
  appointmentId?: string;
  /** Origem do detalhe (D-167): o retorno ao detalhe a leva adiante. */
  returnTo?: string;
}) {
  const router = useRouter();
  const attemptKey = useAttemptKey();
  const titleId = useId();
  const sheetRef = useRef<HTMLElement>(null);
  // Vindo do detalhe, o agendamento e o calendário já estão na memória da
  // aba (D-167): a folha abre preenchida e a leitura abaixo revalida (D-168).
  const [seed] = useState(() => {
    const remembered = appointmentId
      ? recalledAppointment(appointmentId)
      : null;
    const rememberedCalendar = remembered ? recalledCalendar() : null;
    return remembered && rememberedCalendar
      ? { appointment: remembered, calendar: rememberedCalendar }
      : null;
  });
  const [appointment, setAppointment] = useState<Appointment | null>(
    seed?.appointment ?? null,
  );
  const [calendar, setCalendar] = useState<CalendarState | null>(
    seed?.calendar ?? null,
  );
  const [comments, setComments] = useState("");
  // Cancelar é sempre uma alteração relevante para o cliente (Goal021):
  // marcado por padrão, e a interface manda o campo sempre explicitamente —
  // nunca se apoia no default do contrato, que é o oposto.
  const [notifyCustomer, setNotifyCustomer] = useState(true);
  const [loading, setLoading] = useState(Boolean(appointmentId) && !seed);
  // Esqueleto só se a carga passar de ~150 ms, e nunca sob o splash (D-168).
  const showSkeleton = useDeferredLoading(loading);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(() =>
    appointmentId ? null : "O agendamento não foi informado.",
  );

  const detailHref = appointmentId
    ? appointmentHref(appointmentId, returnTo)
    : "/agenda";

  useEffect(() => {
    if (!appointmentId) return;
    const controller = new AbortController();
    Promise.all([
      getProductServices().calendar.getAppointment(
        appointmentId,
        controller.signal,
      ),
      getProductServices().calendar.getCalendar(controller.signal),
    ])
      .then(([appointmentResult, calendarResult]) => {
        setAppointment(appointmentResult);
        setCalendar(calendarResult);
        rememberAppointment(appointmentResult);
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted)
          setError(
            bookingError(caught, "Não foi possível preparar o cancelamento."),
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [appointmentId]);

  // Concluído, falta ou já cancelado: a tela diz por que não cancela.
  const closed = appointment !== null && !canChangeBooking(appointment.status);
  const sheetOpen = Boolean(
    appointment && !closed && calendar?.capabilities.createAppointments,
  );
  const reachable = appointment === null || customerHasPhone(appointment);

  // Foco preso na sheet, Esc volta ao detalhe e o foco retorna a quem estava
  // com ele — o que o diálogo compartilhado já faz, sem o cabeçalho dele.
  useEffect(() => {
    if (!sheetOpen) return;
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const panel = sheetRef.current;
    panel?.focus();
    document.body.classList.add("has-overlay");
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (!busy) router.replace(detailHref);
        return;
      }
      if (event.key !== "Tab" || !panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
      const first = items[0];
      const last = items.at(-1);
      if (
        event.shiftKey &&
        (document.activeElement === first || document.activeElement === panel)
      ) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.classList.remove("has-overlay");
      document.removeEventListener("keydown", onKeyDown);
      previous?.focus();
    };
  }, [busy, detailHref, router, sheetOpen]);

  async function cancel() {
    if (!appointment || busy) return;
    setBusy(true);
    setError(null);
    try {
      const input = {
        comments: comments.trim() || undefined,
        notifyCustomer: notifyCustomer && reachable,
      };
      const result = await getProductServices().calendar.cancelAppointment(
        appointment.id,
        input,
        attemptKey(input),
      );
      // O que a Agenda leu antes do cancelamento deixou de valer (D-167).
      forgetAgendaChanges();
      rememberAppointment(result);
      router.replace(appointmentHref(result.id, returnTo));
    } catch (caught) {
      setBusy(false);
      setError(
        bookingError(caught, "Não foi possível cancelar o agendamento."),
      );
    }
  }

  const readOnly =
    !loading && calendar && !calendar.capabilities.createAppointments;

  return (
    <AppointmentFlowShell
      agendaBar={false}
      appointmentRoute={{ date: appointment?.date ?? null, id: appointmentId }}
      bare
      calendar={calendar}
      loading={loading}
      title="Cancelar agendamento"
    >
      <div className="agenda-appt agenda-cancel">
        <div
          aria-hidden={sheetOpen ? "true" : undefined}
          className={clsx("agenda-cancel-behind", sheetOpen && "is-dimmed")}
          inert={sheetOpen}
        >
          <PushedBar backHref={detailHref} backLabel="Voltar ao agendamento" />
          <div className="agenda-appt-body">
            {loading ? (
              showSkeleton && (
                <>
                  <span className="skeleton skeleton-title" />
                  <span className="skeleton skeleton-line" />
                </>
              )
            ) : (
              <>
                {error && !sheetOpen && (
                  <p className="form-error" role="alert">
                    {error}
                  </p>
                )}
                {readOnly && (
                  <ReadOnlyState operation="cancelar agendamentos" />
                )}
                {closed && (
                  <p role="status">{closedBookingMessage(appointment.status)}</p>
                )}
                {appointment && (
                  <>
                    <div className="agenda-appt-when">
                      <span className="agenda-appt-label">
                        {longDayLabel(appointment.date)}
                      </span>
                      <span className="agenda-appt-hero">
                        {appointment.startTime}
                        <span> – {appointment.endTime}</span>
                      </span>
                    </div>
                    {!closed && <div className="agenda-cancel-card" />}
                  </>
                )}
              </>
            )}
          </div>
        </div>
        {sheetOpen && appointment && (
          <div className="agenda-cancel-layer">
            <h1 className="sr-only">Cancelar agendamento</h1>
            <Link
              aria-hidden="true"
              className="agenda-cancel-scrim"
              href={detailHref}
              replace
              tabIndex={-1}
            />
            <section
              aria-labelledby={titleId}
              aria-modal="true"
              className="agenda-cancel-sheet"
              ref={sheetRef}
              role="dialog"
              tabIndex={-1}
            >
              <div className="agenda-cancel-head">
                <h2 id={titleId}>Cancelar este agendamento?</h2>
                <p>
                  {customerLabel(appointment)} · {serviceNames(appointment)}
                  <br />
                  {shortWhen(appointment)}
                </p>
              </div>
              <div className="agenda-cancel-fields">
                {reachable ? (
                  <label className="agenda-cancel-notify">
                    <span className="agenda-cancel-check">
                      <input
                        checked={notifyCustomer}
                        type="checkbox"
                        onChange={(event) =>
                          setNotifyCustomer(event.target.checked)
                        }
                      />
                      <span
                        aria-hidden="true"
                        className="agenda-cancel-check-box"
                      >
                        <Icon name="check" />
                      </span>
                    </span>
                    <span className="agenda-cancel-notify-text">
                      <strong>Avisar a cliente pelo WhatsApp</strong>
                      <small>
                        Cancelamento é uma alteração relevante: recomendamos
                        avisar.
                      </small>
                    </span>
                  </label>
                ) : (
                  <p className="agenda-appt-text">{NO_PHONE_NOTICE}</p>
                )}
                <input
                  aria-label="Motivo (opcional, só para você)"
                  className="agenda-cancel-reason"
                  maxLength={500}
                  placeholder="Motivo (opcional, só para você)"
                  type="text"
                  value={comments}
                  onChange={(event) => setComments(event.target.value)}
                />
              </div>
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <div className="agenda-cancel-actions">
                <button
                  aria-busy={busy}
                  className="agenda-cancel-danger"
                  disabled={busy}
                  type="button"
                  onClick={() => void cancel()}
                >
                  Cancelar agendamento
                </button>
                <Link className="agenda-cancel-back" href={detailHref} replace>
                  Voltar
                </Link>
              </div>
            </section>
          </div>
        )}
      </div>
    </AppointmentFlowShell>
  );
}

/** "sexta, 19/09 às 15:30", como no quadro. */
function shortWhen(appointment: Appointment): string {
  const parsed = parseDate(appointment.date);
  const weekday = new Intl.DateTimeFormat("pt-BR", { weekday: "long" })
    .format(parsed)
    .replace("-feira", "");
  const day = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
  }).format(parsed);
  return `${weekday}, ${day} às ${appointment.startTime}`;
}
