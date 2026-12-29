"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";

import { ApiError, login, requestAccess } from "@/lib/api";
import { formText } from "@/lib/form";
import { Icon } from "@/ui/Icon";

import { AccessLayout } from "./AccessLayout";

export function LoginScreen() {
  const router = useRouter();
  const ended = useSearchParams().get("sessao") === "terminou";
  const [mode, setMode] = useState<"login" | "access" | "sent">("login");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const email = formText(form, "email");
    setBusy(true);
    setError(null);
    try {
      if (mode === "login") {
        await login(email, formText(form, "password"));
        router.replace("/");
        return;
      }
      await requestAccess(email);
      setMode("sent");
    } catch (caught) {
      setError(
        caught instanceof ApiError && caught.status === 401
          ? "E-mail ou senha não conferem."
          : caught instanceof ApiError && caught.status === 404
            ? "A área administrativa está desligada neste ambiente."
            : caught instanceof Error
              ? caught.message
              : "Não foi possível continuar.",
      );
    }
    setBusy(false);
  }

  if (mode === "sent") {
    return (
      <AccessLayout
        subtitle="Se este e-mail tiver acesso, o link chega em instantes. Ele vale por 30 minutos."
        title="Confira seu e-mail"
      >
        <button
          className="btn btn-secondary"
          onClick={() => setMode("login")}
          type="button"
        >
          Voltar para entrar
        </button>
      </AccessLayout>
    );
  }

  const access = mode === "access";
  return (
    <AccessLayout
      subtitle={
        access
          ? "Enviamos um link para você criar a senha. Serve para o primeiro acesso e para quem esqueceu."
          : ended
            ? "Sua sessão terminou. Entre de novo."
            : "Só para quem administra a Avenly."
      }
      title={access ? "Criar ou trocar a senha" : "Entrar na administração"}
    >
      {error && (
        <div className="auth-inline-alert" role="alert">
          <Icon name="alert" />
          <div>{error}</div>
        </div>
      )}
      <form className="auth-form" onSubmit={(event) => void submit(event)}>
        <label className="field">
          <span className="label">E-mail</span>
          <span className="input-wrap">
            <Icon className="field-icon" name="mail" />
            <input
              autoComplete="username"
              className="input input-with-icon"
              name="email"
              required
              type="email"
            />
          </span>
        </label>
        {!access && (
          <label className="field">
            <span className="label">Senha</span>
            <span className="input-wrap">
              <Icon className="field-icon" name="lock" />
              <input
                autoComplete="current-password"
                className="input input-with-icon"
                name="password"
                required
                type="password"
              />
            </span>
          </label>
        )}
        <button
          aria-busy={busy || undefined}
          className="btn btn-primary auth-cta"
          disabled={busy}
          type="submit"
        >
          {busy && <span aria-hidden="true" className="spinner" />}
          <span>{access ? "Enviar link" : "Entrar"}</span>
        </button>
      </form>
      <button
        className="adm-text-button adm-access-switch"
        onClick={() => {
          setError(null);
          setMode(access ? "login" : "access");
        }}
        type="button"
      >
        {access ? "Já tenho senha" : "Primeiro acesso ou esqueci a senha"}
      </button>
    </AccessLayout>
  );
}
