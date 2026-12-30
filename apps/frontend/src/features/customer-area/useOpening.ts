import { useEffect, useRef, useState } from "react";

import { prefersReducedMotion } from "@/shared/motion/reducedMotion";

/**
 * A abertura das páginas públicas (D-264): `loading` enquanto os dados vêm,
 * `opening` na entrada e `done` depois. A espera mínima existe para o loading
 * não piscar em internet rápida. Com menos movimento pedido, não há espera nem
 * entrada.
 */
export const MIN_LOADING_MS = 900;
export const ENTRANCE_MS = 2_400;

export type OpeningPhase = "done" | "loading" | "opening";

export function useOpening(ready: boolean): OpeningPhase {
  const [phase, setPhase] = useState<OpeningPhase>("loading");
  const since = useRef(0);
  useEffect(() => {
    since.current ||= Date.now();
    if (!ready) return;
    const calm = prefersReducedMotion();
    const wait = calm
      ? 0
      : Math.max(0, MIN_LOADING_MS - (Date.now() - since.current));
    const start = setTimeout(
      () => setPhase((now) => (now === "loading" ? (calm ? "done" : "opening") : now)),
      wait,
    );
    const end = setTimeout(() => setPhase("done"), wait + (calm ? 0 : ENTRANCE_MS));
    return () => {
      clearTimeout(start);
      clearTimeout(end);
    };
  }, [ready]);
  return ready ? phase : "loading";
}
