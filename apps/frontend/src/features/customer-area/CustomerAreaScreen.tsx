"use client";

import { useEffect, useState } from "react";

import { BffHttpError, type CustomerArea } from "@/data";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { useHashCode } from "@/shared/runtime/useHashCode";

import { CustomerAreaView } from "./CustomerAreaView";
import { useCustomerPhoto } from "./CustomerPhoto";
import { useAreaVisits } from "./useAreaVisits";

type State =
  | { status: "error" }
  | { status: "invalid" }
  | { status: "loading" }
  | { area: CustomerArea; status: "ready" };

/**
 * Página da cliente (D-247), só de consulta. Tudo que mexe na agenda abre o
 * WhatsApp do negócio com a mensagem pronta: quem tiver o link não muda nada
 * por aqui.
 */
export function CustomerAreaScreen() {
  const code = useHashCode();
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
      .loyalty.customerArea(code, controller.signal)
      .then((area) => show({ area, status: "ready" }))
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

  useAreaVisits(state.status === "ready" ? (code ?? null) : null);

  const photo = useCustomerPhoto(
    state.status === "ready" &&
      state.area.appearance.heroPhoto === "customer"
      ? (code ?? null)
      : null,
  );

  if (state.status === "ready")
    return <CustomerAreaView area={state.area} photo={photo} />;
  return (
    <main className="customer-area is-message">
      {state.status === "loading" && (
        <div className="area-opening" role="status">
          <span aria-hidden="true" />
          <p>Abrindo sua área...</p>
        </div>
      )}
      {state.status === "invalid" && (
        <>
          <h1>Este link não abre mais</h1>
          <p>Peça o link novo pelo WhatsApp de quem atende você.</p>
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
