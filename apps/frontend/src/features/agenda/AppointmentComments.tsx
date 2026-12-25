"use client";

import clsx from "clsx";
import { type FormEvent, useState } from "react";

import { type Appointment } from "@/data";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { Button } from "@/shared/ui/Button";

import { bookingError } from "./bookingRules";

/**
 * Observações do agendamento, editáveis no próprio bloco (revisão de
 * 2026-12-25: só dava para escrever ao criar). É anotação interna: a cliente
 * não é avisada e o lembrete não muda.
 */
export function AppointmentComments({
  appointment,
  onSaved,
}: {
  appointment: Appointment;
  /** Sem ele, o bloco é só leitura. */
  onSaved?: (appointment: Appointment) => void;
}) {
  // `null` é a leitura; o texto em edição começa no que está gravado.
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (draft === null || busy || !onSaved) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await getProductServices().calendar.setAppointmentComments(
        appointment.id,
        { comments: draft.trim() },
      );
      setDraft(null);
      onSaved({ ...appointment, comments: saved.comments });
    } catch (caught) {
      setError(bookingError(caught, "Não foi possível salvar a observação."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="agenda-appt-block">
      <h2 className="agenda-appt-label">Observações</h2>
      {draft === null ? (
        <>
          <p
            className={clsx(
              "agenda-appt-text",
              !appointment.comments && "is-empty",
            )}
          >
            {appointment.comments || "Nenhuma observação."}
          </p>
          {onSaved && (
            <button
              className="agenda-new-note-button agenda-appt-adjust"
              onClick={() => setDraft(appointment.comments ?? "")}
              type="button"
            >
              {appointment.comments
                ? "Editar observação"
                : "Adicionar observação"}
            </button>
          )}
        </>
      ) : (
        <form
          aria-label="Observações"
          className="agenda-lifecycle-form"
          onSubmit={(event) => void save(event)}
        >
          <label className="field">
            <span>Anotação interna. A cliente não é avisada.</span>
            <textarea
              autoFocus
              maxLength={2_000}
              onChange={(event) => setDraft(event.target.value)}
              rows={3}
              value={draft}
            />
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="agenda-form-footer">
            <Button
              disabled={busy}
              onClick={() => {
                setDraft(null);
                setError(null);
              }}
              type="button"
              variant="secondary"
            >
              Voltar
            </Button>
            <Button loading={busy} type="submit">
              Salvar observação
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
