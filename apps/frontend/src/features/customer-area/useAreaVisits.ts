import { useEffect } from "react";

import type { AreaAction, AreaPart } from "@/data";
import { getProductServices } from "@/shared/runtime/ProductRuntime";

/**
 * Conta à profissional que a página foi aberta, até onde ela rolou e o que
 * tocou (D-260). Cada aviso leva tudo desde a abertura, então perder um não
 * perde nada, e repetir não conta duas vezes. Falha nunca chega à tela: a
 * página é da cliente, e isto é um extra.
 */

/** O bastante para juntar as partes que passam numa rolagem só. */
const GATHER_MS = 1_500;
/** O mesmo intervalo do servidor: depois dele, voltar é outro acesso. */
const NEW_VISIT_MS = 30 * 60_000;

const TOUCH = "avenly:area-act";

/** Conta o que abriu sem toque, como a retrospectiva na primeira vez. */
export function noteAreaAction(action: AreaAction): void {
  document.dispatchEvent(new CustomEvent(TOUCH, { detail: action }));
}

export function useAreaVisits(token: string | null): void {
  useEffect(() => {
    if (!token) return;
    const parts = new Set<AreaPart>();
    const actions = new Set<AreaAction>();
    let pending = true;
    let leftAt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const send = () => {
      clearTimeout(timer);
      timer = undefined;
      if (!pending) return;
      pending = false;
      Promise.resolve()
        .then(() =>
          getProductServices().loyalty.areaVisit({
            actions: [...actions],
            parts: [...parts],
            token,
          }),
        )
        .catch(() => {
          // Vai junto no próximo aviso.
          pending = true;
        });
    };
    const note = () => {
      pending = true;
      timer ??= setTimeout(send, GATHER_MS);
    };

    const observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                if (!entry.isIntersecting) continue;
                const part = (entry.target as HTMLElement).dataset
                  .part as AreaPart;
                observer?.unobserve(entry.target);
                parts.add(part);
                note();
              }
            },
            { threshold: 0.5 },
          );
    const watch = () => {
      for (const node of document.querySelectorAll("[data-part]")) {
        observer?.observe(node);
      }
    };

    const onClick = (event: Event) => {
      const touched = (event.target as Element | null)?.closest<HTMLElement>(
        "[data-act]",
      );
      if (!touched) return;
      actions.add(touched.dataset.act as AreaAction);
      pending = true;
      // Já: o toque costuma levar embora para o WhatsApp.
      send();
    };
    const onTouch = (event: Event) => {
      actions.add((event as CustomEvent<AreaAction>).detail);
      note();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        leftAt = Date.now();
        // Aba aberta em segundo plano, que ela nem viu, não é acesso.
        if (seen) send();
        return;
      }
      if (seen && Date.now() - leftAt < NEW_VISIT_MS) return;
      if (seen) {
        parts.clear();
        actions.clear();
        observer?.disconnect();
      }
      start();
    };
    let seen = false;
    const start = () => {
      seen = true;
      pending = true;
      watch();
      send();
    };

    document.addEventListener("click", onClick);
    document.addEventListener(TOUCH, onTouch);
    document.addEventListener("visibilitychange", onVisibility);
    if (document.visibilityState !== "hidden") start();
    return () => {
      clearTimeout(timer);
      observer?.disconnect();
      document.removeEventListener("click", onClick);
      document.removeEventListener(TOUCH, onTouch);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [token]);
}
