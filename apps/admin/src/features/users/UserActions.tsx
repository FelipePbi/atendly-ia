"use client";

import type { AdminUser } from "@avenly-ia/public-api-contract";
import { type FormEvent, useState } from "react";

import { reactivateUser, signOutUser, suspendUser } from "@/lib/api";
import { formText } from "@/lib/form";
import { plural } from "@/lib/format";
import { Dialog } from "@/ui/Dialog";

import { SupportPasswordDialog } from "./SupportPasswordDialog";

type Pending = "suspend" | "reactivate" | "sign-out" | "support";

export function UserActions({
  activeSessions,
  onChanged,
  user,
}: {
  activeSessions: number;
  onChanged: () => void;
  user: AdminUser;
}) {
  const [asking, setAsking] = useState<Pending | null>(null);
  const [done, setDone] = useState("");
  const close = (message = "") => {
    setAsking(null);
    setDone(message);
    if (message) onChanged();
  };
  const suspended = user.status === "SUSPENDED";
  return (
    <div className="adm-actions">
      {!suspended && (
        <button
          className="btn btn-primary"
          onClick={() => setAsking("support")}
          type="button"
        >
          Entrar como usuário
        </button>
      )}
      {suspended ? (
        <button
          className="btn btn-primary"
          onClick={() => setAsking("reactivate")}
          type="button"
        >
          Reativar usuário
        </button>
      ) : (
        <button
          className="btn btn-danger"
          onClick={() => setAsking("suspend")}
          type="button"
        >
          Inativar usuário
        </button>
      )}
      {activeSessions > 0 && (
        <button
          className="btn btn-secondary"
          onClick={() => setAsking("sign-out")}
          type="button"
        >
          Encerrar {plural(activeSessions, "sessão", "sessões")}
        </button>
      )}
      <p className={done ? "adm-check is-good" : "sr-only"} role="status">
        {done}
      </p>
      {asking === "support" && (
        <SupportPasswordDialog
          onClose={() => {
            close();
            onChanged();
          }}
          user={user}
        />
      )}
      {asking === "suspend" && <SuspendDialog onClose={close} user={user} />}
      {asking === "reactivate" && (
        <ConfirmDialog
          confirm="Reativar"
          done="Usuário reativado."
          onClose={close}
          run={() => reactivateUser(user.id)}
          text="A pessoa volta a entrar, e a IA e os lembretes voltam como estavam antes."
          title={`Reativar ${user.businessName}?`}
        />
      )}
      {asking === "sign-out" && (
        <ConfirmDialog
          confirm="Encerrar"
          done="Sessões encerradas."
          onClose={close}
          run={() => signOutUser(user.id)}
          text="A pessoa sai em todos os aparelhos e precisa entrar de novo. A IA continua atendendo."
          title="Encerrar as sessões?"
        />
      )}
    </div>
  );
}

function SuspendDialog({
  onClose,
  user,
}: {
  onClose: (message?: string) => void;
  user: AdminUser;
}) {
  const { busy, error, run, setError } = useAction(onClose);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = formText(event.currentTarget, "reason");
    if (reason.length < 3) {
      setError("Escreva o motivo.");
      return;
    }
    void run(() => suspendUser(user.id, reason), "Usuário inativado.");
  }
  return (
    <Dialog onClose={() => onClose()} title={`Inativar ${user.businessName}?`}>
      <form className="adm-form" noValidate onSubmit={submit}>
        <ul className="adm-consequences">
          <li>A pessoa sai na hora e não consegue mais entrar.</li>
          <li>A IA para de responder as clientes dela.</li>
          <li>Lembretes, retornos e cobranças não saem.</li>
          <li>Nada é apagado: reativar devolve tudo como estava.</li>
        </ul>
        <label className={error ? "field field-error" : "field"}>
          <span className="label">Motivo (fica no registro)</span>
          <input
            autoComplete="off"
            className="input"
            maxLength={300}
            name="reason"
          />
          {error && (
            <span className="field-help" role="alert">
              {error}
            </span>
          )}
        </label>
        <Buttons busy={busy} confirm="Inativar" danger onClose={onClose} />
      </form>
    </Dialog>
  );
}

function ConfirmDialog({
  confirm,
  done,
  onClose,
  run: action,
  text,
  title,
}: {
  confirm: string;
  done: string;
  onClose: (message?: string) => void;
  run: () => Promise<unknown>;
  text: string;
  title: string;
}) {
  const { busy, error, run } = useAction(onClose);
  return (
    <Dialog onClose={() => onClose()} title={title}>
      <form
        className="adm-form"
        onSubmit={(event) => {
          event.preventDefault();
          void run(action, done);
        }}
      >
        <p>{text}</p>
        {error && (
          <p className="adm-check is-bad" role="alert">
            {error}
          </p>
        )}
        <Buttons busy={busy} confirm={confirm} onClose={onClose} />
      </form>
    </Dialog>
  );
}

export function Buttons({
  busy,
  confirm,
  danger = false,
  onClose,
}: {
  busy: boolean;
  confirm: string;
  danger?: boolean;
  onClose: () => void;
}) {
  return (
    <div className="adm-actions">
      <button
        aria-busy={busy || undefined}
        className={danger ? "btn btn-danger" : "btn btn-primary"}
        disabled={busy}
        type="submit"
      >
        {busy && <span aria-hidden="true" className="spinner" />}
        <span>{confirm}</span>
      </button>
      <button
        className="btn btn-tertiary"
        onClick={() => onClose()}
        type="button"
      >
        Cancelar
      </button>
    </div>
  );
}

export function useAction(onClose: (message?: string) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(action: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onClose(message);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Não foi possível concluir.",
      );
      setBusy(false);
    }
  }
  return { busy, error, run, setError };
}
