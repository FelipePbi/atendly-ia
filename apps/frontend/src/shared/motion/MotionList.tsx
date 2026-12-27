"use client";

import autoAnimate from "@formkit/auto-animate";
import {
  type ComponentPropsWithoutRef,
  type ElementType,
  useEffect,
  useRef,
} from "react";

import { motionDuration, motionEase } from "./motionTokens";

/**
 * Lista em que o item que entra, sai ou muda de lugar se move até lá (D-235):
 * a conversa que sobe quando chega mensagem, a nota apagada, o contato
 * removido. A primeira leitura não anima, e movimento reduzido desliga tudo
 * (a própria biblioteca confere).
 *
 * Só para mudança de verdade nos dados. Trocar de aba ou de filtro é outra
 * lista: dê uma `key` a cada uma.
 */
export function MotionList<T extends ElementType = "ul">({
  as,
  ...props
}: { as?: T } & Omit<ComponentPropsWithoutRef<T>, "as">) {
  const Tag: ElementType = as ?? "ul";
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!ref.current || typeof ref.current.animate !== "function") return;
    const controller = autoAnimate(ref.current, {
      duration: motionDuration("moderate"),
      easing: motionEase("glide"),
    });
    return () => controller.destroy?.();
  }, []);
  return <Tag {...props} ref={ref} />;
}
