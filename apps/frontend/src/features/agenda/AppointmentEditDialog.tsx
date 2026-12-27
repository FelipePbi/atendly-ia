"use client";

import { useEffect, useRef, useState } from "react";

import type { Appointment, Service } from "@/data";
import { Icon } from "@/shared/icons/Icon";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { DateField, TimeField } from "@/shared/ui/pickers/PickerFields";
import { showToast } from "@/shared/ui/toastBus";

import { recalledServiceCatalog } from "./agendaMemory";
import { readOccupancy } from "./AppointmentForm";
import { bookingError, customerHasPhone } from "./bookingRules";
import { occupyingEntries } from "./ConflictPanel";
import { isSlotConflictError, newIdempotencyKey } from "./holdSession";
import {
  type AgendaEntry,
  appointmentServiceColors,
  formatDuration,
  type ServiceColorMap,
} from "./occupancy";
import { rangeLabel, ServiceDurationStepper } from "./ServiceDurationStepper";
import {
  type ConflictAvailability,
  SlotConflictNotice,
} from "./SlotConflictNotice";

/** Um serviço como vai ficar no atendimento. */
type Draft = {
  defaultMinutes: number | null;
  minutes: number;
  name: string;
  serviceId: string;
};

interface ConflictState {
  entries: AgendaEntry[] | null;
  loading: boolean;
  reason: string;
  reasonError: string | null;
}

/**
 * "Editar" do detalhe (D-236, pedido de 2026-12-27): serviços, duração, dia e
 * hora no mesmo lugar, salvos de uma vez. Antes, trocar um serviço pedia
 * cancelar e marcar de novo.
 *
 * Quem fica mantém o preço combinado; só o serviço que entra vem do catálogo.
 * O horário ocupado mostra o mesmo aviso da remarcação, com o encaixe com
 * motivo como saída. A cliente só é avisada do que precisa saber (dia, hora ou
 * serviço) e só com a caixa marcada.
 */
