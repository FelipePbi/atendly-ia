"use client";

import { useEffect, useState } from "react";

import {
  type AreaDesign,
  BffHttpError,
  type ReferralInvitePage,
} from "@/data";
import {
  rememberedLook,
  rememberLook,
  useBrowserColor,
} from "@/features/customer-area/areaLook";
import { AreaOpening } from "@/features/customer-area/AreaOpening";
import { useOpening } from "@/features/customer-area/useOpening";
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
export function ReferralInviteScreen({
  code: given,
  look: known = null,
}: {
  code?: string;
  /** Modelo e cor que o servidor já leu para a prévia. */
  look?: AreaDesign | null;
}) {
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

  const ready = state.status === "ready";
  const phase = useOpening(ready);
  const design = state.status === "ready" ? state.invite.page : null;
  // Lida depois de montar: o servidor não sabe qual foi a última cor.
  const [last, setLast] = useState<AreaDesign | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- só existe no navegador.
    setLast(rememberedLook());
  }, []);
  useEffect(() => {
    if (design) rememberLook(design);
  }, [design]);
  const look = design ?? known ?? last;
  const waiting = state.status === "loading" || ready;
  useBrowserColor(waiting ? look : null, false);

  if (waiting) {
    return (
      <>
        <AreaOpening
          kind="gift"
          label="Abrindo seu presente..."
          look={look}
          phase={phase}
        />
        {state.status === "ready" && phase !== "loading" && (
          <div className="area-enter" data-phase={phase}>
            <ReferralInviteView code={code ?? ""} invite={state.invite} />
          </div>
        )}
      </>
    );
  }
  return (
    <main className="customer-area is-message">
      {state.status === "invalid" && (
        <>
          <h1>Este presente não vale mais</h1>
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
