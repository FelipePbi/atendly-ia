import { useEffect, useState } from "react";
import { flushSync } from "react-dom";

import type { AreaDesign } from "@/data";
import { prefersReducedMotion } from "@/shared/motion/reducedMotion";

/**
 * Dia e noite na página da cliente (D-271): quando a profissional quer o mesmo
 * visual para todas, sobra à cliente escolher entre claro e escuro. Sem escolha,
 * segue o relógio do aparelho. O Noturno já é a versão escura que a profissional
 * escolheu, então nele só a cliente acende o dia.
 *
 * A escolha fica no aparelho: é conforto de leitura, não o visual da página, e
 * o presente que ela manda não muda.
 */
const KEY = "avenly.area-sky";
const DAWN = 6;
const DUSK = 18;

export function nightByClock(
  theme: AreaDesign["theme"],
  now = new Date(),
): boolean {
  const hour = now.getHours();
  return theme === "nocturne" || hour < DAWN || hour >= DUSK;
}

function chosenSky(): boolean | null {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === "night" ? true : saved === "day" ? false : null;
  } catch {
    return null;
  }
}

/** Voltar ao que o relógio diz devolve o automático. */
function chooseSky(night: boolean, theme: AreaDesign["theme"]): void {
  try {
    if (night === nightByClock(theme)) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, night ? "night" : "day");
  } catch {
    // Navegação privada: vale até fechar.
  }
}

export function useSky(theme: AreaDesign["theme"] | null): {
  night: boolean;
  toggle: () => void;
} {
  const [picked, setPicked] = useState<boolean | null>(null);
  // A aba que ficou aberta desde ontem acorda no céu de agora.
  const [, wake] = useState(0);
  useEffect(() => {
    const look = () => {
      if (document.visibilityState === "visible") wake((count) => count + 1);
    };
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, []);
  const night =
    theme !== null && (picked ?? chosenSky() ?? nightByClock(theme));

  function toggle() {
    if (!theme) return;
    const next = !night;
    chooseSky(next, theme);
    if (!("startViewTransition" in document) || prefersReducedMotion()) {
      setPicked(next);
      return;
    }
    // O céu novo se abre a partir do botão.
    const root = document.documentElement;
    root.dataset.skyShift = "";
    void document
      .startViewTransition(() => flushSync(() => setPicked(next)))
      .finished.finally(() => delete root.dataset.skyShift);
  }
  return { night, toggle };
}
