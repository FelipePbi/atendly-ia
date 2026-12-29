"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { setPassword } from "@/lib/api";
import { formText } from "@/lib/form";
import { Icon } from "@/ui/Icon";

import { AccessLayout } from "./AccessLayout";

export function SetPasswordScreen() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = formText(event.currentTarget, "password");
    if (
      password.length < 12 ||
      !/[A-Za-z]/u.test(password) ||
      !/[0-9]/u.test(password)
    ) {
      setError(
        "A senha precisa de pelo menos 12 caracteres, com letras e números.",
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // O token vem depois do "#" e só sai daqui, no corpo deste pedido.
      await setPassword(window.location.hash.slice(1), password);
      router.replace("/");
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Não foi possível salvar.",
      );
      setBusy(false);
    }
  }

  return (
    <AccessLayout
      subtitle="Ela abre todas as contas da Avenly: use uma que você não usa em outro lugar."
      title="Crie sua senha"
    >
      {error && (
        <div className="auth-inline-alert" role="alert">
          <Icon name="alert" />
          <div>{error}</div>
        </div>
      )}
      <form
        className="auth-form"
        noValidate
        onSubmit={(event) => void submit(event)}
      >
        <label className="field">
          <span className="label">Senha</span>
          <span className="input-wrap">
            <Icon className="field-icon" name="lock" />
            <input
              autoComplete="new-password"
              className="input input-with-icon"
              name="password"
              type="password"
            />
          </span>
          <span className="field-help">
            Pelo menos 12 caracteres, com letras e números.
          </span>
        </label>
        <button
          aria-busy={busy || undefined}
          className="btn btn-primary auth-cta"
          disabled={busy}
          type="submit"
        >
          {busy && <span aria-hidden="true" className="spinner" />}
          <span>Salvar e entrar</span>
        </button>
      </form>
      <Link className="adm-text-button adm-access-switch" href="/login">
        Voltar para entrar
      </Link>
    </AccessLayout>
  );
}
