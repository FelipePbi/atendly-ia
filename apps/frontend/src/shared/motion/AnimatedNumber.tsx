"use client";

import NumberFlow, { type Format } from "@number-flow/react";
import { useEffect, useState, useSyncExternalStore } from "react";

import { motionDuration, motionEase } from "./motionTokens";
import { prefersReducedMotion } from "./reducedMotion";

/** O que a biblioteca exige do navegador, e a pessoa não ter pedido menos movimento. */
function rolls(): boolean {
  return (
    typeof CSS !== "undefined" &&
    typeof CSS.supports === "function" &&
    CSS.supports("line-height", "mod(1,1)") &&
    typeof Element.prototype.animate === "function" &&
    !prefersReducedMotion()
  );
}

const never = () => () => undefined;

/**
 * Número em destaque que rola até o valor novo (D-235): total do Faturamento,
 * porcentagem da IA, cartão do Início. Só os algarismos que mudam se mexem.
 *
 * Quem lê a tela recebe o texto pronto (`text`), uma vez; os algarismos
 * animados ficam fora da leitura. Sem suporte, no servidor e com movimento
 * reduzido, é só o texto.
 */
export function AnimatedNumber({
  className,
  countUp = false,
  format,
  suffix,
  text,
  value,
}: {
  className?: string;
  /** Sobe a partir do zero na entrada. */
  countUp?: boolean;
  format?: Format;
  suffix?: string;
  /** O mesmo valor, escrito como o resto do app escreve. */
  text: string;
  value: number;
}) {
  const animated = useSyncExternalStore(never, rolls, () => false);
  const [started, setStarted] = useState(!countUp);
  useEffect(() => {
    if (started) return;
    const frame = requestAnimationFrame(() => setStarted(true));
    return () => cancelAnimationFrame(frame);
  }, [started]);

  if (!animated) return <span className={className}>{text}</span>;
  const timing = {
    duration: motionDuration("slow") * 2,
    easing: motionEase("glide"),
  };
  return (
    <span className={className}>
      <span aria-hidden="true">
        <NumberFlow
          className="motion-number"
          format={format}
          locales="pt-BR"
          opacityTiming={{ duration: motionDuration("moderate") }}
          spinTiming={timing}
          suffix={suffix}
          transformTiming={timing}
          value={started ? value : 0}
          willChange
        />
      </span>
      <span className="sr-only">{text}</span>
    </span>
  );
}
