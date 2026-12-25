/**
 * Texto para busca: sem acento e em minúsculas. Quem digita "natalia", "mao" ou
 * "cilios" precisa achar "Natália", "Pé e mão" e "Cílios" (revisão de
 * 2026-12-25: a busca não achava e a tela sugeria cadastrar de novo).
 */
export function searchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

/**
 * Se a busca acha a pessoa pelo nome ou pelo telefone. O telefone vale com ou
 * sem máscara e com ou sem o 55 da frente.
 */
export function matchesPerson(
  query: string,
  person: { name?: string | null; phone?: string | null },
): boolean {
  const wanted = searchText(query);
  if (!wanted) return true;
  if (person.name && searchText(person.name).includes(wanted)) return true;
  // Só dígitos e pontuação de telefone: "11 9 8100" busca telefone, "Ana 2" não.
  if (/[^\d\s()+.-]/u.test(query)) return false;
  const digits = query.replace(/\D/gu, "");
  return digits.length > 0 && (person.phone ?? "").replace(/\D/gu, "").includes(digits);
}
