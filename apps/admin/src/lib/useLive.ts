"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { ApiError, read } from "./api";

const REFRESH_MS = 30_000;

export interface Live<T> {
  data: T | null;
  error: string | null;
  /** Lendo um pedido novo (outro período ou filtro), com o anterior na tela. */
  pending: boolean;
  refresh: () => void;
}

/**
 * Leitura que se renova a cada 30 segundos e ao voltar para a aba (a aba
 * escondida não pede nada). A resposta anterior fica na tela enquanto a nova
 * não chega; se a renovação falhar, ela continua e o erro aparece ao lado.
 */
export function useLive<T>(
  pattern: string,
  query: Record<string, string | number | undefined>,
  id?: string,
): Live<T> {
  const router = useRouter();
  const key = JSON.stringify([pattern, id, query]);
  const [state, setState] = useState<{
    key: string;
    data: T | null;
    error: string | null;
  }>({ key: "", data: null, error: null });
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((value) => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    const [path, target, params] = JSON.parse(key) as [
      string,
      string | undefined,
      Record<string, string | undefined>,
    ];
    read<T>(path, {
      id: target ?? undefined,
      query: params,
      signal: controller.signal,
    })
      .then((data) => setState({ key, data, error: null }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) {
          router.replace("/login?sessao=terminou");
          return;
        }
        setState((current) => ({
          key,
          data: current.data,
          error:
            error instanceof ApiError
              ? error.message
              : "Não foi possível carregar.",
        }));
      });
    return () => controller.abort();
  }, [key, router, tick]);

  useEffect(() => {
    const whenVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const timer = window.setInterval(whenVisible, REFRESH_MS);
    document.addEventListener("visibilitychange", whenVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", whenVisible);
    };
  }, [refresh]);

  return {
    data: state.data,
    error: state.error,
    pending: state.key !== key,
    refresh,
  };
}
