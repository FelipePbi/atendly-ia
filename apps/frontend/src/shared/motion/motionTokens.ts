/**
 * Os tempos e as curvas de `tokens.css` para a animação que nasce no código
 * (Web Animations API). O CSS continua sendo a única fonte: mudar o token muda
 * o app inteiro, inclusive o que é disparado daqui.
 */
type Duration = "base" | "fast" | "instant" | "moderate" | "slow";
type Ease = "exit" | "glide" | "standard";

const FALLBACK_MS: Record<Duration, number> = {
  base: 200,
  fast: 160,
  instant: 120,
  moderate: 240,
  slow: 320,
};

function read(name: string): string {
  return getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
}

export function motionDuration(name: Duration): number {
  const value = read(`--at-duration-${name}`);
  const amount = Number.parseFloat(value);
  if (!Number.isFinite(amount)) return FALLBACK_MS[name];
  return /[\d.]s$/u.test(value) ? amount * 1000 : amount;
}

export function motionEase(name: Ease): string {
  return read(`--at-ease-${name}`) || "ease-out";
}

/** Falso no servidor e no jsdom: quem chama segue sem animar. */
export function canAnimate(node: Element | null): node is Element {
  return node !== null && typeof node.animate === "function";
}
