"use client";

import { useEffect, useState } from "react";

import { BffHttpError, type ReferralInvitePage } from "@/data";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { useHashCode } from "@/shared/runtime/useHashCode";

import { ReferralInviteView } from "./ReferralInviteView";

type State =
  | { status: "error" }
  | { status: "invalid" }
  | { status: "loading" }
  | { invite: ReferralInvitePage; status: "ready" };

/**
 * O convite aberto pela amiga (D-249): a oferta e o botão do WhatsApp. O código
 * vem no caminho; os convites já enviados o trazem depois do `#`.
 */
export function ReferralInviteScreen({ code: given }: { code?: string }) {
  const hash = useHashCode();
  const code = given ?? hash;
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; state: State } | null>(
    null,
  );
  const key = `${attempt}:${code ?? ""}`;

  useEffect(() => {
    if (!code) return;
    const controller = new AbortController();
    const show = (state: State) => {
      if (!controller.signal.aborted) setLoaded({ key, state });
    };
    getProductServices()
      .loyalty.referralInvitePage(code, controller.signal)
      .then((invite) => show({ invite, status: "ready" }))
      .catch((caught: unknown) =>
        show({
          status:
            caught instanceof BffHttpError && caught.status === 404
              ? "invalid"
              : "error",
        }),
      );
    return () => controller.abort();
  }, [code, key]);

  const state: State =
    code === ""
      ? { status: "invalid" }
      : loaded?.key === key
        ? loaded.state
        : { status: "loading" };

  if (state.status === "ready" && code) {
    return <ReferralInviteView code={code} invite={state.invite} />;
  }
  return (
    <main className="customer-area is-message">
      {state.status === "loading" && <p role="status">Abrindo o convite...</p>}
      {state.status === "invalid" && (
        <>
          <h1>Este convite não vale mais</h1>
          <p>Peça outro para quem mandou.</p>
        </>
      )}
      {state.status === "error" && (
        <div role="alert">
          <h1>Não foi possível abrir</h1>
          <p>Confira sua internet e tente de novo.</p>
          <button
            className="area-btn"
            onClick={() => setAttempt((value) => value + 1)}
            type="button"
          >
            Tentar de novo
          </button>
        </div>
      )}
    </main>
  );
}
