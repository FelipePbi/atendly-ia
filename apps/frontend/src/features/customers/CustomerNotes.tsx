"use client";

import { type FormEvent, useId, useState } from "react";

import { BffHttpError, type CustomerNote } from "@/data";
import { Icon } from "@/shared/icons/Icon";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { Dialog } from "@/shared/ui/Dialog";

import { AuthorizationControl } from "./AuthorizationControl";

type CustomerNotesProps = {
  customerId: string;
  /**
   * A observação que está sendo escrita; `null` com o formulário fechado. Mora
   * no perfil para não se perder ao trocar de aba (revisão de 2026-12-25).
   */
  draft: string | null;
  notes: CustomerNote[];
  onChange: (next: CustomerNote[]) => void;
  onDraft: (next: string | null) => void;
};

export function CustomerNotes({
  customerId,
  draft,
  notes,
  onChange,
  onDraft,
}: CustomerNotesProps) {
  const creating = draft !== null;
  // Uma observação removida não volta: pede confirmação antes.
  const [removing, setRemoving] = useState<CustomerNote | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const bodyId = useId();

  async function createNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = draft?.trim();
    if (!body) return;
    setBusyId("new");
    setError(null);
    try {
      const created = await getProductServices().customers.createNote(
        customerId,
        { body },
      );
      onChange([created, ...notes]);
      onDraft(null);
    } catch (caught: unknown) {
      setError(
        requestError(caught, "Não foi possível registrar a observação."),
      );
    } finally {
      setBusyId(null);
    }
  }

  async function toggleAuthorization(note: CustomerNote) {
    setBusyId(note.id);
    setError(null);
    try {
      const updated = await getProductServices().customers.setNoteAuthorization(
        customerId,
        note.id,
        !note.aiAuthorized,
      );
      onChange(notes.map((item) => (item.id === note.id ? updated : item)));
    } catch (caught: unknown) {
      setError(
        requestError(
          caught,
          "Não foi possível alterar a autorização desta observação.",
        ),
      );
    } finally {
      setBusyId(null);
    }
  }

  async function removeNote(note: CustomerNote) {
    setBusyId(note.id);
    setError(null);
    try {
      await getProductServices().customers.deleteNote(customerId, note.id);
      onChange(notes.filter((item) => item.id !== note.id));
      setRemoving(null);
    } catch (caught: unknown) {
      setRemoving(null);
      setError(
        requestError(caught, "Não foi possível remover esta observação."),
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section aria-label="Observações" className="customer-notes">
      <h2 className="customer-field-label">
        Observações <span>· só você vê</span>
      </h2>

      {error && (
        <div className="customer-inline-error" role="alert">
          {error}
        </div>
      )}

      {notes.length === 0 && !creating && (
        <p className="muted small">Nenhuma observação registrada.</p>
      )}

      {notes.map((note) => (
        <article className="customer-note" key={note.id}>
          <p className="customer-note-body">{note.body}</p>
          <AuthorizationControl
            authorized={note.aiAuthorized}
            busy={busyId === note.id}
            onToggle={() => void toggleAuthorization(note)}
            variant="note"
          />
          <div className="customer-note-foot">
            <span>Registrada em {formatDateTime(note.createdAt)}</span>
            <button
              className="customer-note-remove"
              disabled={busyId === note.id}
              onClick={() => setRemoving(note)}
              type="button"
            >
              Remover
            </button>
          </div>
        </article>
      ))}

      {creating ? (
        <form
          className="customer-record-form"
          onSubmit={(event) => void createNote(event)}
        >
          <div className="field">
            <label className="label" htmlFor={bodyId}>
              Observação
            </label>
            <textarea
              className="input customer-record-textarea"
              id={bodyId}
              maxLength={2000}
              name="body"
              onChange={(event) => onDraft(event.target.value)}
              placeholder="Evite registrar informações pessoais que não sejam necessárias para o atendimento."
              required
              value={draft}
            />
          </div>
          <div className="customer-form-footer">
            <button
              className="btn btn-secondary"
              disabled={busyId === "new"}
              onClick={() => onDraft(null)}
              type="button"
            >
              Cancelar
            </button>
            <button
              className="btn btn-primary"
              disabled={busyId === "new"}
              type="submit"
            >
              {busyId === "new" ? "Salvando..." : "Salvar observação"}
            </button>
          </div>
        </form>
      ) : (
        <button
          className="customer-add-row"
          onClick={() => onDraft("")}
          type="button"
        >
          <Icon name="plus" />
          <span>Nova observação</span>
        </button>
      )}

      <p className="customer-privacy-hint">
        Evite registrar informações pessoais que não sejam necessárias para o
        atendimento.
      </p>

      <Dialog
        onClose={() => busyId === null && setRemoving(null)}
        open={removing !== null}
        title="Remover observação?"
      >
        <div className="customer-deactivate">
          <p className="customer-note-quote">{removing?.body}</p>
          <p>Ela sai do perfil e não dá para recuperar.</p>
          <div className="customer-deactivate-actions">
            <button
              className="btn btn-secondary"
              disabled={busyId !== null}
              onClick={() => setRemoving(null)}
              type="button"
            >
              Cancelar
            </button>
            <button
              className="btn btn-primary"
              disabled={busyId !== null}
              onClick={() => removing && void removeNote(removing)}
              type="button"
            >
              {busyId !== null ? "Removendo..." : "Remover observação"}
            </button>
          </div>
        </div>
      </Dialog>
    </section>
  );
}

function formatDateTime(value?: string | null): string {
  if (!value) return "Não informado";
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(value));
}

function requestError(error: unknown, fallback: string): string {
  if (!(error instanceof BffHttpError)) return fallback;
  const messages: Record<string, string> = {
    NETWORK_ERROR: "Não foi possível acessar a Avenly. Confira sua conexão.",
  };
  const message = messages[error.code] ?? fallback;
  return `${message} Referência: ${error.requestId}`;
}
