"use client";

import clsx from "clsx";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";

import {
  runViewTransition,
  supportsViewTransition,
  type ViewTransitionOptions,
} from "./viewTransition";

/**
 * Transição entre as telas de uma seção (pedido do usuário, 2026-10-12).
 *
 * Vai no `template.tsx` da seção: o Next remonta o template a cada troca de
 * segmento filho, então cada tela nasce dentro de um `.motion-page` novo. A
 * animação é uma View Transition nativa: o clique num link da própria seção
 * é interceptado, a tela atual é fotografada, `router.push` faz a navegação
 * de sempre e, quando a tela nova está no DOM (`useLayoutEffect` da nova
 * instância), o navegador anima só o grupo `page-content` — no celular a
 * tela nova empurra a antiga, no desktop troca com fade e 8 px de subida
 * (`avenly-motion.css`). A casca (sidebar, barras) fica parada.
 *
 * A direção é a profundidade da rota: descer um nível é `nav-forward`
 * (`/agenda` → `/agenda/agendamento`), subir é `nav-back`, mesmo nível é
 * `nav-fade`. Um link pode mandar com `data-motion="forward" | "back" |
 * "fade"`, e `data-motion="none"` deixa o link em paz.
 *
 * Não intercepta: clique com modificador ou botão secundário, `target`,
 * `download`, outra origem, link fora da seção (`scope`), link que só muda
 * a query (o template não remonta e a tela não "troca"), e nada quando a
 * API não existe — nesse caso a navegação é a de sempre, sem animação. Com
 * movimento reduzido, a troca é só um fade (D-173, D-235).
 */
type Direction = "back" | "fade" | "forward";

/** A tela nova avisa que montou; a transição em voo espera por isso. */
let settleCommit: (() => void) | null = null;

/**
 * Quanto a foto antiga pode segurar a tela. Enquanto a transição espera a tela
 * nova, o navegador não pinta nada: numa rede lenta o app parecia travado por
 * mais de um segundo (2026-12-27). Passou disso, a transição desiste, a tela
 * antiga volta a responder com a linha de espera no topo, e a nova entra com
 * fade quando chegar (`useScreenArrival`).
 */
export const COMMIT_TIMEOUT_MS = 350;
/** A linha de espera não fica para sempre se a navegação falhar. */
const WAITING_LIMIT_MS = 10_000;
export const ROUTE_WAITING_CLASS = "is-route-waiting";
let waitingTimer: number | undefined;

function setRouteWaiting(waiting: boolean): void {
  window.clearTimeout(waitingTimer);
  document.documentElement.classList.toggle(ROUTE_WAITING_CLASS, waiting);
  if (waiting) {
    waitingTimer = window.setTimeout(
      () => setRouteWaiting(false),
      WAITING_LIMIT_MS,
    );
  }
}

function waitForCommit(onLate: () => void): Promise<void> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      onLate();
      setRouteWaiting(true);
      done();
    }, COMMIT_TIMEOUT_MS);
    function done() {
      window.clearTimeout(timer);
      if (settleCommit === done) settleCommit = null;
      resolve();
    }
    settleCommit = done;
  });
}

/**
 * Navega com `router.push` dentro de uma View Transition: a foto antiga é a
 * tela de agora e a nova só é tirada quando a rota nova monta (quem chama
 * precisa de `useSettleNavigation` numa árvore que persiste na troca).
 */
export function pushWithViewTransition(
  router: ReturnType<typeof useRouter>,
  href: string,
  options: Omit<ViewTransitionOptions, "flush"> = {},
): Promise<void> {
  // A tela antiga pode estar rolada, e a nova abre no topo: a foto antiga sobe
  // essa diferença (`avenly-motion.css`) para sair de onde a pessoa a via.
  const root = document.documentElement;
  root.style.setProperty("--vt-scroll", `${window.scrollY}px`);
  const late = new AbortController();
  return runViewTransition(
    () => {
      const commit = waitForCommit(() => late.abort());
      router.push(href);
      return commit;
    },
    { ...options, flush: false, signal: late.signal },
  ).finally(() => root.style.removeProperty("--vt-scroll"));
}

/** A tela nova está no DOM: a transição que a esperava pode fotografá-la. */
export function useSettleNavigation(pathname: string): void {
  useLayoutEffect(() => {
    setRouteWaiting(false);
    settleCommit?.();
  }, [pathname]);
}

export function isPlainLeftClick(event: MouseEvent): boolean {
  return (
    event.button === 0 &&
    !event.defaultPrevented &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

export function anchorOf(target: EventTarget | null): HTMLAnchorElement | null {
  if (!(target instanceof Element)) return null;
  const anchor = target.closest("a[href]");
  return anchor instanceof HTMLAnchorElement ? anchor : null;
}

function depthOf(pathname: string): number {
  return pathname.split("/").filter(Boolean).length;
}

export function directionBetween(from: string, to: string): Direction {
  const delta = depthOf(to) - depthOf(from);
  if (delta > 0) return "forward";
  if (delta < 0) return "back";
  return "fade";
}

export function PageTransition({
  children,
  className,
  scope,
}: {
  children: ReactNode;
  className?: string;
  /** Prefixo das rotas da seção: só links de uma para outra animam. */
  scope: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);

  useSettleNavigation(pathname);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    function handleClick(event: MouseEvent) {
      if (!isPlainLeftClick(event)) return;
      const anchor = anchorOf(event.target);
      if (!anchor || !root?.contains(anchor)) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;
      const hint = anchor.dataset.motion;
      if (hint === "none") return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      const current = window.location.pathname;
      if (url.pathname === current) return;
      if (!current.startsWith(scope) || !url.pathname.startsWith(scope)) return;
      if (!supportsViewTransition()) return;

      const direction: Direction =
        hint === "forward" || hint === "back" || hint === "fade"
          ? hint
          : directionBetween(current, url.pathname);
      // A navegação continua sendo a do Next: só a foto é tirada antes dela.
      event.preventDefault();
      void pushWithViewTransition(
        router,
        `${url.pathname}${url.search}${url.hash}`,
        // Com movimento reduzido, só o fade, como nas outras seções (D-235).
        { fadeOnReducedMotion: true, types: [`nav-${direction}`] },
      );
    }
    // Na captura, antes do `onClick` do `<Link>`: ele respeita `defaultPrevented`.
    document.addEventListener("click", handleClick, true);
    return () => document.removeEventListener("click", handleClick, true);
  }, [router, scope]);

  return (
    <div className={clsx("motion-page", className)} ref={rootRef}>
      {children}
    </div>
  );
}
