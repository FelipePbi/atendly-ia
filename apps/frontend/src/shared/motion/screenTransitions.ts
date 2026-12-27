"use client";

import type { useRouter } from "next/navigation";
import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";

import { canAnimate, motionDuration, motionEase } from "./motionTokens";
import {
  anchorOf,
  directionBetween,
  isPlainLeftClick,
  pushWithViewTransition,
  useSettleNavigation,
} from "./PageTransition";
import { prefersReducedMotion } from "./reducedMotion";
import { getSplashSnapshot } from "./splash";
import { supportsViewTransition, VIEW_TRANSITION_CLASS } from "./viewTransition";

/**
 * A troca de tela da área logada, num lugar só (D-235). A casca liga os dois
 * ganchos daqui, e toda tela nova já nasce com eles:
 *
 * - `useScreenTransitions`: o clique num link vira a transição certa —
 *   trocar de seção, ir mais fundo, voltar, ou só trocar o painel ao lado da
 *   lista;
 * - `useScreenArrival`: a primeira leitura que chega entra em cascata, e a
 *   troca sem clique (salvar, voltar do navegador) entra com fade.
 */
const WIDE = "(min-width: 1024px)";
const NAVIGATION = 'nav[aria-label="Navegação principal"], .more-sheet';

export type ScreenMove =
  | "screen-back"
  | "screen-fade"
  | "screen-forward"
  | "screen-panel"
  | "section";

/** A Importação tem endereço próprio, mas abre dentro de Configurações. */
function placeOf(path: string): string {
  return path === "/importacao" ? "/configuracoes/importacao" : path;
}

/** A seção de uma rota: o primeiro trecho (`/clientes/detalhes` → `clientes`). */
export function sectionOf(path: string): string {
  return placeOf(path).split("/").filter(Boolean)[0] ?? "";
}

/** Rotas da área logada: só entre elas a casca continua na tela. */
const SECTIONS = new Set([
  "agenda",
  "clientes",
  "configuracoes",
  "conversas",
  "faturamento",
  "inicio",
  "notificacoes",
  "retorno",
  "servicos",
]);

/**
 * O movimento de uma troca, ou `null` quando a própria seção cuida dela: a
 * Agenda (`template.tsx`) e, com a lista ao lado, Conversas e Configurações.
 */
export function screenMove({
  from,
  hint,
  hasList,
  to,
  wide,
}: {
  from: string;
  /** `data-motion` do link: o voltar da barra manda `back`. */
  hint?: string;
  /** A tela de agora tem a lista ao lado do detalhe. */
  hasList: boolean;
  to: string;
  wide: boolean;
}): ScreenMove | null {
  if (hint === "none" || from === to) return null;
  const section = sectionOf(from);
  const next = sectionOf(to);
  if (!SECTIONS.has(section) || !SECTIONS.has(next)) return null;
  if (section !== next) {
    if (hint === "back") return "screen-back";
    const isRoot = placeOf(to).split("/").filter(Boolean).length === 1;
    return isRoot ? "section" : "screen-forward";
  }
  if (section === "agenda") return null;
  if (wide && hasList) {
    return section === "conversas" || section === "configuracoes"
      ? null
      : "screen-panel";
  }
  if (hint === "back" || hint === "forward" || hint === "fade")
    return `screen-${hint}`;
  return `screen-${directionBetween(placeOf(from), placeOf(to))}`;
}

function isWide(): boolean {
  return typeof window.matchMedia === "function"
    ? window.matchMedia(WIDE).matches
    : false;
}

