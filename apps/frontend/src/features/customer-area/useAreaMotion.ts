import { type RefObject, useEffect, useRef } from "react";

import { prefersReducedMotion } from "@/shared/motion/reducedMotion";

/**
 * O movimento da página da cliente (D-254, D-256). Duas coisas:
 *
 * - `data-reveal`: a parte entra uma vez, quando chega à tela;
 * - `data-scroll`: a cena anda com o dedo, para a frente e para trás. Este
 *   gancho só escreve `--p`, `--in` e `--out` (de 0 a 1); o que se mexe está na
 *   folha de estilo. A rolagem animada em CSS puro só existe em celular novo.
 *
 * Só esconde o que ainda vai aparecer depois de ter certeza de que consegue
 * mostrar: sem `IntersectionObserver`, ou com menos movimento pedido, tudo já
 * nasce visível e parado.
 */
const EASE = 0.2;
const SETTLED = 0.0008;

const clamp = (value: number) => Math.min(1, Math.max(0, value));

interface Scene {
  node: HTMLElement;
  /** Fora da tela não se mede nem se escreve nada. */
  near: boolean;
  now: { in: number; out: number; p: number };
}

/** Onde a cena está, na altura da janela que a mostra (o celular ou a prévia). */
export function sceneProgress(
  kind: string | undefined,
  box: { bottom: number; height: number; top: number },
  view: { height: number; top: number },
): { in: number; out: number; p: number } {
  const top = (box.top - view.top) / view.height;
  const height = box.height / view.height;
  const entered = clamp((1 - top) / 0.62);
  const travel = {
    // Presa na tela: conta do momento em que gruda até soltar.
    pin: height > 1 ? -top / (height - 1) : 1 - top,
    // Atravessa a tela inteira.
    pass: (1 - top) / (1 + height),
  };
  return {
    in: entered,
    out: clamp(-top / Math.max(0.2, height)),
    p: clamp(
      kind === "pin" ? travel.pin : kind === "pass" ? travel.pass : entered,
    ),
  };
}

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
    const scenes = new Map<Element, Scene>(
      [...area.querySelectorAll<HTMLElement>("[data-scroll]")].map((node) => [
        node,
        { near: true, node, now: { in: 0, out: 0, p: 0 } },
      ]),
    );
    // A prévia do estúdio rola dentro de um celular desenhado, já reduzido.
    const frame = area.closest<HTMLElement>("[data-area-frame]");
    area.dataset.motion = "on";

    let ticking = 0;
    const draw = (jump: boolean) => {
      const view = frame
        ? frame.getBoundingClientRect()
        : { height: window.innerHeight, top: 0 };
      if (view.height === 0) return false;
      // Mede tudo antes de escrever: alternar os dois trava a rolagem.
      const goals = [...scenes.values()]
        .filter((scene) => scene.near)
        .map((scene) => ({
          goal: sceneProgress(
            scene.node.dataset.scroll,
            scene.node.getBoundingClientRect(),
            view,
          ),
          scene,
        }));
      let moving = false;
      for (const { goal, scene } of goals) {
        for (const key of ["in", "out", "p"] as const) {
          const gap = goal[key] - scene.now[key];
          // Na primeira vez escreve até o zero: sem ele vale o fim da cena.
          if (gap === 0 && !jump) continue;
          const done = jump || Math.abs(gap) < SETTLED;
          scene.now[key] = done ? goal[key] : scene.now[key] + gap * EASE;
          moving ||= !done;
          scene.node.style.setProperty(`--${key}`, scene.now[key].toFixed(4));
        }
      }
      return moving;
    };
    const tick = () => {
      ticking = draw(false) ? requestAnimationFrame(tick) : 0;
    };
    const wake = () => {
      ticking ||= requestAnimationFrame(tick);
    };

    const reveal = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLElement).dataset.reveal = "in";
          reveal.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );
    const nearby = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const scene = scenes.get(entry.target);
          if (!scene) continue;
          scene.near = entry.isIntersecting;
          // Fora da tela nada precisa girar: poupa bateria.
          scene.node.toggleAttribute("data-far", !entry.isIntersecting);
        }
        wake();
      },
      { rootMargin: "25% 0px" },
    );
    for (const part of parts) reveal.observe(part);
    for (const node of scenes.keys()) nearby.observe(node);
    draw(true);
    // `capture`: a rolagem de dentro da prévia não sobe até a janela.
    window.addEventListener("scroll", wake, { capture: true, passive: true });
    window.addEventListener("resize", wake);
    return () => {
      cancelAnimationFrame(ticking);
      window.removeEventListener("scroll", wake, { capture: true });
      window.removeEventListener("resize", wake);
      reveal.disconnect();
      nearby.disconnect();
      delete area.dataset.motion;
    };
  }, []);
  return root;
}
