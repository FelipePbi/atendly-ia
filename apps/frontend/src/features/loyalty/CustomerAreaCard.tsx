"use client";

import { useEffect, useState } from "react";

import type { LoyaltyAppearance } from "@/data";
import {
  getProductServices,
  useProductRuntime,
} from "@/shared/runtime/ProductRuntime";
import { recall, remember } from "@/shared/runtime/sessionMemory";
import { Button } from "@/shared/ui/Button";

import { useBusinessLogo } from "./BusinessLogo";
import { AreaThumb } from "./design/PageDesigner";

const MEMORY_KEY = "loyalty:appearance";

/**
 * A área da cliente em destaque na Fidelidade (D-261): o começo da página dela
 * como está hoje, e o caminho direto para mudar. Sem a prévia, por falha ou
 * demora, os botões continuam no mesmo lugar.
 */
export function CustomerAreaCard({
  hasCard,
  hasReferral,
}: {
  hasCard: boolean;
  hasReferral: boolean;
}) {
  const { session } = useProductRuntime();
  const { logo } = useBusinessLogo();
  const [appearance, setAppearance] = useState<LoyaltyAppearance | null>(
    () => recall<LoyaltyAppearance>(MEMORY_KEY) ?? null,
  );
  useEffect(() => {
    const controller = new AbortController();
    Promise.resolve()
      .then(() => getProductServices().loyalty.appearance(controller.signal))
      .then((next) => {
        if (controller.signal.aborted) return;
        remember(MEMORY_KEY, next);
        setAppearance(next);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  return (
    <section
      aria-labelledby="loyalty-area"
      className="return-card loyalty-wide loyalty-area"
    >
      <div aria-hidden="true" className="loyalty-area-thumb">
        {appearance && (
          <AreaThumb
            appearance={appearance}
            businessLogo={logo}
            businessName={
              session?.businessProfile?.businessName ||
              session?.tenant.name ||
              "Seu negócio"
            }
            hasCard={hasCard}
            hasReferral={hasReferral}
          />
        )}
      </div>
      <div className="loyalty-area-copy">
        <h2 className="return-card-title" id="loyalty-area">
          Área da cliente
        </h2>
        <p className="return-card-note">
          A página que cada cliente abre pelo link dela
          {hasCard ? ", com o cartão, os horários e as visitas" : ", com os horários e as visitas"}
          . Deixe com a cara do seu negócio.
        </p>
        <div className="loyalty-area-actions">
          <Button href="/fidelidade/aparencia?parte=pagina">
            Personalizar a página
          </Button>
          {hasCard && (
            <Button
              href="/fidelidade/aparencia?parte=cartao"
              variant="secondary"
            >
              Personalizar o cartão
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
