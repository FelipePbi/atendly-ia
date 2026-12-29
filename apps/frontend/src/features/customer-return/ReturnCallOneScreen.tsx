"use client";

import { useEffect, useState } from "react";

import type { ReturnCandidateList } from "@/data";
import { useShellConfig } from "@/shared/layout/ShellConfig";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { BrandLoader } from "@/shared/ui/Brand";
import { Button } from "@/shared/ui/Button";

import { type CallDraft, saveCallDraft } from "./callDraft";
import { ReturnCallScreen } from "./ReturnCallScreen";

/** Onde procurar a cliente: a rotina mais próxima do prazo dela primeiro. */
const SEARCHES = [
  { kind: "RENEWAL", week: "this" },
  { kind: "RENEWAL", week: "next" },
  { kind: "WINBACK", days: 30 },
] as const;

function draftFor(
  search: (typeof SEARCHES)[number],
  list: ReturnCandidateList,
  customerId: string,
): CallDraft {
  return {
    days: search.kind === "WINBACK" ? search.days : null,
    kind: search.kind,
    step: 3,
    unchecked: list.candidates
      .map((candidate) => candidate.customerId)
      .filter((id) => id !== customerId),
    week: search.kind === "RENEWAL" ? search.week : "this",
  };
}

/**
 * "Chamar" uma cliente só, vinda da Fidelidade (D-247): abre o Retorno com ela
 * marcada, já na mensagem. As regras são as do Retorno: quem não entra em
 * nenhuma lista não pode ser chamada agora, e a tela diz isso.
 */
export function ReturnCallOneScreen({ customerId }: { customerId: string }) {
  const [state, setState] = useState<"absent" | "error" | "loading" | "ready">(
    "loading",
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function find() {
      for (const search of SEARCHES) {
        const list = await getProductServices().customerReturn.candidates(
          search,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        if (list.candidates.some((item) => item.customerId === customerId)) {
          saveCallDraft(draftFor(search, list, customerId));
          setState("ready");
          return;
        }
      }
      setState("absent");
    }
    find().catch(() => {
      if (!controller.signal.aborted) setState("error");
    });
    return () => controller.abort();
  }, [attempt, customerId]);

  if (state === "ready") return <ReturnCallScreen />;
  return (
    <CallOneNotice
      customerId={customerId}
      onRetry={() => {
        setState("loading");
        setAttempt((value) => value + 1);
      }}
      state={state}
    />
  );
}

function CallOneNotice({
  customerId,
  onRetry,
  state,
}: {
  customerId: string;
  onRetry: () => void;
  state: "absent" | "error" | "loading";
}) {
  useShellConfig({
    active: "retorno",
    loading: state === "loading",
    module: "directory",
    pushed: true,
    title: "Chamar clientes",
  });
  if (state === "loading") return <BrandLoader label="Procurando a cliente" />;
  return (
    <section className="return-hub">
      <div className="return-card" role={state === "error" ? "alert" : undefined}>
        <h1 className="return-card-title">
          {state === "error"
            ? "Não foi possível abrir"
            : "Ela não pode ser chamada agora"}
        </h1>
        <p className="return-card-note">
          {state === "error"
            ? "Confira sua internet e tente de novo."
            : "Ou ainda está longe do prazo de voltar, ou já tem horário, ou recebeu uma mensagem há pouco, ou pediu para não receber."}
        </p>
        {state === "error" ? (
          <Button onClick={onRetry} type="button">
            Tentar de novo
          </Button>
        ) : (
          <Button
            href={`/clientes/detalhes?id=${encodeURIComponent(customerId)}&voltar=${encodeURIComponent("/fidelidade")}`}
          >
            Abrir o perfil dela
          </Button>
        )}
      </div>
    </section>
  );
}
