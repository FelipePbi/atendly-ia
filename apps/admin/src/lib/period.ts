"use client";

import type { AdminRangeKey } from "@avenly-ia/public-api-contract";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo } from "react";

export const RANGE_OPTIONS: ReadonlyArray<{
  id: AdminRangeKey;
  label: string;
}> = [
  { id: "1d", label: "1 dia" },
  { id: "7d", label: "1 semana" },
  { id: "30d", label: "1 mês" },
  { id: "365d", label: "1 ano" },
  { id: "custom", label: "Personalizado" },
];

export interface PeriodQuery {
  [key: string]: string | undefined;
  range: AdminRangeKey;
  from?: string;
  to?: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/u;

/** Período do endereço. Pedido incompleto cai na semana, nunca em erro. */
export function parsePeriod(params: URLSearchParams): PeriodQuery {
  const range = params.get("periodo");
  const from = params.get("de") ?? "";
  const to = params.get("ate") ?? "";
  if (range === "custom" && DAY.test(from) && DAY.test(to) && from <= to) {
    return { range, from, to };
  }
  const known = RANGE_OPTIONS.find(
    (option) => option.id === range && option.id !== "custom",
  );
  return { range: known?.id ?? "7d" };
}

export function periodSearch(period: PeriodQuery): string {
  if (period.range === "custom") {
    return `periodo=custom&de=${period.from}&ate=${period.to}`;
  }
  return period.range === "7d" ? "" : `periodo=${period.range}`;
}

/**
 * O período mora no endereço: recarregar mantém, o link leva junto, e trocar de
 * tela pelo menu não volta para o padrão.
 */
export function usePeriod() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const period = useMemo(
    () => parsePeriod(new URLSearchParams(params.toString())),
    [params],
  );
  const setPeriod = useCallback(
    (next: PeriodQuery) => {
      const others = new URLSearchParams(params.toString());
      for (const key of ["periodo", "de", "ate", "pagina"]) others.delete(key);
      const search = [periodSearch(next), others.toString()]
        .filter(Boolean)
        .join("&");
      router.replace(search ? `${pathname}?${search}` : pathname, {
        scroll: false,
      });
    },
    [params, pathname, router],
  );
  return { period, setPeriod };
}

/** Endereço de outra tela com o período de agora. */
export function useHref() {
  const { period } = usePeriod();
  return useCallback(
    (path: string) => {
      const search = periodSearch(period);
      return search ? `${path}?${search}` : path;
    },
    [period],
  );
}
