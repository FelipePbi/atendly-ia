"use client";

import {
  type ComponentPropsWithoutRef,
  type ElementType,
  useLayoutEffect,
  useRef,
} from "react";

import { canAnimate, motionDuration, motionEase } from "./motionTokens";
import { prefersReducedMotion } from "./reducedMotion";

/**
 * Seletor cujo destaque desliza até a opção escolhida (D-235): abas, seletores
 * segmentados e o menu lateral. É o único lugar que faz isso no app.
 *
 * Em repouso nada muda: o destaque é o da própria opção (`.is-active`,
 * `.is-selected`, `aria-selected`, rádio marcado), desenhado pelo CSS de cada
 * tela. Só durante a troca uma cópia do destaque viaja da opção antiga para a
 * nova, lida do estilo já aplicado, e some no fim. Com movimento reduzido a
 * cópia não viaja: aparece no lugar, só com opacidade (D-173).
 */
const ACTIVE =
  '.is-active, .is-selected, [aria-selected="true"], input:checked + span';
const TRANSPARENT = /^(transparent|rgba\(.*,\s*0\)|.*\/\s*0\))$/u;

type Box = { height: number; left: number; top: number; width: number };
type Highlight = { box: Box; line: boolean; style: Partial<CSSStyleDeclaration> };

function visible(color: string): boolean {
  return color !== "" && !TRANSPARENT.test(color);
}

/** O destaque da opção: a pílula de fundo, ou o traço embaixo da aba. */
function highlightOf(item: Element): Highlight | null {
  const rect = item.getBoundingClientRect();
  if (rect.width === 0) return null;
  const box = {
    height: rect.height,
    left: rect.left,
    top: rect.top,
    width: rect.width,
  };
  const own = getComputedStyle(item);
  if (visible(own.backgroundColor)) {
    return {
      box,
      line: false,
      style: {
        backgroundColor: own.backgroundColor,
        borderRadius: own.borderRadius,
        boxShadow: own.boxShadow,
      },
    };
  }
  const after = getComputedStyle(item, "::after");
  const drawn = after.content !== "none" && after.display !== "none";
  const height = drawn
    ? Number.parseFloat(after.height)
    : Number.parseFloat(own.borderBottomWidth);
  const color = drawn ? after.backgroundColor : own.borderBottomColor;
  if (!(height > 0) || !visible(color)) return null;
  const drop = drawn ? -Number.parseFloat(after.bottom) || 0 : 0;
  return {
    box: { ...box, height, top: rect.bottom - height + drop },
    line: true,
    style: { backgroundColor: color },
  };
}

function glide(group: HTMLElement, from: Element, to: Element): void {
  const running = group.querySelector<HTMLElement>(":scope > .motion-glide");
  // Clicou de novo no meio do caminho: parte de onde o destaque está.
  const interrupted = running?.getBoundingClientRect();
  running?.remove();
  // Sem transição própria enquanto se lê e enquanto a cópia anda: o fundo da
  // opção esmaeceria por baixo dela.
  group.dataset.gliding = "read";
  const target = highlightOf(to);
  const start = interrupted ?? from.getBoundingClientRect();
  if (!target || start.width === 0) {
    delete group.dataset.gliding;
    return;
  }
  group.dataset.gliding = "run";

  const origin = group.getBoundingClientRect();
  const place = (left: number, top: number) =>
    `translate(${left - origin.left - group.clientLeft + group.scrollLeft}px, ${
      top - origin.top - group.clientTop + group.scrollTop
    }px)`;
  const ghost = document.createElement("span");
  ghost.className = "motion-glide";
  ghost.ariaHidden = "true";
  Object.assign(ghost.style, target.style, {
    height: `${target.box.height}px`,
    transform: place(target.box.left, target.box.top),
    width: `${target.box.width}px`,
    zIndex: target.line ? "1" : "-1",
  });
  group.append(ghost);

  const still = prefersReducedMotion();
  const animation = ghost.animate(
    still
      ? [{ opacity: 0 }, { opacity: 1 }]
      : [
          {
            height: `${target.line ? target.box.height : start.height}px`,
            transform: place(
              start.left,
              target.line ? target.box.top : start.top,
            ),
            width: `${start.width}px`,
          },
          {
            height: `${target.box.height}px`,
            transform: place(target.box.left, target.box.top),
            width: `${target.box.width}px`,
          },
        ],
    {
      duration: motionDuration(still ? "fast" : "slow"),
      easing: motionEase(still ? "standard" : "glide"),
    },
  );
  animation.finished
    .then(() => {
      delete group.dataset.gliding;
      // O fundo da opção volta com a transição dela; a cópia segura a cor até lá.
      window.setTimeout(() => ghost.remove(), motionDuration("slow"));
    })
    .catch(() => {
      /* Interrompida por outra escolha: quem veio depois já assumiu. */
    });
}

type GlideGroupProps<T extends ElementType> = {
  as?: T;
} & Omit<ComponentPropsWithoutRef<T>, "as">;

export function GlideGroup<T extends ElementType = "div">({
  as,
  ...props
}: GlideGroupProps<T>) {
  const Tag: ElementType = as ?? "div";
  const groupRef = useRef<HTMLElement>(null);
  const activeRef = useRef<Element | null>(null);

  // A cada renderização, antes da pintura: as opções vêm como filhos, e quem
  // troca a escolhida renderiza este grupo de novo.
  useLayoutEffect(() => {
    const group = groupRef.current;
    if (!group) return;
    const active = group.querySelector(ACTIVE);
    const previous = activeRef.current;
    activeRef.current = active;
    if (!active || !previous || active === previous) return;
    if (!group.contains(previous) || !canAnimate(active)) return;
    glide(group, previous, active);
  });

  return <Tag data-glide="" {...props} ref={groupRef} />;
}
