"use client";

import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import {
  BffHttpError,
  type BffServiceRegistry,
  createBffServiceRegistry,
  onUnauthorized,
  type Session,
} from "@/data";
import {
  coverSplash,
  scheduleSplashTimeout,
  useSplash,
} from "@/shared/motion/splash";
import { BrandLoader, BrandMark } from "@/shared/ui/Brand";

import { dropEarlyReads, readEarly } from "./earlyRead";
import { claimSessionMemory } from "./sessionMemory";
import { clearReturn, rememberReturn, returnPathFor } from "./sessionReturn";
import { mayBeSignedIn, rememberSignedIn } from "./signedInHint";

type RuntimePhase =
  "authenticated" | "checking" | "error" | "onboarding" | "unauthenticated";

type ProductRuntimeValue = {
  phase: RuntimePhase;
  refreshSession: () => Promise<Session | null>;
  session: Session | null;
  setUnauthenticated: () => void;
};

const ProductRuntimeContext = createContext<ProductRuntimeValue | null>(null);

let registry: BffServiceRegistry | undefined;

const neverChanges = () => () => undefined;

/** Intervalo mínimo entre duas conferências da sessão ao voltar para a aba. */
const SESSION_RECHECK_MS = 60_000;

export function getProductServices(): BffServiceRegistry {
  registry ??= createBffServiceRegistry();
  return registry;
}

