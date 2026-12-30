"use client";

import { useEffect, useState } from "react";

import type { LoyaltyMeasurement } from "@/data";
import { getProductServices } from "@/shared/runtime/ProductRuntime";

import { plural } from "./loyaltyCopy";

const days = (value: number) =>
  `${value.toLocaleString("pt-BR", { maximumFractionDigits: 0 })} dias`;

/**
 * "Suas clientes voltam X dias mais cedo" (D-250). Só depois de três meses:
 * antes disso o número engana. Falha não mostra erro, porque é um extra.
 */
export function LoyaltyPaceCard() {
  const [data, setData] = useState<LoyaltyMeasurement | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    Promise.resolve()
      .then(() => getProductServices().loyalty.measurement(controller.signal))
      .then((next) => {
        if (!controller.signal.aborted) setData(next);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  if (!data?.ready || data.beforeDays === null || data.afterDays === null) {
    return null;
  }
  const gap = Math.round(data.beforeDays - data.afterDays);
  return (
    <section aria-labelledby="loyalty-pace" className="return-card">
      <h2 className="return-card-title" id="loyalty-pace">
        {gap > 0
          ? `Suas clientes voltam ${plural(gap, "dia", "dias")} mais cedo`
          : gap < 0
            ? `Suas clientes voltam ${plural(-gap, "dia", "dias")} mais tarde`
            : "Suas clientes voltam no mesmo ritmo"}
      </h2>
      <p className="return-card-note">
        Antes do cartão, a cada {days(data.beforeDays)}; agora, a cada{" "}
        {days(data.afterDays)}. Compara {plural(data.compared, "cliente", "clientes")}{" "}
        com {data.compared === 1 ? "ela mesma" : "elas mesmas"}
        {data.solid ? "." : ". Com poucas clientes, é só um indício."}
      </p>
    </section>
  );
}
