"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import type { AppointmentLoyalty } from "@/data";
import { useFeature } from "@/shared/runtime/features";
import { getProductServices } from "@/shared/runtime/ProductRuntime";

/** Cartão fidelidade, que a administração libera por conta (D-248). */
export function useCardAccess(): boolean | null {
  return useFeature("LOYALTY");
}

/** Indique e ganhe, liberado à parte (D-250). */
export function useReferralAccess(): boolean | null {
  return useFeature("REFERRAL");
}

/**
 * Se a conta enxerga alguma parte da Fidelidade: menu, prêmios e área da
 * cliente existem com qualquer uma das duas. `null` enquanto não se sabe.
 */
export function useLoyaltyAccess(): boolean | null {
  const card = useCardAccess();
  const referral = useReferralAccess();
  return card === null || referral === null ? null : card || referral;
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
