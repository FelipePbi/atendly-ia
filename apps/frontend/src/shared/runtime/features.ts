"use client";

import { useEffect, useSyncExternalStore } from "react";

import type { FeatureKey } from "@/data";

import { getProductServices } from "./ProductRuntime";
import { onSessionMemoryReset } from "./sessionMemory";

/**
 * Funções liberadas para esta conta (D-248). A administração liga e desliga
 * com o app aberto: a casca relê no mesmo ritmo do status (45 s e ao voltar
 * para a aba), e menu e telas mudam sozinhos.
 */
let known: ReadonlySet<FeatureKey> | null = null;
let reading: Promise<void> | null = null;
/** Resposta pedida por uma sessão que já acabou não vale para a seguinte. */
let session = 0;
const listeners = new Set<() => void>();

function publish(next: ReadonlySet<FeatureKey> | null): void {
  known = next;
  for (const listener of listeners) listener();
}

onSessionMemoryReset(() => {
  session += 1;
  reading = null;
  publish(null);
});

/** Uma leitura por vez, mesmo com várias telas pedindo juntas. */
export function refreshFeatures(): Promise<void> {
  if (reading) return reading;
  const asked = session;
  const current = Promise.resolve()
    .then(() => getProductServices().features.list())
    .then(({ enabled }) => {
      if (asked === session) publish(new Set(enabled));
    })
    .catch(() => {
      // Falha não tira da tela o que já se sabia; sem saber nada, a função
      // fica escondida até a próxima leitura.
      if (asked === session && known === null) publish(new Set());
    })
    .finally(() => {
      if (reading === current) reading = null;
    });
  reading = current;
  return current;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** `null` enquanto não se sabe: nada aparece antes da resposta. */
export function useFeature(feature: FeatureKey): boolean | null {
  const enabled = useSyncExternalStore(
    subscribe,
    () => (known ? known.has(feature) : null),
    () => null,
  );
  useEffect(() => {
    if (known === null) void refreshFeatures();
  }, []);
  return enabled;
}