export function useScreenTransitions(
  pathname: string,
  router: ReturnType<typeof useRouter>,
): void {
  useSettleNavigation(pathname);
  useEffect(() => {
    function handleClick(event: MouseEvent) {
      if (!isPlainLeftClick(event)) return;
      const anchor = anchorOf(event.target);
      if (!anchor || (anchor.target && anchor.target !== "_self")) return;
      if (anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      const from = window.location.pathname;
      const inMenu = anchor.closest(NAVIGATION) !== null;
      // Dentro da mesma seção o menu só leva à raiz: segue o caminho de sempre.
      if (inMenu && sectionOf(url.pathname) === sectionOf(from)) return;
      const move = screenMove({
        from,
        hasList: document.querySelector("#main-content .list-detail") !== null,
        hint: anchor.dataset.motion,
        to: url.pathname,
        wide: isWide(),
      });
      if (!move || !supportsViewTransition()) return;
      event.preventDefault();
      void pushWithViewTransition(
        router,
        `${url.pathname}${url.search}${url.hash}`,
        {
          fadeOnReducedMotion: true,
          types: move === "section" ? ["section"] : ["screen", move],
        },
      );
    }
    // Na captura, antes do `onClick` do `<Link>`: ele respeita `defaultPrevented`.
    document.addEventListener("click", handleClick, true);
    return () => document.removeEventListener("click", handleClick, true);
  }, [router]);
}

/** Quem já traz a própria entrada: não entra duas vezes. */
const OWN_ENTRANCE =
  ".dashboard-page, .is-presenting, .motion-page, .conversation-list-page.is-arriving, .customer-profile.is-entering, .service-list-arrive, .service-form-screen.is-entering";
const MAX_BLOCKS = 8;
const STEP_MS = 40;

function hasFixedInside(block: Element): boolean {
  const inside = block.querySelectorAll("*");
  if (inside.length > 400) return true;
  if (getComputedStyle(block).position === "fixed") return true;
  return Array.from(inside).some(
    (node) => getComputedStyle(node).position === "fixed",
  );
}

/** Os blocos da tela, na ordem: desce pelos invólucros de um filho só. */
function blocksOf(main: HTMLElement): HTMLElement[] {
  let root: Element = main.querySelector(".list-detail-panel") ?? main;
  for (let depth = 0; depth < 5; depth += 1) {
    const children = Array.from(root.children).filter(
      (child) =>
        !child.matches(".shell-status-layer, .sr-only") &&
        child.getClientRects().length > 0,
    );
    if (children.length !== 1) {
      return children.filter(
        (child): child is HTMLElement => child instanceof HTMLElement,
      );
    }
    root = children[0];
  }
  return root instanceof HTMLElement ? [root] : [];
}

/** O conteúdo que substitui o carregamento entra bloco a bloco, de cima para baixo. */
function arrive(main: HTMLElement): void {
  if (main.querySelector(OWN_ENTRANCE)) return;
  const still = prefersReducedMotion();
  const duration = motionDuration("moderate");
  const easing = motionEase("standard");
  blocksOf(main)
    .slice(0, MAX_BLOCKS)
    .forEach((block, index) => {
      // Um `transform` tiraria do lugar o rodapé fixo que estivesse dentro.
      const moves = !still && !hasFixedInside(block);
      block.animate(
        [
          { opacity: 0, transform: moves ? "translateY(8px)" : "none" },
          { opacity: 1, transform: "none" },
        ],
        {
          delay: still ? 0 : index * STEP_MS,
          duration,
          easing,
          fill: "backwards",
        },
      );
    });
}

export function useScreenArrival({
  loading,
  mainRef,
  pathname,
}: {
  /** A primeira leitura que a tela declara em `useShellConfig`. */
  loading: boolean;
  mainRef: RefObject<HTMLElement | null>;
  pathname: string;
}): void {
  const last = useRef({ arrived: false, loading, pathname });

  useLayoutEffect(() => {
    const main = mainRef.current;
    const before = last.current;
    const moved = before.pathname !== pathname;
    last.current = {
      // Uma entrada por tela: reler depois não anima de novo.
      arrived: moved ? false : before.arrived,
      loading,
      pathname,
    };
    if (!main || !canAnimate(main)) return;
    const busy =
      document.documentElement.classList.contains(VIEW_TRANSITION_CLASS) ||
      main.classList.contains("is-swipe-back") ||
      getSplashSnapshot().covering ||
      getSplashSnapshot().leaving;

    if (moved) {
      const sameList =
        sectionOf(before.pathname) === sectionOf(pathname) && isWide()
          ? main.querySelector<HTMLElement>(".list-detail-panel")
          : null;
      if (!busy) {
        (sameList ?? main).animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: motionDuration("base"),
          easing: motionEase("standard"),
        });
      }
      return;
    }
    if (!before.loading || loading || before.arrived) return;
    last.current.arrived = true;
    if (!busy) arrive(main);
  }, [loading, mainRef, pathname]);
}