export function ProductRuntimeProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [phase, setPhase] = useState<RuntimePhase>("checking");
  const [session, setSession] = useState<Session | null>(null);
  // Quem estava usando e se a sessão acabou sozinha, para o login explicar e
  // devolver a pessoa à tela de antes (`sessionReturn`).
  const lastUserId = useRef<string | null>(null);
  const endedByItself = useRef(false);
  const leftByChoice = useRef(false);

  const refreshSession = useCallback(async () => {
    try {
      const nextSession = await getProductServices().auth.session();
      // Outra pessoa ou outro negócio nunca vê o que a sessão anterior leu (D-167).
      claimSessionMemory(`${nextSession.user.id}:${nextSession.tenant.id}`);
      rememberSignedIn(true);
      lastUserId.current = nextSession.user.id;
      // A mesma sessão de antes não troca de objeto: a tela não re-renderiza
      // inteira só porque a sessão foi conferida.
      setSession((current) =>
        current && JSON.stringify(current) === JSON.stringify(nextSession)
          ? current
          : nextSession,
      );
      setPhase(
        nextSession.onboardingCompleted ? "authenticated" : "onboarding",
      );
      return nextSession;
    } catch (error: unknown) {
      if (error instanceof BffHttpError && error.status === 401) {
        endedByItself.current = lastUserId.current !== null || mayBeSignedIn();
        claimSessionMemory(null);
        rememberSignedIn(false);
        dropEarlyReads();
        setSession(null);
        setPhase("unauthenticated");
        return null;
      }
      setSession(null);
      setPhase("error");
      throw error;
    }
  }, []);

  const setUnauthenticated = useCallback(() => {
    // "Sair" é escolha da pessoa: nada fica guardado para quem entrar depois.
    lastUserId.current = null;
    leftByChoice.current = true;
    clearReturn();
    claimSessionMemory(null);
    rememberSignedIn(false);
    dropEarlyReads();
    setSession(null);
    setPhase("unauthenticated");
  }, []);

  // O React assumiu a página: o envio dos formulários passa a ser dele.
  useEffect(() => {
    document.documentElement.setAttribute("data-ready", "");
  }, []);

  // A sessão é lida uma vez ao abrir o app, não a cada mudança de URL
  // (2026-10-16: antes cada clique gerava um GET /v1/auth/session). Login,
  // logout e onboarding a releem pelo próprio fluxo. Depois disso ela é
  // conferida de novo só quando a pessoa volta para a aba (no máximo uma vez
  // por minuto) e quando alguma chamada volta 401.
  const lastCheck = useRef(0);
  const checkSession = useCallback(() => {
    lastCheck.current = Date.now();
    void refreshSession().catch(() => undefined);
  }, [refreshSession]);

  // A primeira conferência sai junto com a leitura da tela que vai abrir.
  const firstPath = useRef(pathname);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      checkSession();
      readFirstScreen(firstPath.current);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [checkSession]);

  useEffect(() => {
    function onReturn() {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastCheck.current < SESSION_RECHECK_MS) return;
      checkSession();
    }
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, [checkSession]);

  useEffect(() => onUnauthorized(checkSession), [checkSession]);

  useEffect(() => {
    if (phase === "checking" || phase === "error" || isPublicDocument(pathname))
      return;

    if (isAuthPath(pathname)) {
      if (phase === "authenticated") {
        router.replace(session ? returnPathFor(session.user.id) : "/inicio");
      }
      if (phase === "onboarding") router.replace("/onboarding");
      return;
    }

    if (phase === "unauthenticated") {
      if (!leftByChoice.current && !isOnboardingPath(pathname)) {
        rememberReturn({
          ended: endedByItself.current,
          path: `${pathname}${window.location.search}${window.location.hash}`,
          userId: lastUserId.current,
        });
      }
    } else {
      // Chegou aonde ia: o caminho guardado já cumpriu o papel.
      leftByChoice.current = false;
      clearReturn();
    }

    if (isOnboardingPath(pathname)) {
      if (phase === "unauthenticated") router.replace("/login");
      if (phase === "authenticated") router.replace("/inicio");
      return;
    }

    if (phase === "unauthenticated") router.replace("/login");
    if (phase === "onboarding") router.replace("/onboarding");
  }, [pathname, phase, router, session]);

  const value = useMemo<ProductRuntimeValue>(
    () => ({ phase, refreshSession, session, setUnauthenticated }),
    [phase, refreshSession, session, setUnauthenticated],
  );

  const publicDocument = isPublicDocument(pathname);
  const protectedPath = !publicDocument && !isAuthPath(pathname);
  const waitingForRedirect =
    !publicDocument &&
    ((isAuthPath(pathname) &&
      (phase === "authenticated" || phase === "onboarding")) ||
      (isOnboardingPath(pathname) &&
        (phase === "authenticated" || phase === "unauthenticated")) ||
      (protectedPath &&
        !isOnboardingPath(pathname) &&
        (phase === "onboarding" || phase === "unauthenticated")));
  const checkingAccess =
    protectedPath && (phase === "checking" || waitingForRedirect);
  // Quem chega ao login (ou a outra tela de acesso) vindo de fora — a landing,
  // um favorito, o `/` — não vê o formulário piscar antes de ir para a tela
  // logada (pedido de 2026-10-21): o splash cobre a verificação da sessão.
  // Logada, a pessoa segue para dentro sob o mesmo splash; deslogada, o
  // formulário aparece quando a verificação termina.
  //
  // Quem nunca entrou neste navegador não espera: o formulário vem no HTML. No
  // servidor não dá para saber (`null`), então saem o formulário e o splash, e
  // o CSS esconde o splash quando o `<html>` não tem `data-signed-in`.
  const signedInBefore = useSyncExternalStore<boolean | null>(
    neverChanges,
    mayBeSignedIn,
    () => null,
  );
  const checkingAuthPage =
    isAuthPath(pathname) &&
    ((phase === "checking" && signedInBefore !== false) || waitingForRedirect);
  const undecidedAuthPage =
    isAuthPath(pathname) && phase === "checking" && signedInBefore === null;
  // Primeiro carregamento de uma tela logada (D-168, revisão de 2026-10-12):
  // o splash cobre a verificação da sessão E a primeira leitura da tela, que
  // monta por baixo dele; sai quando ela terminou (a casca arma a saída no
  // primeiro `useShellConfig` da tela e a segura enquanto ela declara
  // `loading`), e a tela se apresenta. O prazo máximo começa aqui.
  const splash = useSplash();
  const screenMounted =
    protectedPath && !isOnboardingPath(pathname) && phase === "authenticated";
  // Na tela de acesso o splash só passa a valer como o do primeiro
  // carregamento quando a sessão confirma que a pessoa vai entrar; deslogada,
  // ele nunca foi armado e o formulário não fica preso sob ele.
  const enteringFromAuthPage = checkingAuthPage && phase === "authenticated";
  useEffect(() => {
    if (checkingAccess || enteringFromAuthPage) coverSplash();
  }, [checkingAccess, enteringFromAuthPage]);
  useEffect(() => {
    if (screenMounted) scheduleSplashTimeout();
  }, [screenMounted]);
  const holdingScreen = checkingAccess || checkingAuthPage;
  const splashShown =
    holdingScreen || (screenMounted && (splash.covering || splash.leaving));

  if (publicDocument) {
    return (
      <ProductRuntimeContext.Provider value={value}>
        {children}
      </ProductRuntimeContext.Provider>
    );
  }

  if (protectedPath && phase === "error") {
    return (
      <RuntimeError
        onRetry={() => void refreshSession().catch(() => undefined)}
      />
    );
  }

  // O splash fica sempre na mesma posição da árvore: é o mesmo elemento da
  // verificação da sessão até a saída, para a respiração do símbolo não
  // recomeçar no meio.
  return (
    <ProductRuntimeContext.Provider value={value}>
      {holdingScreen && !undecidedAuthPage ? null : children}
      {splashShown && (
        <RuntimeLoading
          leaving={splash.leaving}
          onlyIfSignedIn={undecidedAuthPage}
        />
      )}
    </ProductRuntimeContext.Provider>
  );
}

