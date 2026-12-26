"use client";

import { useRouter } from "next/navigation";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { Dialog } from "@/shared/ui/Dialog";

/**
 * "Sair com alterações não salvas? Avisar" (vault, pergunta 838). O formulário
 * de serviço perdia tudo em silêncio no X, no voltar, na troca de serviço, no
 * menu e ao recarregar (revisão de 2026-12-25).
 *
 * Enquanto `active`: um link do app abre a confirmação em vez de navegar;
 * recarregar ou fechar usa o aviso do navegador; e o voltar gasta uma entrada
 * repetida do histórico, posta aqui de propósito, em vez de sair da tela.
 *
 * `leave` sai sem perguntar (depois de salvar), tirando essa entrada antes. Se
 * a tela salva e continua aberta, basta `active` virar falso: a entrada
 * repetida sai junto, e o próximo voltar já volta de verdade.
 */
const HELD = "avenlyLeaveGuard";

/** A entrada atual do histórico é a repetida, posta por este gancho? */
function isHeldEntry(): boolean {
  const state = window.history.state as Record<string, unknown> | null;
  return state?.[HELD] === true;
}

export function useLeaveGuard(
  active: boolean,
  fallbackHref: string,
  lost = "O que você mudou aqui vai ser perdido.",
): { dialog: ReactNode; leave: (go: () => void) => void } {
  const router = useRouter();
  const [pending, setPending] = useState<{ go: () => void } | null>(null);
  const holding = useRef(false);
  const leaving = useRef(false);

  const leave = useCallback((go: () => void) => {
    leaving.current = true;
    if (!holding.current) {
      go();
      return;
    }
    holding.current = false;
    window.addEventListener(
      "popstate",
      (event) => {
        event.stopImmediatePropagation();
        go();
      },
      { capture: true, once: true },
    );
    window.history.back();
  }, []);

  useEffect(() => {
    if (!active) {
      leaving.current = false;
      if (holding.current) {
        holding.current = false;
        window.addEventListener(
          "popstate",
          (event) => event.stopImmediatePropagation(),
          { capture: true, once: true },
        );
        window.history.back();
      }
      return;
    }
    function hold() {
      // O mesmo estado e o mesmo endereço: para o Next, nada mudou. A marca
      // sobrevive a recarregar a página: sem ela, uma segunda entrada repetida
      // entrava e "Sair sem salvar" parava no próprio formulário (reteste de
      // 2026-12-26).
      if (!isHeldEntry()) {
        window.history.pushState(
          { ...(window.history.state as object | null), [HELD]: true },
          "",
          window.location.href,
        );
      }
      holding.current = true;
    }
    if (!holding.current && !leaving.current) hold();

    function onPopState(event: PopStateEvent) {
      if (leaving.current || !holding.current) return;
      event.stopImmediatePropagation();
      hold();
      setPending({
        go: () => {
          leaving.current = true;
          holding.current = false;
          // Aberto direto pelo endereço, não há tela anterior para voltar.
          if (window.history.length > 2) window.history.go(-2);
          else router.replace(fallbackHref);
        },
      });
    }

    function onClick(event: MouseEvent) {
      if (leaving.current || event.defaultPrevented || event.button !== 0)
        return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return;
      const link =
        event.target instanceof Element
          ? event.target.closest<HTMLAnchorElement>("a[href]")
          : null;
      if (!link || link.target === "_blank" || link.hasAttribute("download"))
        return;
      const url = new URL(link.href, window.location.href);
      const { origin, pathname, search } = window.location;
      if (url.origin !== origin) return;
      if (url.pathname + url.search === pathname + search) return;
      event.preventDefault();
      event.stopPropagation();
      setPending({
        go: () =>
          leave(() => router.push(url.pathname + url.search + url.hash)),
      });
    }

    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (!leaving.current) event.preventDefault();
    }

    window.addEventListener("popstate", onPopState, true);
    window.addEventListener("beforeunload", onBeforeUnload);
    // Na janela, antes do `document`: a casca trata ali os links do menu, já na
    // captura, e a edição se perdia sem pergunta (reteste de 2026-12-26).
    window.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("popstate", onPopState, true);
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("click", onClick, true);
    };
  }, [active, fallbackHref, leave, router]);

  const stay = useCallback(() => setPending(null), []);

  return {
    dialog: (
      <Dialog onClose={stay} open={pending !== null} title="Sair sem salvar?">
        <p>{lost}</p>
        <div className="modal-actions">
          <button className="btn btn-secondary" type="button" onClick={stay}>
            Continuar editando
          </button>
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => {
              setPending(null);
              pending?.go();
            }}
          >
            Sair sem salvar
          </button>
        </div>
      </Dialog>
    ),
    leave,
  };
}
