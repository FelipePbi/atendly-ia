"use client";

import type {
  AdminSupportPassword,
  AdminUser,
} from "@avenly-ia/public-api-contract";
import { type FormEvent, useState } from "react";

import { createSupportPassword } from "@/lib/api";
import { formText } from "@/lib/form";
import { formatDateTime } from "@/lib/format";
import { Dialog } from "@/ui/Dialog";

/**
 * Senha temporária para entrar no app como o usuário (D-259). Ela só existe
 * nesta tela: fechar é perder, e gerar outra cancela a anterior.
 */
export function SupportPasswordDialog({
  onClose,
  user,
}: {
  onClose: () => void;
  user: AdminUser;
}) {
  const [access, setAccess] = useState<AdminSupportPassword | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = formText(event.currentTarget, "reason");
    setBusy(true);
    setError("");
    try {
      setAccess(await createSupportPassword(user.id, reason));
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Não foi possível concluir.",
      );
    }
    setBusy(false);
  }
  return (
    <Dialog onClose={onClose} title={`Entrar como ${user.businessName}`}>
      {access ? (
        <Access access={access} onClose={onClose} />
      ) : (
        <form className="adm-form" onSubmit={(event) => void submit(event)}>
          <ul className="adm-consequences">
            <li>A senha vale 15 minutos, uma vez e só nesta conta.</li>
            <li>Depois de entrar, o acesso dura 1 hora.</li>
            <li>A senha da pessoa continua a mesma, e ela não sai do app.</li>
            <li>A pessoa vê em Configurações, Atividade, que a Avenly entrou.</li>
          </ul>
          <label className="field">
            <span className="label">Motivo (opcional, só a administração vê)</span>
            <input
              autoComplete="off"
              className="input"
              maxLength={300}
              name="reason"
            />
          </label>
          {error && (
            <p className="adm-check is-bad" role="alert">
              {error}
            </p>
          )}
          <div className="adm-actions">
            <button
              aria-busy={busy || undefined}
              className="btn btn-primary"
              disabled={busy}
              type="submit"
            >
              {busy && <span aria-hidden="true" className="spinner" />}
              <span>Gerar senha temporária</span>
            </button>
            <button
              className="btn btn-tertiary"
              onClick={onClose}
              type="button"
            >
              Cancelar
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

function Access({
  access,
  onClose,
}: {
  access: AdminSupportPassword;
  onClose: () => void;
}) {
  return (
    <div className="adm-form">
      <p role="status">
        Senha pronta. Vale até {formatDateTime(access.expiresAt)}. Ela não aparece de
        novo depois de fechar.
      </p>
      <dl className="adm-secret">
        <CopyRow label="E-mail" value={access.email} />
        <CopyRow label="Senha temporária" value={access.password} />
      </dl>
      <p className="adm-secret-hint">
        Abra o endereço numa janela anônima. Na janela comum, você sai da conta
        que estiver aberta nela.
      </p>
      <dl className="adm-secret">
        <CopyRow label="Endereço" value={access.loginUrl} />
      </dl>
      <div className="adm-actions">
        <button className="btn btn-primary" onClick={onClose} type="button">
          Concluir
        </button>
      </div>
    </div>
  );
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
    } catch {
      setState("failed");
    }
  }
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
      <button
        aria-label={`Copiar ${label.toLowerCase()}`}
        className="btn btn-secondary btn-sm"
        onClick={() => void copy()}
        type="button"
      >
        {state === "copied" ? "Copiado" : "Copiar"}
      </button>
      {state !== "idle" && (
        <span
          className={state === "failed" ? "adm-check is-bad" : "sr-only"}
          role="status"
        >
          {state === "failed"
            ? "Não deu para copiar. Selecione o texto."
            : `${label}: copiado`}
        </span>
      )}
    </div>
  );
}
