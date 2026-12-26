"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import type { AppearancePreference } from "@/data";
import {
  getProductServices,
  useProductRuntime,
} from "@/shared/runtime/ProductRuntime";

import {
  ACCENT_OPTIONS,
  applyAppearance,
  DARK_QUERY,
  DEFAULT_APPEARANCE,
  MODE_OPTIONS,
  readStoredAppearance,
  type ResolvedTheme,
  resolveTheme,
  sameAppearance,
  storeAppearance,
  systemPrefersDark,
} from "./appearance";

type AppearanceContextValue = {
  appearance: AppearancePreference;
  /** Tira o aviso de falha: quem sai da tela não o reencontra ao voltar. */
  dismissFailure: () => void;
  /** A escolha não foi salva na conta e voltou para a anterior. */
  failed: boolean;
  saving: boolean;
  /** Só o que mudou: o resto pode ter sido trocado em outro aparelho. */
  setAppearance: (change: Partial<AppearancePreference>) => Promise<void>;
  theme: ResolvedTheme;
};

const AppearanceContext = createContext<AppearanceContextValue | null>(null);

/**
 * Mantém a aparência da conta (D-181) no `<html>`: começa pela cópia local
 * (a mesma que o script do `<head>` já aplicou), confere com a conta quando
 * há sessão e acompanha o sistema no modo Automático.
 *
 * Trocar aplica na hora, guarda a cópia local e grava na conta, uma gravação
 * por vez: duas cores tocadas em seguida podiam chegar fora de ordem, e a conta
 * ficava com a penúltima (revisão de 2026-12-25). Se a conta recusar, volta
 * para a última gravada e avisa — a tela nunca mostra salvo o que não foi salvo.
 */
export function AppearanceProvider({ children }: { children: ReactNode }) {
  const { phase, session } = useProductRuntime();
  const [appearance, setState] = useState<AppearancePreference>(() =>
    typeof window === "undefined" ? DEFAULT_APPEARANCE : readStoredAppearance(),
  );
  const [prefersDark, setPrefersDark] = useState(() =>
    typeof window === "undefined" ? false : systemPrefersDark(),
  );
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const current = useRef(appearance);
  const version = useRef(0);
  /** O que a conta tem, até onde esta aba sabe. */
  const saved = useRef(appearance);
  const queued = useRef<Partial<AppearancePreference> | null>(null);
  const sending = useRef(false);

  // O React do desenvolvimento remonta e limpa os atributos do <html> que o
  // script pôs; reaplicar antes da pintura é inofensivo em produção.
  useLayoutEffect(() => {
    applyAppearance(current.current);
  }, []);

  const adopt = useCallback((next: AppearancePreference, animate: boolean) => {
    current.current = next;
    setState(next);
    storeAppearance(next);
    applyAppearance(next, { animate });
  }, []);

  useEffect(() => {
    let media: MediaQueryList;
    try {
      media = window.matchMedia(DARK_QUERY);
    } catch {
      return;
    }
    const onChange = (event: MediaQueryListEvent) => {
      setPrefersDark(event.matches);
      if (current.current.mode === "SYSTEM")
        applyAppearance(current.current, {
          animate: true,
          prefersDark: event.matches,
        });
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  // A conta manda: outro aparelho pode ter mudado a escolha.
  const userId = session?.user.id ?? null;
  const signedIn = phase === "authenticated" || phase === "onboarding";
  useEffect(() => {
    if (!signedIn || !userId) return;
    const controller = new AbortController();
    const asked = version.current;
    getProductServices()
      .settings.getAppearance(controller.signal)
      .then((stored) => {
        if (version.current !== asked) return;
        saved.current = stored;
        if (!sameAppearance(stored, current.current)) adopt(stored, true);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [adopt, signedIn, userId]);

  const setAppearance = useCallback(
    async (change: Partial<AppearancePreference>) => {
      const next = { ...current.current, ...change };
      if (sameAppearance(current.current, next)) return;
      version.current += 1;
      setFailed(false);
      setSaving(true);
      adopt(next, true);
      queued.current = { ...queued.current, ...change };
      if (sending.current) return;
      sending.current = true;
      while (queued.current) {
        const batch: Partial<AppearancePreference> = queued.current;
        queued.current = null;
        try {
          saved.current =
            await getProductServices().settings.updateAppearance(batch);
        } catch {
          // Já há outra escolha na fila: ela leva junto o que não foi gravado.
          const later = queued.current as Partial<AppearancePreference> | null;
          if (later) {
            queued.current = { ...batch, ...later };
            continue;
          }
          setFailed(true);
        }
        // A resposta traz também o que outro aparelho mudou nesse meio-tempo.
        if (!queued.current && !sameAppearance(saved.current, current.current))
          adopt(saved.current, true);
      }
      sending.current = false;
      setSaving(false);
    },
    [adopt],
  );
  const dismissFailure = useCallback(() => setFailed(false), []);

  const value = useMemo<AppearanceContextValue>(
    () => ({
      appearance,
      dismissFailure,
      failed,
      saving,
      setAppearance,
      theme: resolveTheme(appearance.mode, prefersDark),
    }),
    [appearance, dismissFailure, failed, prefersDark, saving, setAppearance],
  );

  return (
    <AppearanceContext.Provider value={value}>
      {children}
    </AppearanceContext.Provider>
  );
}

export function useAppearance(): AppearanceContextValue {
  const value = useContext(AppearanceContext);
  if (!value)
    throw new Error("useAppearance must be used inside AppearanceProvider.");
  return value;
}

/** Claro ou escuro em uso; fora do provider (testes), o padrão claro. */
export function useResolvedTheme(): ResolvedTheme {
  return useContext(AppearanceContext)?.theme ?? "light";
}

/** "Rosé · Escuro", para a linha da lista de Configurações. */
export function useAppearanceSummary(): string {
  const appearance =
    useContext(AppearanceContext)?.appearance ?? DEFAULT_APPEARANCE;
  const accent = ACCENT_OPTIONS.find((o) => o.id === appearance.accent);
  const mode = MODE_OPTIONS.find((o) => o.id === appearance.mode);
  return `${accent?.label ?? ""} · ${mode?.label ?? ""}`;
}
