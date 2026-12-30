import { type RefObject, useEffect, useRef } from "react";

import { prefersReducedMotion } from "@/shared/motion/reducedMotion";

/**
 * Cada parte entra quando chega à tela (D-254). Só esconde o que ainda vai
 * aparecer depois de ter certeza de que consegue mostrar: sem
 * `IntersectionObserver`, ou com menos movimento pedido, tudo já nasce visível.
 */
export function useAreaMotion(): RefObject<HTMLElement | null> {
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    const area = root.current;
    if (
      !area ||
      typeof IntersectionObserver === "undefined" ||
      prefersReducedMotion()
    )
      return;
    const parts = [...area.querySelectorAll<HTMLElement>("[data-reveal]")];
    area.dataset.motion = "on";
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLElement).dataset.reveal = "in";
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );
    for (const part of parts) observer.observe(part);
    return () => {
      observer.disconnect();
      delete area.dataset.motion;
    };
  }, []);
  return root;
}
