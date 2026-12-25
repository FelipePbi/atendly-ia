import {
  maskPhoneInput,
  normalizeBrazilianPhoneDigits,
  phoneInputDigits,
} from "@/shared/phone";

const INVALID_PHONE =
  "Confira o telefone: DDD e número, como (11) 91234-5678.";
const FOREIGN_PHONE =
  "Só dá para salvar telefone do Brasil, com DDD. Deixe o campo em branco para salvar só com o nome.";

/** "+1…", "+351…": de outro país. "+", "+5" e "+55" ainda podem ser do Brasil. */
function isForeign(value: string): boolean {
  return /^\+(?!5?$|55)/u.test(value.replace(/[^\d+]/gu, ""));
}

/**
 * O campo de telefone do cadastro e da edição enquanto a pessoa digita. A
 * máscara só entra em número do Brasil: "+1 415 555 0100" virava
 * "+55 (14) 1555-50100", o número de outra pessoa (revisão de 2026-12-25). O
 * zero de discagem na frente do DDD sai.
 */
export function phoneFieldValue(typed: string): string {
  const value = typed.trimStart();
  if (/^\+5{0,2}$/u.test(value) || isForeign(value)) return value;
  const national = phoneInputDigits(
    value.startsWith("+") ? value : value.replace(/\D/gu, "").replace(/^0+/u, ""),
  ).replace(/^0+/u, "");
  return maskPhoneInput(national);
}

/** O telefone gravado, com a máscara quando é reconhecido; senão, como está. */
export function storedPhoneFieldValue(phone: string | null): string {
  if (!phone) return "";
  return normalizeBrazilianPhoneDigits(phone) ? phoneFieldValue(phone) : phone;
}

/** Os dígitos que vão no pedido, ou o que a pessoa precisa corrigir. */
export function readPhoneField(value: string): {
  error: string | null;
  phone: string;
} {
  if (isForeign(value)) return { error: FOREIGN_PHONE, phone: "" };
  const phone = phoneInputDigits(value);
  if (phone && !normalizeBrazilianPhoneDigits(phone))
    return { error: INVALID_PHONE, phone: "" };
  return { error: null, phone };
}
