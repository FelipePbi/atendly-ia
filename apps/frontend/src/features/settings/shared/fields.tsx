"use client";

import { useId, useState } from "react";

import { Icon } from "@/shared/icons/Icon";

export function ToneChoice({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: () => void;
}) {
  return (
    <label className="settings-tone-choice">
      <input checked={checked} name="tone" type="radio" onChange={onChange} />
      <span className="settings-tone-card">
        <strong>{label}</strong>
      </span>
    </label>
  );
}

/**
 * Campo de senha com "Mostrar senha", dica e erro no próprio campo, como nas
 * telas de acesso (revisão de 2026-12-25: o erro saía só embaixo do botão).
 */
export function Password({
  autoComplete,
  error,
  hint,
  label,
  name,
}: {
  autoComplete: "current-password" | "new-password";
  error?: string;
  hint?: string;
  label: string;
  name: string;
}) {
  const [visible, setVisible] = useState(false);
  const id = useId();
  const helpId = `${id}-help`;
  return (
    <div className={`field${error ? " field-error" : ""}`}>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <span className="input-wrap">
        <input
          aria-describedby={error || hint ? helpId : undefined}
          aria-invalid={error ? true : undefined}
          autoComplete={autoComplete}
          className="input input-with-action"
          id={id}
          name={name}
          required
          type={visible ? "text" : "password"}
        />
        <button
          aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
          className="field-action"
          onClick={() => setVisible((current) => !current)}
          type="button"
        >
          <Icon name="eye" />
        </button>
      </span>
      {(error || hint) && (
        <span
          className="field-help"
          id={helpId}
          role={error ? "alert" : undefined}
        >
          {error ?? hint}
        </span>
      )}
    </div>
  );
}

export function SaveActions({
  busy,
  disabled = false,
  failed = false,
  label = "Salvar alterações",
  message,
  onClick,
}: {
  busy: boolean;
  disabled?: boolean;
  /** A mensagem é de falha: anunciada como alerta e na cor de erro. */
  failed?: boolean;
  label?: string;
  message: string | null;
  onClick?: () => void;
}) {
  return (
    <div className="settings-form-actions">
      <span
        className={`settings-save-note${failed ? " is-error" : ""}`}
        role={failed ? "alert" : "status"}
      >
        {message}
      </span>
      <button
        className="btn btn-primary"
        disabled={busy || disabled}
        type={onClick ? "button" : "submit"}
        onClick={onClick}
      >
        {busy ? "Salvando..." : label}
      </button>
    </div>
  );
}

export function formString(data: FormData, name: string): string {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
}
