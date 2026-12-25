/**
 * Limites do serviço, os mesmos de `apps/bff/src/modules/services/routes.ts`.
 * O servidor recusava em silêncio ("Não foi possível salvar o serviço") o que o
 * formulário deixava digitar (revisão de 2026-12-25): agora o campo avisa antes.
 */
export const DESCRIPTION_MAX_LENGTH = 1_000;
const DURATION_MAX_MINUTES = 1_440;
const BUFFER_MAX_MINUTES = 240;
const PRICE_MAX_CENTS = 99_999_999;

export const DURATION_MESSAGE =
  "Informe minutos inteiros, de 1 a 1.440 (24 horas).";
export const BUFFER_MESSAGE = "Informe minutos inteiros, de 0 a 240 (4 horas).";
export const PRICE_REQUIRED_MESSAGE =
  "Informe o valor ou escolha sob consulta / sem preço.";
const PRICE_LIMIT_MESSAGE = "O preço vai até R$ 999.999,99.";

function isWholeBetween(value: string, min: number, max: number): boolean {
  return /^\d+$/.test(value) && Number(value) >= min && Number(value) <= max;
}

/** Vazia é permitida: o serviço fica pendente de revisão. */
export function durationProblem(value: string): string | null {
  return value === "" || isWholeBetween(value, 1, DURATION_MAX_MINUTES)
    ? null
    : DURATION_MESSAGE;
}

/** Vazio vale zero. */
export function bufferProblem(value: string): string | null {
  return value === "" || isWholeBetween(value, 0, BUFFER_MAX_MINUTES)
    ? null
    : BUFFER_MESSAGE;
}

export function priceProblem(cents: number | null): string | null {
  return cents !== null && cents > PRICE_MAX_CENTS ? PRICE_LIMIT_MESSAGE : null;
}