export function AppointmentEditDialog({
  appointment,
  onClose,
  onSaved,
  serviceColors,
  timezone,
}: {
  appointment: Appointment;
  onClose: () => void;
  onSaved: (appointment: Appointment) => void;
  serviceColors: ServiceColorMap;
  timezone?: string | null;
}) {
  const manual = appointment.services.length === 0;
  const [date, setDate] = useState(appointment.date);
  const [startTime, setStartTime] = useState(appointment.startTime);
  const [drafts, setDrafts] = useState<Draft[]>(() =>
    appointment.services.map((service) => ({
      defaultMinutes: service.defaultDurationMinutes ?? null,
      // Um item antigo pode não ter duração própria: o atendimento tem.
      minutes:
        service.durationMinutes ??
        (appointment.services.length === 1 ? appointment.durationMinutes : 30),
      name: service.name,
      serviceId: service.serviceId,
    })),
  );
  const [title, setTitle] = useState(appointment.title ?? "");
  const [manualMinutes, setManualMinutes] = useState(
    appointment.durationMinutes,
  );
  const [catalog, setCatalog] = useState<Service[]>(
    () => recalledServiceCatalog()?.items ?? [],
  );
  const [adding, setAdding] = useState(false);
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<ConflictState | null>(null);
  const [availability, setAvailability] = useState<ConflictAvailability | null>(
    null,
  );
  const reasonRef = useRef<HTMLInputElement>(null);
  const colors = appointmentServiceColors(appointment, serviceColors);

  useEffect(() => {
    const controller = new AbortController();
    const { serviceCatalog, settings } = getProductServices();
    Promise.resolve()
      .then(() => serviceCatalog.list(controller.signal))
      .then((list) => setCatalog(list.items))
      .catch(() => undefined);
    // O expediente diz ao aviso de recusa o motivo verdadeiro.
    Promise.resolve()
      .then(() => settings.get(controller.signal))
      .then((state) => setAvailability(state.availability ?? null))
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  const total = manual
    ? manualMinutes
    : drafts.reduce((sum, draft) => sum + draft.minutes, 0);
  const moved =
    date !== appointment.date || startTime !== appointment.startTime;
  const before = appointment.services.map((service) => service.serviceId);
  const servicesChanged =
    drafts.length !== before.length ||
    drafts.some((draft) => !before.includes(draft.serviceId));
  const changed =
    moved ||
    servicesChanged ||
    total !== appointment.durationMinutes ||
    drafts.some(
      (draft) =>
        appointment.services.find(
          (service) => service.serviceId === draft.serviceId,
        )?.durationMinutes !== draft.minutes,
    ) ||
    (manual && title.trim() !== (appointment.title ?? ""));
  const relevant = moved || servicesChanged;
  const reachable = customerHasPhone(appointment);
  const addable = catalog.filter(
    (service) =>
      service.active &&
      service.durationMinutes !== null &&
      !drafts.some((draft) => draft.serviceId === service.id),
  );
  const complete =
    Boolean(date && startTime) &&
    total > 0 &&
    (manual ? title.trim().length > 0 : drafts.length > 0);

  /** Mudou algo: o conflito lido para o horário anterior não vale mais. */
  function touch() {
    setConflict(null);
    setError(null);
  }

  async function openConflict() {
    setConflict({ entries: null, loading: true, reason: "", reasonError: null });
    const entries = await readOccupancy(date, timezone);
    setConflict((current) =>
      current
        ? {
            ...current,
            entries:
              entries === null
                ? null
                : occupyingEntries(
                    // O próprio atendimento não ocupa contra ele mesmo.
                    entries.filter(
                      (entry) => entry.appointment?.id !== appointment.id,
                    ),
                    { date, durationMinutes: total, startTime },
                  ),
            loading: false,
          }
        : current,
    );
  }

  async function save(overlapReason?: string) {
    if (busy || !changed || !complete) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await getProductServices().calendar.editAppointment(
        appointment.id,
        {
          date,
          notifyCustomer: relevant && reachable && notify,
          overlapOverride: overlapReason ? true : undefined,
          overlapOverrideReason: overlapReason,
          services: drafts.map((draft) => ({
            durationMinutes: draft.minutes,
            serviceId: draft.serviceId,
          })),
          startTime,
          ...(manual
            ? { durationMinutes: manualMinutes, title: title.trim() }
            : {}),
        },
        newIdempotencyKey(),
      );
      showToast("Agendamento salvo.");
      onSaved(updated);
    } catch (caught) {
      if (!overlapReason && isSlotConflictError(caught)) {
        await openConflict();
        return;
      }
      setError(bookingError(caught, "Não foi possível salvar o agendamento."));
    } finally {
      setBusy(false);
    }
  }

  function submit() {
    if (!conflict) {
      void save();
      return;
    }
    if (conflict.loading || busy) return;
    const reason = conflict.reason.trim();
    if (!reason) {
      setConflict({
        ...conflict,
        reasonError:
          "Descreva o motivo do encaixe. Sem motivo, nada é salvo.",
      });
      reasonRef.current?.focus();
      return;
    }
    void save(reason);
  }

  return (
    <Dialog
      eyebrow={appointment.customer?.name ?? undefined}
      onClose={onClose}
      open
      title="Editar agendamento"
    >
      <form
        className="agenda-duration-dialog"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <div className="agenda-edit-when">
          <label className="field">
            <span className="label">Data</span>
            <DateField
              className="input"
              onValueChange={(value) => {
                setDate(value);
                touch();
              }}
              value={date}
            />
          </label>
          <label className="field">
            <span className="label">Início</span>
            <TimeField
              className="input"
              onValueChange={(value) => {
                setStartTime(value);
                touch();
              }}
              value={startTime}
            />
          </label>
        </div>

        {manual ? (
          <div className="agenda-edit-when">
            <label className="field">
              <span className="label">Atendimento</span>
              <input
                className="input"
                maxLength={200}
                onChange={(event) => {
                  setTitle(event.target.value);
                  touch();
                }}
                value={title}
              />
            </label>
            <label className="field">
              <span className="label">Duração (min)</span>
              <input
                className="input"
                inputMode="numeric"
                onChange={(event) => {
                  setManualMinutes(
                    Number(event.target.value.replace(/\D/g, "").slice(0, 3)),
                  );
                  touch();
                }}
                value={manualMinutes || ""}
              />
            </label>
          </div>
        ) : (
          <fieldset className="agenda-edit-services">
            <legend className="label">Serviços</legend>
            <div className="agenda-duration-list">
              {drafts.map((draft) => {
                const position = before.indexOf(draft.serviceId);
                return (
                  <div className="agenda-edit-service" key={draft.serviceId}>
                    <ServiceDurationStepper
                      color={
                        position >= 0
                          ? colors[position]
                          : (serviceColors.get(draft.serviceId) ?? null)
                      }
                      defaultMinutes={draft.defaultMinutes}
                      disabled={busy}
                      name={draft.name}
                      onChange={(minutes) => {
                        setDrafts((current) =>
                          current.map((item) =>
                            item.serviceId === draft.serviceId
                              ? { ...item, minutes }
                              : item,
                          ),
                        );
                        touch();
                      }}
                      value={draft.minutes}
                    />
                    <button
                      aria-label={`Tirar ${draft.name}`}
                      className="agenda-edit-remove"
                      disabled={busy}
                      onClick={() => {
                        setDrafts((current) =>
                          current.filter(
                            (item) => item.serviceId !== draft.serviceId,
                          ),
                        );
                        // O último saiu: a lista para escolher outro já abre.
                        if (drafts.length === 1) setAdding(true);
                        touch();
                      }}
                      type="button"
                    >
                      <Icon name="x" />
                    </button>
                  </div>
                );
              })}
            </div>
            {drafts.length === 0 && (
              <p className="muted" role="status">
                Escolha ao menos um serviço.
              </p>
            )}
            {adding ? (
              <div
                aria-label="Adicionar serviço"
                className="agenda-new-chips"
                role="group"
              >
                {addable.map((service) => (
                  <button
                    className="chip"
                    key={service.id}
                    onClick={() => {
                      setDrafts((current) => [
                        ...current,
                        {
                          defaultMinutes: service.durationMinutes,
                          minutes: service.durationMinutes ?? 0,
                          name: service.name,
                          serviceId: service.id,
                        },
                      ]);
                      setAdding(false);
                      touch();
                    }}
                    type="button"
                  >
                    {service.name}
                  </button>
                ))}
              </div>
            ) : (
              addable.length > 0 && (
                <button
                  aria-expanded={false}
                  className="agenda-new-note-button"
                  onClick={() => setAdding(true)}
                  type="button"
                >
                  <Icon name="plus" />
                  Adicionar serviço
                </button>
              )
            )}
          </fieldset>
        )}

        {complete && (
          <p aria-live="polite" className="agenda-duration-summary">
            <span>Horário</span>
            <strong>
              {rangeLabel(startTime, total)}
              <span className="sr-only"> · </span>
              <small>{formatDuration(total)}</small>
            </strong>
          </p>
        )}

        {relevant && reachable && (
          <label className="agenda-edit-notify">
            <input
              checked={notify}
              onChange={(event) => setNotify(event.target.checked)}
              type="checkbox"
            />
            <span>Avisar a cliente da mudança pelo WhatsApp</span>
          </label>
        )}

        {conflict && (
          <>
            <SlotConflictNotice
              availability={availability}
              date={date}
              durationMinutes={total}
              entries={conflict.entries}
              loading={conflict.loading}
              startTime={startTime}
            />
            <div className="agenda-new-block">
              <label className="label" htmlFor="agenda-edit-reason">
                Motivo do encaixe
              </label>
              <input
                aria-describedby={
                  conflict.reasonError ? "agenda-edit-reason-error" : undefined
                }
                aria-invalid={conflict.reasonError ? true : undefined}
                className="input"
                id="agenda-edit-reason"
                maxLength={500}
                onChange={(event) =>
                  setConflict({
                    ...conflict,
                    reason: event.target.value,
                    reasonError: null,
                  })
                }
                ref={reasonRef}
                value={conflict.reason}
              />
              {conflict.reasonError && (
                <p
                  className="form-error"
                  id="agenda-edit-reason-error"
                  role="alert"
                >
                  {conflict.reasonError}
                </p>
              )}
            </div>
          </>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <Button
            disabled={busy}
            onClick={onClose}
            type="button"
            variant="secondary"
          >
            Voltar
          </Button>
          <Button
            disabled={!changed || !complete || conflict?.loading === true}
            loading={busy}
            type="submit"
          >
            {conflict ? "Encaixar mesmo assim" : "Salvar"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
