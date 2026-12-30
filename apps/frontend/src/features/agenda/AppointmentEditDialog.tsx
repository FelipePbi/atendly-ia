"use client";

import { useEffect, useState } from "react";

import type { Appointment, Service } from "@/data";
import { Icon } from "@/shared/icons/Icon";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { Button } from "@/shared/ui/Button";
import { CurrencyInput } from "@/shared/ui/CurrencyInput";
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
  appointmentHasStarted,
  appointmentServiceColors,
  formatDuration,
  type ServiceColorMap,
} from "./occupancy";
import { OverlapNoteField } from "./OverlapNoteField";
import { rangeLabel, ServiceDurationStepper } from "./ServiceDurationStepper";
import {
  type ConflictAvailability,
  SlotConflictNotice,
} from "./SlotConflictNotice";

/** Preço fechado, em centavos; `null` quando o serviço não tem preço fixo. */
function fixedCents(service: {
  price: number | null;
  priceType: string;
}): number | null {
  return service.priceType === "FIXED" && service.price !== null
    ? Math.round(service.price * 100)
    : null;
}

/** Um serviço como vai ficar no atendimento. */
type Draft = {
  defaultMinutes: number | null;
  minutes: number;
  name: string;
  priceCents: number | null;
  serviceId: string;
};

interface ConflictState {
  entries: AgendaEntry[] | null;
  loading: boolean;
  reason: string;
}

/**
 * "Editar" do detalhe (D-236, pedido de 2026-12-27): serviços, duração, dia e
 * hora no mesmo lugar, salvos de uma vez. Antes, trocar um serviço pedia
 * cancelar e marcar de novo.
 *
 * Quem fica mantém o preço combinado; só o serviço que entra vem do catálogo.
 * O horário ocupado mostra o mesmo aviso da remarcação, com o encaixe
 * como saída. A cliente só é avisada do que precisa saber (dia, hora ou
 * serviço) e só com a caixa marcada.
 *
 * O que já começou também se edita (D-257): a cliente que veio para um serviço
 * e fez dois. Aí não oferece aviso, e o concluído fica no dia dele.
 *
 * O valor vale só para este atendimento (D-269): vem do serviço e pode subir ou
 * descer, antes ou depois de acontecer. É ele que vai para o faturamento.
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
  const started = appointmentHasStarted(appointment);
  const completed = appointment.status.toUpperCase() === "COMPLETED";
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
      priceCents: fixedCents(service),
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
  /** O valor digitado aqui; `undefined` enquanto ele segue os serviços. */
  const [typedCents, setTypedCents] = useState<number | null | undefined>();
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<ConflictState | null>(null);
  const [availability, setAvailability] = useState<ConflictAvailability | null>(
    null,
  );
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
  // O valor acompanha os serviços: parte do que foi cobrado, soma o que entrou
  // e tira o que saiu. O que está na tela é o que vai ser gravado.
  const registered = appointment.finalValue ?? null;
  const chargedBefore = registered ?? appointment.totalPrice;
  const priced = (list: Array<{ priceCents: number | null }>) =>
    list.reduce((sum, item) => sum + (item.priceCents ?? 0), 0);
  const addedDrafts = drafts.filter(
    (draft) => !before.includes(draft.serviceId),
  );
  const removedPrices = appointment.services
    .filter(
      (service) => !drafts.some((draft) => draft.serviceId === service.serviceId),
    )
    .map((service) => ({ priceCents: fixedCents(service) }));
  const followedCents =
    chargedBefore === null
      ? null
      : Math.max(
          0,
          Math.round(chargedBefore * 100) +
            priced(addedDrafts) -
            priced(removedPrices),
        );
  const valueCents = typedCents === undefined ? followedCents : typedCents;
  const withoutPrice = addedDrafts.filter((draft) => draft.priceCents === null);
  // O que a agenda concluiria sozinha: sem valor registrado, a soma dos preços.
  const impliedCents =
    registered !== null
      ? Math.round(registered * 100)
      : manual || drafts.some((draft) => draft.priceCents === null)
        ? null
        : priced(drafts);
  // Antes de acontecer, só grava valor que ela digitou: remarcar um "a partir de"
  // não pode transformar o mínimo em preço fechado.
  const settles = started || registered !== null || typedCents !== undefined;
  const finalValue =
    settles && valueCents !== null && valueCents !== impliedCents
      ? valueCents / 100
      : undefined;
  const changed =
    finalValue !== undefined ||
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
    setConflict({ entries: null, loading: true, reason: "" });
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

  async function save(overlapNote?: string) {
    if (busy || !changed || !complete) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await getProductServices().calendar.editAppointment(
        appointment.id,
        {
          date,
          finalValue,
          notifyCustomer: relevant && reachable && !started && notify,
          overlapOverride: overlapNote === undefined ? undefined : true,
          overlapOverrideReason: overlapNote || undefined,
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
      if (overlapNote === undefined && isSlotConflictError(caught)) {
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
    void save(conflict.reason.trim());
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
              disabled={completed}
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

        {completed && (
          <p className="agenda-duration-hint">
            Atendimento concluído: o dia não muda, e a cliente não recebe aviso.
          </p>
        )}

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
                        setTypedCents(undefined);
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
                      setTypedCents(undefined);
                      setDrafts((current) => [
                        ...current,
                        {
                          defaultMinutes: service.durationMinutes,
                          minutes: service.durationMinutes ?? 0,
                          name: service.name,
                          priceCents: fixedCents(service),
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

        {complete && (
          <div className="field">
            <label className="field">
              <span className="label">
                {started ? "Valor cobrado" : "Valor deste agendamento"}
              </span>
              <CurrencyInput
                aria-describedby="agenda-edit-value-help"
                className="input"
                // Serviço que entra ou sai reescreve o valor; digitar não.
                key={drafts.map((draft) => draft.serviceId).join()}
                defaultValueCents={settles ? valueCents : impliedCents}
                onValueChange={setTypedCents}
                placeholder="0,00"
              />
            </label>
            <p
              aria-live="polite"
              className="field-help"
              id="agenda-edit-value-help"
            >
              {!settles && impliedCents === null
                ? "Sem preço fechado: defina o valor ou deixe em branco."
                : withoutPrice.length > 0
                ? `${withoutPrice.map((draft) => draft.name).join(" e ")} não tem preço fixo: confira o valor.`
                : started
                  ? "É o que entra no faturamento."
                  : "Vale só para este agendamento. O preço do serviço não muda."}
            </p>
          </div>
        )}

        {relevant && reachable && !started && (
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
            <OverlapNoteField
              id="agenda-edit-reason"
              onChange={(reason) => setConflict({ ...conflict, reason })}
              value={conflict.reason}
            />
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
