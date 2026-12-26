export function normalizePhone(value: string): string {
  return value.replace(/\D/g, "");
}

export function phoneMatches(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  if (!a || !b) return false;
  const left = normalizePhone(a);
  const right = normalizePhone(b);
  return left === right || left.endsWith(right) || right.endsWith(left);
}

/**
 * As formas em que um mesmo numero pode estar gravado como contato.
 *
 * A mensagem chega sempre com o DDI, e o WhatsApp guarda muitas contas de fora
 * de Sao Paulo sem o nono digito. A pessoa digita "11 98765-4321" ou
 * "(31) 98888-7777": comparar so os digitos digitados fazia a tela dizer que a
 * IA nunca responderia e a IA responder (revisao de 2026-12-25).
 */
export interface ContactNumberForms {
  /** Como a mensagem chega, a forma digitada primeiro. */
  whatsapp: string[];
  /** Sem o DDI, como ficou gravado antes da correcao. Nunca chega assim. */
  withoutCountryCode: string[];
}

const BRAZILIAN_DDDS = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28, 31, 32, 33, 34, 35,
  37, 38, 41, 42, 43, 44, 45, 46, 47, 48, 49, 51, 53, 54, 55, 61, 62, 63, 64,
  65, 66, 67, 68, 69, 71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85, 86, 87, 88,
  89, 91, 92, 93, 94, 95, 96, 97, 98, 99,
]);

/** DDD e assinante de um numero brasileiro, com ou sem o DDI; senao, `null`. */
function nationalNumber(value: string): string | null {
  const international = value.trim().startsWith("+");
  let digits = value.replace(/\D/gu, "");
  if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) {
    digits = digits.slice(2);
  } else {
    // Com "+" e outro DDI o numero e de fora: nada a completar.
    if (international) return null;
    digits = digits.replace(/^0(?=\d{10,11}$)/u, "");
    if (digits.length !== 10 && digits.length !== 11) return null;
  }
  if (!BRAZILIAN_DDDS.has(Number(digits.slice(0, 2)))) return null;
  const first = digits[2];
  if (digits.length === 11 ? first !== "9" : first < "2") return null;
  return digits;
}

export function contactNumberForms(value: string): ContactNumberForms {
  const digits = value.replace(/\D/gu, "");
  const national = nationalNumber(value);
  if (national === null) {
    return { whatsapp: digits ? [digits] : [], withoutCountryCode: [] };
  }
  const area = national.slice(0, 2);
  const subscriber = national.slice(2);
  // Fixo (2 a 5) nao tem nono digito.
  const other =
    subscriber.length === 9
      ? subscriber.slice(1)
      : subscriber[0] >= "6"
        ? `9${subscriber}`
        : null;
  const nationals = other === null ? [national] : [national, `${area}${other}`];
  const whatsapp = nationals.map((form) => `55${form}`);
  return {
    whatsapp,
    withoutCountryCode: [
      ...new Set([...nationals, ...nationals.map((form) => `0${form}`)]),
    ],
  };
}
