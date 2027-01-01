import { dayLabel, shortTime } from "../../lib/business-calendar.js";
import type { CustomerHistory } from "../scheduling-service/types.js";
import { onlyGreets } from "./reply-review.js";

/**
 * A cliente que ja vem ao negocio (D-281): o servico de costume e o proximo
 * horario, para a IA nao perguntar "qual servico?" a quem faz sempre o mesmo.
 * Em 31/12/2026 uma cliente com 32 visitas importadas ouviu essa pergunta, e a
 * IA nem disse que ela ja tinha horario marcado para a semana seguinte.
 */

const plain = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** "✨Aplicação 5D" e "Manutenção" no meio da frase. */
export function spokenServices(services: readonly string[]): string {
  return services
    .map((name) => name.replace(/^[^\p{L}\d]+/u, "").trim())
    .filter(Boolean)
    .map((name) =>
      /^\p{Lu}\p{Ll}/u.test(name)
        ? name.charAt(0).toLocaleLowerCase("pt-BR") + name.slice(1)
        : name,
    )
    .join(" e ");
}

/** Sem costume claro, vale o da ultima visita. */
export function likelyServices(person: CustomerHistory): string[] {
  return person.usual ?? person.last?.services ?? [];
}

/**
 * De quem falar. Com mais de uma pessoa com historico no mesmo numero, nenhuma:
 * quem escreve ainda precisa dizer para quem e.
 */
export function knownPerson(
  history: readonly CustomerHistory[] | undefined,
): CustomerHistory | null {
  const known = (history ?? []).filter(
    (person) => person.next || likelyServices(person).length > 0,
  );
  return known.length === 1 ? known[0] : null;
}

const OTHER_PERSON =
  /\b(filh[oa]s?|mae|irma|irmao|amig[oa]s?|marido|esposa|sobrinh[oa]|net[oa]|prim[oa]|sogra|cunhada)\b/u;
const OTHER_SERVICE =
  /\boutr[oa]s? (coisa|servico|procedimento|tipo)|\bdiferente|\b(quais|que|qual) (sao )?(os )?(servico|procedimento)/u;

/** Quer um horario para si, sem dizer que e outra coisa nem para outra pessoa. */
export function asksToBook(customer: string): boolean {
  const text = plain(customer);
  return (
    (/\b(marcar|marca|agendar|agenda|encaixar|encaixe)\b/u.test(text) ||
      /\btem (algum |um )?(horario|vaga)/u.test(text)) &&
    !/\b(remarcar|desmarcar|cancelar|nao)\b/u.test(text) &&
    !OTHER_PERSON.test(text) &&
    !OTHER_SERVICE.test(text)
  );
}

const BOOKING_WORDS = new Set(
  (
    "a o as os um uma uns meu minha de da do das dos em no na nos nas e ou que pra para por com " +
    "oi oie oii ola opa bom boa dia tarde noite manha tudo bem td vc voce voces tem teria algum alguma " +
    "quero queria gostaria preciso consigo posso poderia pode da marcar marca agendar agenda encaixar encaixe " +
    "horario horarios hora vaga atendimento primeiro proximo novo novamente mais outro ano mes semana vem " +
    "hoje amanha segunda terca quarta quinta sexta sabado domingo feira janeiro fevereiro marco abril maio " +
    "junho julho agosto setembro outubro novembro dezembro favor pf pfv obrigada obrigado retorno h hs"
  ).split(" "),
);

/**
 * So o pedido de horario, sem nenhuma palavra que possa ser um servico. "Quero
 * marcar unha" fica fora: a troca do texto por codigo so vale na certeza.
 */
export function onlyAsksToBook(
  customer: string,
  businessName: string,
): boolean {
  if (!asksToBook(customer)) return false;
  const words = (value: string) =>
    plain(value)
      .split(/[^\p{L}\d]+/u)
      .filter(Boolean);
  const name = new Set(words(businessName));
  return words(customer).every(
    (word) => /^\d+h?\d*$/u.test(word) || name.has(word) || BOOKING_WORDS.has(word),
  );
}

/** A resposta pergunta o servico em aberto. */
export function asksForService(reply: string): boolean {
  return /\b(qual|que) (servico|atendimento|procedimento)\b/u.test(plain(reply));
}

/** `05/01` do proximo horario. */
function nextDay(person: CustomerHistory): string {
  return person.next
    ? `${person.next.date.slice(8, 10)}/${person.next.date.slice(5, 7)}`
    : "";
}

export function mentionsNext(person: CustomerHistory, text: string): boolean {
  return Boolean(person.next) && text.includes(nextDay(person));
}

/** So fala do dia do proximo horario, e de nenhum outro. */
export function speaksOnlyOfNext(
  person: CustomerHistory | null,
  text: string,
): boolean {
  if (!person || !mentionsNext(person, text)) return false;
  const day = nextDay(person);
  return [...text.matchAll(/\b\d{2}\/\d{2}\b/gu)].every(
    (match) => match[0] === day,
  );
}

/** "Você já tem manutenção na terça (05/01), às 18h." */
export function nextSentence(person: CustomerHistory): string {
  if (!person.next) return "";
  const day = dayLabel(person.next.date);
  const article = /^(sábado|domingo)/u.test(day) ? "no" : "na";
  const what = spokenServices(person.next.services) || "um horário";
  return `Você já tem ${what} ${article} ${day}, às ${shortTime(person.next.startTime)}.`;
}

/** A frase pronta entra depois da saudacao do modelo, se houver. */
export function afterGreeting(
  reply: string,
  sentence: string,
  keepRest: boolean,
): string {
  const [first = "", ...rest] = reply.split(/\n{2,}/u);
  const greets = onlyGreets(first);
  return [
    ...(greets ? [first] : []),
    sentence,
    ...(keepRest ? (greets ? rest : [first, ...rest]) : []),
  ].join("\n\n");
}

export function serviceQuestion(services: string): string {
  return `Seria pra ${services}, certo? Tem algum dia ou horário que fica melhor pra você?`;
}