export function useProductRuntime(): ProductRuntimeValue {
  const value = useContext(ProductRuntimeContext);
  if (!value) {
    throw new Error(
      "useProductRuntime must be used inside ProductRuntimeProvider.",
    );
  }
  return value;
}

function RuntimeLoading({
  leaving = false,
  onlyIfSignedIn = false,
}: {
  leaving?: boolean;
  onlyIfSignedIn?: boolean;
}) {
  return (
    <BrandLoader
      label="Verificando seu acesso"
      leaving={leaving}
      onlyIfSignedIn={onlyIfSignedIn}
    />
  );
}

function RuntimeError({ onRetry }: { onRetry: () => void }) {
  return (
    <main className="onboarding-shell">
      <section className="onboarding-main">
        <div className="analysis-panel" role="alert">
          <span className="analysis-panel-mark">
            <BrandMark />
          </span>
          <h1>Não foi possível verificar seu acesso</h1>
          <p>Confira sua conexão e tente novamente.</p>
          <button className="btn btn-primary" type="button" onClick={onRetry}>
            Tentar novamente
          </button>
        </div>
      </section>
    </main>
  );
}

/** Só com a pista de sessão: sem ela a leitura seria recusada à toa. */
function readFirstScreen(pathname: string): void {
  if (!mayBeSignedIn()) return;
  const services = getProductServices();
  if (isOnboardingPath(pathname)) {
    readEarly("onboarding", () => services.onboarding.get());
  } else if (pathname === "/inicio") {
    readEarly("dashboard", () => services.dashboard.get());
  }
}

function isAuthPath(pathname: string): boolean {
  return [
    "/cadastro",
    "/link-expirado",
    "/login",
    "/nova-senha",
    "/recuperar-senha",
    "/solicitacao-enviada",
  ].includes(pathname);
}

function isOnboardingPath(pathname: string): boolean {
  return pathname === "/onboarding" || pathname.startsWith("/onboarding/");
}

function isPublicDocument(pathname: string): boolean {
  // `/c` é a área da cliente (D-247): quem abre não tem conta na Avenly.
  return (
    ["/c", "/i", "/politica-de-privacidade", "/termos-de-uso"].includes(
      pathname,
    ) || pathname.startsWith("/i/")
  );
}
