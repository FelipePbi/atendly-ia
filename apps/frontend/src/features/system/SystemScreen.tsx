"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Icon, type IconName } from "@/shared/icons/Icon";
import { useShellConfig } from "@/shared/layout/ShellConfig";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { Brand } from "@/shared/ui/Brand";
import { PageHeader } from "@/shared/ui/PageHeader";

export type SystemScenario = "offline" | "error" | "session-expired";

const COPY = {
  offline: {
    description:
      "Confira sua internet. O que você já salvou continua guardado.",
    details: [
      ["info", "O que está na tela pode estar desatualizado."],
      ["calendar", "Espere a conexão voltar para marcar ou mudar horários."],
    ],
    heading: "Você está sem conexão",
  },
  error: {
    description:
      "Não deu para confirmar se a última ação foi concluída. Confira antes de repetir.",
    details: [["info", "O que você já tinha salvo continua guardado."]],
    heading: "Algo não saiu como esperado",
  },
} as const satisfies Record<
  Exclude<SystemScenario, "session-expired">,
  {
    description: string;
    details: ReadonlyArray<readonly [IconName, string]>;
    heading: string;
  }
>;

export function SystemScreen({ scenario }: { scenario: SystemScenario }) {
  useShellConfig({
    active: "inicio",
    chrome: scenario !== "session-expired",
    module: "system",
    title: scenarioTitle(scenario),
  });

  if (scenario === "session-expired") return <SessionExpired />;

  return (
    <div className="system-page">
      <PageHeader title={scenarioTitle(scenario)} />
      <SystemPanel scenario={scenario} />
    </div>
  );
}

type Retry = "failed" | "idle" | "trying";

const RETRY_STATUS: Record<Retry, string> = {
  failed: "Ainda não foi possível falar com a Avenly. Tente de novo em instantes.",
  idle: "",
  trying: "Tentando…",
};

/**
 * "Tentar novamente" pergunta mesmo ao servidor: respondeu, volta ao Início. O
 * botão só trocava um texto fixo, "Nova tentativa concluída no exemplo"
 * (revisão de 2026-12-25).
 */
function SystemPanel({ scenario }: { scenario: keyof typeof COPY }) {
  const router = useRouter();
  const [retry, setRetry] = useState<Retry>("idle");
  const copy = COPY[scenario];

  async function tryAgain() {
    setRetry("trying");
    try {
      await getProductServices().status.get();
      router.push("/inicio");
    } catch {
      setRetry("failed");
    }
  }

  return (
    <section className="system-state-panel">
      <span
        className={
          scenario === "error"
            ? "system-state-mark is-danger"
            : "system-state-mark"
        }
      >
        <Icon name={scenario === "error" ? "alert" : "x"} />
      </span>
      <h2>{copy.heading}</h2>
      <p>{copy.description}</p>
      <ul className="system-detail-list">
        {copy.details.map(([icon, text]) => (
          <li key={text}>
            <Icon name={icon} />
            <span>{text}</span>
          </li>
        ))}
      </ul>
      <div className="system-actions">
        <button
          aria-busy={retry === "trying" || undefined}
          className="btn btn-primary"
          disabled={retry === "trying"}
          onClick={() => void tryAgain()}
          type="button"
        >
          Tentar novamente
        </button>
        <Link className="btn btn-secondary" href="/inicio">
          Voltar para Início
        </Link>
      </div>
      <p className="system-retry-status" role="status">
        {RETRY_STATUS[retry]}
      </p>
    </section>
  );
}

function SessionExpired() {
  return (
    <main className="system-auth">
      <section className="system-auth-card" aria-labelledby="session-title">
        <Brand href="/login" />
        <span className="system-state-mark is-info">
          <Icon name="lock" />
        </span>
        <p className="eyebrow">Acesso protegido</p>
        <h1 id="session-title">Sua sessão expirou</h1>
        <p>Entre de novo para continuar de onde parou.</p>
        <div className="system-actions">
          <Link className="btn btn-primary" href="/login">
            Entrar novamente
          </Link>
          <Link className="btn btn-secondary" href="/inicio">
            Voltar ao início
          </Link>
        </div>
      </section>
    </main>
  );
}

function scenarioTitle(scenario: SystemScenario): string {
  if (scenario === "session-expired") return "Sessão expirada";
  if (scenario === "offline") return "Conexão interrompida";
  return "Erro inesperado";
}
