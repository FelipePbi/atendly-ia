import type { BusinessModality } from "@/data";

/**
 * "Local próprio" só é gravado junto com o endereço (o servidor recusa sem
 * ele). Entre as duas telas a escolha vive aqui: sem isto, recarregar no
 * endereço fazia a pessoa preencher tudo e voltar para "Onde você atende?".
 */
const KEY = "avenly:onboarding:modalidades";
const KNOWN: readonly BusinessModality[] = ["ON_SITE", "AT_HOME", "ONLINE"];

export function rememberPendingModalities(values: BusinessModality[]): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(values));
  } catch {
    // Sem armazenamento (navegação privada): a etapa segue como antes.
  }
}

export function forgetPendingModalities(): void {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Nada a limpar.
  }
}

export function readPendingModalities(): BusinessModality[] {
  try {
    const saved: unknown = JSON.parse(
      window.sessionStorage.getItem(KEY) ?? "[]",
    );
    return Array.isArray(saved)
      ? KNOWN.filter((value) => saved.includes(value))
      : [];
  } catch {
    return [];
  }
}
