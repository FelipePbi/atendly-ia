"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import type { AppointmentLoyalty } from "@/data";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import {
  onSessionMemoryReset,
  recall,
  remember,
} from "@/shared/runtime/sessionMemory";

const MEMORY_KEY = "loyalty:access";
let reading: Promise<boolean> | null = null;
onSessionMemoryReset(() => {
  reading = null;
});

/** Uma leitura por sessão, mesmo com várias telas perguntando juntas. */
function readAccess(): Promise<boolean> {
  reading ??= Promise.resolve()
    .then(() => getProductServices().loyalty.access())
    .then(({ enabled }) => {
      remember(MEMORY_KEY, enabled);
      return enabled;
    })
    .catch(() => {
      // Sem resposta não se afirma que a conta tem Fidelidade; a próxima tela
      // pergunta de novo.
      reading = null;
      return false;
    });
  return reading;
}

/**
 * Se a conta enxerga a Fidelidade (D-247). `null` enquanto não se sabe: nada
 * aparece antes da resposta, e fora do teste nada aparece nunca.
 */
export function useLoyaltyAccess(): boolean | null {
  const [enabled, setEnabled] = useState<boolean | null>(
    () => recall<boolean>(MEMORY_KEY) ?? null,
  );
  useEffect(() => {
    let current = true;
    void readAccess().then((value) => {
      if (current) setEnabled(value);
    });
    return () => {
      current = false;
    };
  }, []);
  return enabled;
}

/**
 * Prêmio e "completa o cartão" de cada atendimento. Falha não mostra erro: a
 * etiqueta é um lembrete ao lado da agenda e nunca a trava.
 */
export function useAppointmentsLoyalty(ids: readonly string[]) {
  const enabled = useLoyaltyAccess();
  const key = useMemo(() => [...ids].sort().join(","), [ids]);
  const [state, setState] = useState<{
    items: ReadonlyMap<string, AppointmentLoyalty>;
    key: string;
  } | null>(null);
  const [reload, setReload] = useState(0);
  const refresh = useCallback(() => setReload((value) => value + 1), []);
  useEffect(() => {
    if (!enabled || !key) return;
    const controller = new AbortController();
    getProductServices()
      .loyalty.appointments(key.split(",").slice(0, 100), controller.signal)
      .then((items) => {
        if (controller.signal.aborted) return;
        setState({
          items: new Map(items.map((item) => [item.appointmentId, item])),
          key,
        });
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [enabled, key, reload]);
  return { items: state?.key === key ? state.items : null, refresh };
}
