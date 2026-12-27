"use client";

import { type RefObject, useLayoutEffect } from "react";

import { canAnimate, motionDuration, motionEase } from "./motionTokens";
import { prefersReducedMotion } from "./reducedMotion";

/**
 * Saída animada de uma camada que o React já tirou da tela (D-235): diálogo e
 * menu. Quem fecha continua só fechando — `open` vira falso, ou o componente
 * some — e o estado do app muda na hora. O nó que saiu volta por 160 ms, morto
 * (`inert`, fora da leitura de tela, sem clique), só para esmaecer.
 *
 * É o próprio nó, e não uma cópia: o que estava escrito nos campos continua
 * lá enquanto ele some.
 */
export function useLeaveGhost(
  ref: RefObject<HTMLElement | null>,
  open: boolean,
  panelSelector?: string,
): void {
  useLayoutEffect(() => {
    const node = ref.current;
    const parent = node?.parentElement;
    if (!open || !node || !parent) return;
    // A rolagem se perde quando o nó sai do documento.
    const panel = panelSelector
      ? node.querySelector<HTMLElement>(panelSelector)
      : node;
    let scrolled = 0;
    const onScroll = () => {
      scrolled = panel?.scrollTop ?? 0;
    };
    panel?.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      panel?.removeEventListener("scroll", onScroll);
      // Depois do commit: aí se sabe se o nó saiu mesmo.
      queueMicrotask(() => {
        if (node.isConnected || !parent.isConnected || !canAnimate(node))
          return;
        node.inert = true;
        node.ariaHidden = "true";
        node.style.animation = "none";
        node.style.pointerEvents = "none";
        if (panel) panel.style.animation = "none";
        parent.append(node);
        if (panel && scrolled) panel.scrollTop = scrolled;
        const timing = {
          duration: motionDuration("fast"),
          easing: motionEase("exit"),
          fill: "forwards",
        } as const;
        if (panel && !prefersReducedMotion()) {
          panel.animate(
            [{ transform: "none" }, { transform: "scale(0.96)" }],
            timing,
          );
        }
        void node
          .animate([{ opacity: 1 }, { opacity: 0 }], timing)
          .finished.catch(() => undefined)
          .then(() => node.remove());
      });
    };
  }, [open, panelSelector, ref]);
}
