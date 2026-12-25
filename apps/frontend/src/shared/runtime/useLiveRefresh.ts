"use client";

import { useEffect, useRef } from "react";

const EVERY_MS = 60_000;
/** Foco e volta da aba disparam juntos: um só pedido basta. */
const GAP_MS = 5_000;

/**
 * Mantém uma tela aberta em dia: relê quando a pessoa volta para a aba e a
 * cada minuto com a aba visível. Sem isto, o horário que a IA marcava não
 * aparecia no Início e, na manhã seguinte, a tela dizia a data de hoje sobre a
 * agenda de ontem (revisão de 2026-12-25). Aba escondida não pede nada.
 */
export function useLiveRefresh(refresh: () => void, everyMs = EVERY_MS): void {
  const latest = useRef(refresh);
  useEffect(() => {
    latest.current = refresh;
  }, [refresh]);

  useEffect(() => {
    let last = Date.now();
    const run = () => {
      last = Date.now();
      latest.current();
    };
    const onReturn = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - last < GAP_MS) return;
      run();
    };
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") run();
    }, everyMs);
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [everyMs]);
}
