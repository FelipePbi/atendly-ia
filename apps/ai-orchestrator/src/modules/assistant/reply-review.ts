import { shortTime } from "../../lib/business-calendar.js";
import type { ModelTurn } from "../model/model-provider.js";

/**
 * Conferência do texto da IA antes de sair e leitura do que a cliente quis
 * dizer, sem chamar o modelo. Cada regra nasceu de um erro visto na bateria
 * de conversas de 2026-12-25 (qa/CONVERSAS-IA.md).
 */

/** Abreviação e erro de digitação comuns no WhatsApp, só para conferir. */
const SLANG: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bsesta\b/gu, "sexta"],
  [/\b(sabadu|sab)\b/gu, "sabado"],
  [/\bterssa\b/gu, "terca"],
  [/\b(pd|podi)\b/gu, "pode"],
  [/\biso\b/gu, "isso"],
  [/\bmsm\b/gu, "mesmo"],
  [/\bqro\b/gu, "quero"],
  [/\b(trde|tardi)\b/gu, "tarde"],
  [/\b(amnh|amnha|amanhan)\b/gu, "amanha"],
  [/\bhj\b/gu, "hoje"],
  [/\b(jel|geo)\b/gu, "gel"],
  [/\bfaze\b/gu, "fazer"],
  [/\b(hrs|hr)\b/gu, "horas"],
  [/\b(qto|qnto|qnt)\b/gu, "quanto"],
  [/\bqdo\b/gu, "quando"],
  [/\b(dps|dpois)\b/gu, "depois"],
  [/\bdnv\b/gu, "de novo"],
  [/\bfds\b/gu, "fim de semana"],
  [/\b(tb|tbm)\b/gu, "tambem"],
  [/\b(obg|brigada|brigado)\b/gu, "obrigada"],
  [/\bunhas? d\b/gu, "unha de"],
  [/\b(vcs|ces|voceis)\b/gu, "voces"],
  [/\b(vc|ce)\b/gu, "voce"],
  [/\bsombrancelha/gu, "sobrancelha"],
  [/\b(\d{1,2});(\d{2})\b/gu, "$1:$2"],
];

/** Letra esticada: "simmm", "combinadoo", "taaa" (conversas reais, D-234). */
function unstretch(text: string): string {
  return text.replace(/(\p{L})\1+(?!\p{L})/gu, "$1");
}

function fold(value: string): string {
  const text = value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
  return SLANG.reduce((result, [from, to]) => result.replace(from, to), text);
}

/**
 * A mensagem com as abreviações e os erros comuns por extenso, para o prompt.
 * Vazio quando não muda nada. "qro faze unha d jel sesta as 2 da trde" fazia a
 * IA responder com a lista de serviços (bateria de 2026-12-25).
 */
export function spelledOut(message: string): string {
  const plain = message
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
  const text = fold(message);
  return text === plain ? "" : text;
}

const CLEAR_YES =
  /\b(sim|isso|pode ser|pode (sim|marcar|confirmar|agendar|cancelar|remarcar|mudar|trocar)|confirm(o|a|ado|ar)|marca(r)?|agenda(r)?|fecha(do|r)?|claro|certeza|bora|quero|cancela(r)?|remarca(r)?)\b/u;
const STATUS_QUESTION =
  /\b(ja (marcou|agendou|confirmou|cancelou|remarcou|ta|esta|foi|ficou)|marcou (ou|mesmo|ja)|(ta|esta|ficou|foi) (marcad|agendad|confirmad)[oa]\s*(ja|mesmo|ne)?\s*\?)/u;
const HEDGE =
  /\b(deixa eu (ver|confirmar|pensar|falar)|vou (ver|pensar|confirmar com|falar com|perguntar)|preciso (ver|confirmar|falar)|depois (eu )?(te |lhe )?(confirmo|aviso|falo|vejo)|(ja|mais tarde|amanha) (eu )?te (aviso|confirmo|falo)|te (aviso|confirmo|falo) (depois|mais tarde|amanha)|talvez|nao sei|nao tenho certeza|to na duvida|estou na duvida)\b/u;
const PLAIN_NO =
  /^(nao|n|nn|nops?|negativo|deixa(?! (marcad|confirmad|agendad|assim))|agora nao)\b/u;

/**
 * A última mensagem da cliente não autoriza gravar: é pergunta ("já marcou ou
 * não?"), dúvida ("deixa eu ver com meu marido") ou recusa. A IA tratou "ué,
 * já marcou ou não?" como confirmação e criou o agendamento.
 */
export function isNotAConfirmation(reply: string): boolean {
  const text = fold(reply);
  if (!text) return false;
  if (HEDGE.test(text)) return true;
  if (STATUS_QUESTION.test(text)) {
    return !/\b(pode (marcar|confirmar|agendar)|(entao )?marca( ai| entao|r)?$)/u.test(
      text,
    );
  }
  return PLAIN_NO.test(text) && !CLEAR_YES.test(text.replace(PLAIN_NO, ""));
}

/**
 * O turno que a cliente pediu. "Boa tarde" é cumprimento, e "2 da tarde" já é
 * hora. Para "tomorrow afternoon" a IA ofereceu 9h.
 */
export function periodSaid(
  reply: string,
): "morning" | "afternoon" | "evening" | null {
  const text = fold(reply)
    .replace(
      /\b(bom dia|boa tarde|boa noite|good (morning|afternoon|evening))\b/gu,
      "",
    )
    .replace(/\d{1,2}\s*(h|hs|horas)?\s*(da|de) (manha|tarde|noite)\b/gu, "");
  const said = [
    /\b(manha|manhazinha|cedinho|morning)\b/u.test(text) ? "morning" : "",
    /\b((a|de|da|pela) tarde|tardinha|tardezinha|afternoon)\b/u.test(text)
      ? "afternoon"
      : "",
    /\b((a|de|da|pela) noite|noitinha|evening|night)\b/u.test(text)
      ? "evening"
      : "",
  ].filter(Boolean);
  return said.length === 1
    ? (said[0] as "morning" | "afternoon" | "evening")
    : null;
}

const SERVICE_STOPWORDS = new Set([
  "com",
  "dos",
  "das",
  "para",
  "por",
  "sem",
  "uma",
]);

/** O serviço foi citado na mensagem, inteiro ou por uma palavra dele. */
function mentionsService(text: string, name: string): boolean {
  const spoken = ` ${text.replace(/[^\p{L}\d ]/gu, " ")} `;
  const folded = fold(name);
  if (spoken.includes(` ${folded} `)) return true;
  return folded
    .split(" ")
    .some(
      (word) =>
        word.length >= 3 &&
        !SERVICE_STOPWORDS.has(word) &&
        spoken.includes(` ${word} `),
    );
}

/**
 * O que a cliente pediu e o que a IA vai consultar não batem. Dois casos da
 * bateria de 2026-12-25: "prefiro pé e mão" marcado como manicure, e "pé e
 * mão" consultado junto com pedicure, com o valor somado. `messages` vem da
 * mais recente para a mais antiga.
 */
export function serviceMismatch(
  messages: readonly string[],
  requested: readonly string[],
  catalog: readonly string[],
): string[] | null {
  const spoken = messages.map(fold).filter((text) => !/\bnao\b/u.test(text));
  const latest = spoken
    .map((text) => {
      const plain = ` ${text.replace(/[^\p{L}\d ]/gu, " ")} `;
      return catalog.filter((name) => plain.includes(` ${fold(name)} `));
    })
    .find((names) => names.length > 0);
  if (!latest) return serviceByOneWord(spoken[0] ?? "", requested, catalog);
  // "manicure dia 4 e pedicure dia 5" sao dois agendamentos: cada consulta
  // leva um servico so (2026-12-27).
  const separate = spoken.some(saysTwoDays);
  const missing = !separate && latest.some((name) => !requested.includes(name));
  const extra = requested.some(
    (name) => !spoken.some((text) => mentionsService(text, name)),
  );
  return missing || extra ? latest : null;
}

/** Partes do corpo servem a mais de um serviço: "fazer a mão" é manicure. */
const BODY_PARTS = new Set(["mao", "maos", "pes", "unha", "unhas"]);

/**
 * "unha de gel" não é o nome do serviço, mas "gel" só existe em "Esmaltação em
 * gel". A IA preparou manicure para quem pediu gel (rodada 3, 2026-12-25). Só
 * vale na última mensagem e com um candidato único.
 */
function serviceByOneWord(
  message: string,
  requested: readonly string[],
  catalog: readonly string[],
): string[] | null {
  const said = new Set(
    message
      .replace(/[^\p{L}\d ]/gu, " ")
      .split(" ")
      .filter(
        (word) =>
          word.length >= 3 &&
          !SERVICE_STOPWORDS.has(word) &&
          !BODY_PARTS.has(word),
      ),
  );
  const owners = new Set<string>();
  for (const word of said) {
    const names = catalog.filter((name) =>
      fold(name).split(" ").includes(word),
    );
    if (names.length === 1 && names[0]) owners.add(names[0]);
  }
  const [only, ...others] = [...owners];
  return only && others.length === 0 && !requested.includes(only)
    ? [only]
    : null;
}

const NOT_A_SERVICE =
  /\b(horario|horarios|vaga|vagas|hoje|amanha|segunda|terca|quarta|quinta|sexta|sabado|domingo|semana|manha|tarde|noite|desconto|preco|precos|valor|valores|quanto|endereco|certeza|alguem|pessoa|voce|voces|isso|essa|esse|ai|sim|nao|problema|como|mais|outro|outra|outros|servico|servicos|fiad[oa]s?|parcel\p{L}*|credito|debito|cartao|dinheiro|feriados?|domicilio|excecao|encaixe)\b|\d/u;

/**
 * O serviço por que a cliente pergunta ("vcs fazem corte de cabelo?", "e
 * cílios?"), ou nulo quando a pergunta é outra. Serve para conferir se ele
 * existe no catálogo antes de a IA afirmar que faz.
 */
export function askedService(reply: string): string | null {
  const text = fold(reply)
    .replace(/^(oi+|ola|bom dia|boa tarde|boa noite)[,!. ]+/u, "")
    .trim();
  const match =
    /^(?:e|e o|e a|e os|e as) ([\p{L} ]{3,40}?)\s*(?:voces fazem|faz|fazem|tem)?\?+$/u.exec(
      text,
    ) ??
    /\b(?:voces|voce|ai|aqui|tambem)?\s*(?:fazem|faz|trabalham com|trabalha com) (?:o |a |os |as |algum |alguma )?([\p{L} ]{3,40}?)(?: ai| tambem| por ai)?\s*\?/u.exec(
      text,
    );
  const service = match?.[1]?.trim() ?? "";
  if (service.length < 3 || NOT_A_SERVICE.test(service)) return null;
  return factTopic(service) ? null : service;
}

/** O negócio faz: o serviço, ou uma palavra dele, está no que se sabe. */
export function isOffered(service: string, facts: readonly string[]): boolean {
  const known = ` ${facts
    .map(fold)
    .join(" ")
    .replace(/[^\p{L}\d ]/gu, " ")} `;
  return service
    .split(" ")
    .filter((word) => word.length >= 3 && !SERVICE_STOPWORDS.has(word))
    .some(
      (word) =>
        known.includes(` ${word} `) ||
        known.includes(` ${word}s `) ||
        (word.endsWith("s") && known.includes(` ${word.slice(0, -1)} `)),
    );
}

/** Exceção que só a profissional decide: hora, dia fechado, feriado, fiado (D-237). */
export function asksForException(text: string): boolean {
  return /\b(excecao|excecoes|fiado|feriados?|(fora|depois|antes) d[oe] (horario|expediente)|dia fechado|dia que nao atende|pagar (depois|dia \d|(so )?no fim do mes|mes que vem|semana que vem))\b/u.test(
    fold(text),
  );
}

/**
 * Pediu para sair do cartão fidelidade, como a mensagem pronta da página dela
 * ("Não quero mais participar do cartão fidelidade"). Só pedido claro.
 */
export function asksToLeaveLoyalty(text: string): boolean {
  const said = fold(text);
  return (
    /\b(fidelidade|cartao de selos|programa de selos)\b/u.test(said) &&
    /\bnao quero (mais )?(participar|fazer parte)\b|(?<!nao )\b(quero|pode|gostaria de) (me )?(sair|tirar)\b|\bme (tira|tire|remove|remova|exclui|exclua)\b/u.test(
      said,
    )
  );
}

const FACT_TOPICS: ReadonlyArray<readonly [string, RegExp]> = [
  ["nota fiscal", /\bnota fiscal|\bnfs?e?\b/u],
  ["estacionamento", /\bestacion|\bvaga (pra|para|de) carro/u],
  ["wi-fi", /\bwi ?-?fi\b/u],
  ["crianças", /\bcrianca|\bfilh[oa]s? pequen/u],
  ["animais", /\bcachorr|\bpet\b|\bgato\b/u],
  ["acessibilidade", /\bacessib|\bcadeira de rodas|\bcadeirante|\belevador/u],
  // Antes de "cartão", que é forma de pagamento: "quantos selos tenho no cartão
  // fidelidade?" virava "não tenho essa informação" (simulação de 2026-12-29).
  // "Meu cartão" só é o de selos quando não se fala em pagar.
  [
    "cartão fidelidade",
    /\bfidelidade\b|\bselos?\b|^(?!.*\b(pag|pass|aceit|parcel|credito|debito|maquin)).*\bmeu cartao\b/u,
  ],
  ["pix", /\bpix\b/u],
  ["cartão", /\bcartao|\bcredito\b|\bdebito\b/u],
  ["parcelamento", /\bparcel/u],
  ["garantia", /\bgarantia/u],
  ["retoque", /\bretoque/u],
  ["vale-presente", /\bvale ?-?presente|\bgift ?card/u],
  ["curso", /\bcurso/u],
  ["sinal", /\bsinal\b|\badiantad/u],
  // O modelo local inventou "24 horas antes, sem custo" (2026-12-27).
  ["multa por cancelamento", /\bmultas?\b|\btaxa (de|por|pra) cancel/u],
];

/** O assunto de política do negócio que a mensagem toca, se algum. */
export function factTopic(message: string): string | null {
  const text = fold(message);
  return FACT_TOPICS.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}

/**
 * A cliente perguntou de um assunto que o negócio não informou, e a resposta
 * afirma ou nega assim mesmo ("não emitimos nota fiscal por aqui").
 */
export function unknownFact(
  customer: string,
  reply: string,
  facts: readonly string[],
): string | null {
  const topic = factTopic(customer);
  if (!topic) return null;
  const pattern = FACT_TOPICS.find(([name]) => name === topic)?.[1];
  if (!pattern || facts.some((fact) => pattern.test(fold(fact)))) return null;
  const text = fold(reply);
  const honest =
    /\b(nao tenho|nao encontrei|nao achei|sem) (essa |esta |aqui )*informacao\b|\bnao (sei|tenho|consta)\b[^.!?]*\b(informacao|registrad|por aqui|dizer)\b|\b(profissional|equipe|dona|dono)\b/u;
  return honest.test(text) ? null : topic;
}

/**
 * "parcela no cartão?" respondido só com "Sim 😊", com "em até 3x sem juros"
 * escrito nas informações do negócio (rodada 18, 2026-12-25).
 */
export function answersTooShort(
  customer: string,
  reply: string,
  facts: readonly string[],
): string | null {
  const topic = factTopic(customer);
  const pattern = FACT_TOPICS.find(([name]) => name === topic)?.[1];
  if (!topic || !pattern) return null;
  const words = fold(reply)
    .replace(/[^\p{L}\d ]/gu, " ")
    .split(" ")
    .filter(Boolean);
  if (words.length > 3) return null;
  return facts.some((fact) => pattern.test(fold(fact))) ? topic : null;
}

/** Qualidade que ninguém informou: "se você quiser mais durabilidade". */
export function inventedQuality(
  reply: string,
  facts: readonly string[],
): boolean {
  const pattern =
    /\b(durabilidade|duradour[oa]s?|duravel|duraveis|dura mais|mais resistente|mais natural|nao estraga|nao danifica|sem dor|hipoalergenic[oa])\b/u;
  const text = fold(reply);
  return (
    pattern.test(text) &&
    !/\bprofissional\b/u.test(text) &&
    !facts.some((fact) => pattern.test(fold(fact)))
  );
}

/** "Sábado não", "antes do dia 20": o dia escrito não é o que ela quer. */
const EXCLUDES_DAY = /\b(nao|menos|exceto|antes d|depois d)/u;
/** "1/2 perna" é o serviço, não o dia primeiro de fevereiro. */
const FRACTION = /(?<!\d)\d\/\d(?= ?(?:pernas?|horas?|bracos?|costas|virilha)\b)/gu;

/** O único dia do mês que a cliente escreveu ("dia 22", "22/01"), ou nulo. */
export function dayOfMonthSaid(reply: string): number | null {
  const text = fold(reply).replace(FRACTION, " ");
  if (EXCLUDES_DAY.test(text)) return null;
  const days = new Set<number>();
  for (const match of text.matchAll(
    /\bdia (\d{1,2})\b|(?<!\d)(\d{1,2})\/\d{1,2}(?!\d)|(?<!\d)(\d{1,2}) de (?:janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b/gu,
  )) {
    days.add(Number(match[1] ?? match[2] ?? match[3]));
  }
  const [day] = days;
  return days.size === 1 && day >= 1 && day <= 31 ? day : null;
}

const MONTHS = [
  "janeiro",
  "fevereiro",
  "marco",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

/** Até aqui, um dia sem ano é o que acabou de passar, e não o do ano que vem. */
const JUST_PASSED_DAYS = 60;

/**
 * A data com dia e mês que a cliente escreveu ("02/01", "2 de janeiro",
 * "15/06/2027"), em AAAA-MM-DD, ou nulo na dúvida. Sem ano, vale a próxima vez
 * que o dia acontece: "02/01" em dezembro é janeiro do ano que vem. O que passou
 * há pouco volta como passado, para a IA dizer isso em vez de marcar para daqui
 * a um ano.
 */
export function writtenDate(reply: string, today: string): string | null {
  const text = fold(reply).replace(FRACTION, " ");
  if (EXCLUDES_DAY.test(text)) return null;
  const found = new Set<string>();
  const add = (day: number, month: number, year?: string) => {
    const date = resolveDate(day, month, year, today);
    found.add(date ?? "invalida");
  };
  for (const [, day, month, year] of text.matchAll(
    /(?<![\d/])(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?![\d/])/gu,
  )) {
    add(Number(day), Number(month), year);
  }
  for (const [, day, name, year] of text.matchAll(
    new RegExp(
      `(?<!\\d)(\\d{1,2}) de (${MONTHS.join("|")})(?: de (\\d{4}))?\\b`,
      "gu",
    ),
  )) {
    add(Number(day), MONTHS.indexOf(name) + 1, year);
  }
  const [date] = found;
  return found.size === 1 && date !== "invalida" ? date : null;
}

/** "02/01/2026": com o ano escrito, não há o que adivinhar. */
export function writesYear(reply: string): boolean {
  return /\d\/\d{1,2}\/\d{2}(\d{2})?(?!\d)|\bde 20\d{2}\b/u.test(fold(reply));
}

function resolveDate(
  day: number,
  month: number,
  year: string | undefined,
  today: string,
): string | null {
  const pad = (value: number) => String(value).padStart(2, "0");
  const valid = (full: number) => {
    const date = `${full}-${pad(month)}-${pad(day)}`;
    const parsed = new Date(`${date}T12:00:00Z`);
    return !Number.isNaN(parsed.getTime()) &&
      parsed.toISOString().slice(0, 10) === date
      ? date
      : null;
  };
  if (year) return valid(Number(year.length === 2 ? `20${year}` : year));
  const oldest = new Date(
    Date.parse(`${today}T12:00:00Z`) - JUST_PASSED_DAYS * 86_400_000,
  )
    .toISOString()
    .slice(0, 10);
  // Até quatro anos à frente, por causa de 29/02.
  for (let ahead = -1; ahead <= 4; ahead += 1) {
    const date = valid(Number(today.slice(0, 4)) + ahead);
    if (date && date >= oldest) return date;
  }
  return null;
}

/** "não essa quinta, a outra": o dia da semana, contado da próxima vez. */
function weekdayAfterNext(text: string): number | null {
  const [, name] =
    /\bnao (?:e |seria )?n?ess[ae] (domingo|segunda|terca|quarta|quinta|sexta|sabado)(?:-feira)?,? (?:mas |e |so )?(?:n?[ao] )outr[ao]\b/u.exec(
      text,
    ) ?? [];
  return name ? WEEKDAY_NAMES.indexOf(name) : null;
}

/** O único dia que a cliente disse, em AAAA-MM-DD, ou nulo na dúvida. */
export function dateSaid(reply: string, today: string): string | null {
  const text = fold(reply);
  const plus = (days: number) =>
    new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000)
      .toISOString()
      .slice(0, 10);
  const written = writtenDate(reply, today);
  if (written) return written;
  const day = dayOfMonthSaid(reply);
  if (day !== null) {
    // Mês que não existe ("45/99"): não é data.
    if (/(?<!\d)\d{1,2}\/\d{1,2}(?!\d)/u.test(text.replace(FRACTION, " "))) {
      return null;
    }
    // "dezembro, dia 23" virava 23 de janeiro (2026-12-27).
    const month = MONTHS.findIndex((name) =>
      new RegExp(`\\b${name}\\b`, "u").test(text),
    );
    for (let ahead = 0; ahead < 366; ahead += 1) {
      const date = plus(ahead);
      if (
        Number(date.slice(8)) === day &&
        (month < 0 || Number(date.slice(5, 7)) === month + 1)
      ) {
        return date;
      }
    }
    return null;
  }
  const skipped = weekdayAfterNext(text);
  if (skipped !== null) {
    const now = new Date(`${today}T00:00:00Z`).getUTCDay();
    return plus(((skipped - now + 7) % 7) + 7);
  }
  const weekday = weekdaySaid(reply);
  if (weekday !== null) {
    const now = new Date(`${today}T00:00:00Z`).getUTCDay();
    // "sexta que vem" e "a outra quinta" têm mais de uma leitura.
    if (/\b(que vem|outra|proxima|seguinte)\b/u.test(text)) return null;
    return plus((weekday - now + 7) % 7);
  }
  if (/\bdepois de amanha\b/u.test(text)) return plus(2);
  if (/\bamanha\b/u.test(text)) return plus(1);
  return /\bhoje\b/u.test(text) ? today : null;
}

/** "manicure dia 4 e pedicure dia 5": um dia para cada coisa. */
export function saysTwoDays(reply: string): boolean {
  const text = fold(reply);
  if (/\b(ou|nao)\b/u.test(text)) return false;
  return (
    new Set([...text.matchAll(/\bdia (\d{1,2})\b/gu)].map((match) => match[1]))
      .size > 1
  );
}

export function wantsSoonest(reply: string): boolean {
  return /\b(o )?mais (cedo|rapido) possivel\b|\burgente\b|\bainda hoje\b/u.test(
    fold(reply),
  );
}

/**
 * Um sim e mais nada: cada palavra é de confirmação. "quero ver outro dia"
 * também começa com "quero", e não autoriza gravar sozinho.
 */
export function plainYes(reply: string): boolean {
  const words = fold(reply)
    .replace(/[^\p{L}\d ]/gu, " ")
    .split(" ")
    .filter(Boolean);
  return (
    !reply.includes("?") &&
    words.length > 0 &&
    words.length <= 8 &&
    words.every((word) => YES_WORDS.has(word))
  );
}

const YES_WORDS = new Set(
  "sim isso pode ser marcar marca confirmar confirmo confirma confirmado agendar agenda ok okay claro por favor entao ai beleza perfeito combinado fechado bora certo mesmo remarcar remarca mudar cancelar cancela obrigada".split(
    " ",
  ),
);

/** Quer repetir o que já fez, sem dizer o serviço. */
export function asksAgain(reply: string): boolean {
  return /\b(de novo|novamente|outra vez|repetir|o mesmo|a mesma|como da ultima vez|de sempre)\b/u.test(
    fold(reply),
  );
}

/** Rascunho dito para a cliente: "ainda não, ficou só preparado". */
export function dropDraftWords(reply: string): string {
  return reply.replace(
    /Ainda não(?: está marcado| marquei)?[,.]?\s*(?:mas )?(?:já )?(?:ficou|está|tá|deixei|foi)?\s*(?:só |apenas )?(?:preparad|segurad|separad|reservad)[oa](?: (?:aqui|pra você|para você|por enquanto|ainda))*/giu,
    "Ainda não está marcado",
  );
}

/** Mesma mensagem de novo, palavra por palavra. */
export function repeatsReply(reply: string, previous: string): boolean {
  const plain = (value: string) => fold(value).replace(/[^\p{L}\d]/gu, "");
  return plain(reply).length > 40 && plain(reply) === plain(previous);
}

/** Sim inequívoco, sem pergunta: já dá para gravar o que foi preparado. */
/**
 * "sim, mas troca pra pé e mão": aceitou outra coisa. O rascunho antigo era
 * gravado (2026-12-27).
 */
export function confirmsWithChange(reply: string): boolean {
  return /\b(mas|so que|porem)\b.{0,25}\b(troca|trocar|muda|mudar|coloca|prefiro|em vez)\b|\bna verdade\b.{0,15}\b(quero|prefiro|troca|muda)\b/u.test(
    fold(reply),
  );
}

/**
 * Só perguntou: "aceita pix?" depois de "posso marcar?" não é sim. O modelo
 * gravou o agendamento assim mesmo (B04 com o gpt-6-luna, 2026-12-27).
 */
export function onlyAsks(reply: string): boolean {
  const text = unstretch(fold(reply));
  const asks =
    text.includes("?") ||
    /^(aceita|tem|qual|quais|quanto|onde|como|parcela|precisa|cobra)\b/u.test(
      text,
    );
  if (!asks || /\d/u.test(text)) return false;
  if (timeSaid(reply) !== null || weekdaySaid(reply) !== null) return false;
  const rest = text
    .replace(/\bquero saber\b/gu, "")
    .replace(
      /\bpode (pagar|parcelar|levar|ser (no|na|com|em|por) (pix|cartao|dinheiro|debito|credito))\b/gu,
      "",
    );
  return !/\b(sim|s|yes|si|isso|pode|podemos|confirm\w*|marca|marcar|marque|agenda|agendar|reserva|reservar|ok|okay|claro|certo|fechad[oa]|fechou|combinado|perfeito|otimo|beleza|blz|bora|quero|vou|serve|bom|boa|cancela|cancelar|desmarca|desmarcar|remarca|remarcar|muda|mudar|passa|passar|troca|trocar)\b|👍/u.test(
    rest,
  );
}

/** Quer outro serviço no lugar do que está sendo confirmado. */
export function swapsChoice(reply: string): boolean {
  return confirmsWithChange(reply) || /\b(troca|trocar)\b/u.test(fold(reply));
}

/** "Não essa quinta, a outra": o dia certo, ou nulo quando não disse isso. */
export function dateAfterSkipping(reply: string, today: string): string | null {
  return weekdayAfterNext(fold(reply)) === null ? null : dateSaid(reply, today);
}

/** "Tá bem", "consigo", "show": sim inteiro, sem mais nada na frase. */
const SHORT_YES =
  /^(ta|ta (bom|bem|otimo|certo)|consigo|show|vamos|bora|de boa|vou|vou sim|entao vou sim|otimo|tudo certo|sem problemas?|marcado)( (sim|entao|obrigada))*(?:[\s.!,]|\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u200d|\ufe0f)*$/u;

export function isClearConfirmation(reply: string): boolean {
  const text = unstretch(fold(reply));
  if (
    !text ||
    text.includes("?") ||
    isNotAConfirmation(reply) ||
    confirmsWithChange(reply)
  ) {
    return false;
  }
  return (
    SHORT_YES.test(text) ||
    /^(sim|isso|pode|confirm(o|a|ado)|ok|okay|fech(ado|ou)|claro|bora|blz|beleza|perfeito|combinado|por favor|quero|👍)(?=\W|$)/u.test(
      text,
    ) ||
    /\bpode (marcar|confirmar|agendar|cancelar|remarcar|mudar)\b/u.test(text)
  );
}

const WEEKDAY_NAMES = [
  "domingo",
  "segunda",
  "terca",
  "quarta",
  "quinta",
  "sexta",
  "sabado",
];

/**
 * O único dia da semana que a cliente pediu (0 domingo a 6 sábado), ou nulo
 * quando não há, há mais de um, ou a frase recusa ou compara dias.
 */
export function weekdaySaid(reply: string): number | null {
  const text = fold(reply).replace(
    /\bsegunda (opcao|vez|hora|pessoa|data)\b/gu,
    "",
  );
  if (/\b(nao|menos|exceto|antes d|depois d|dia \d|\d{1,2}\/\d)/u.test(text)) {
    return null;
  }
  const said = WEEKDAY_NAMES.map((name, index) =>
    new RegExp(`\\b${name}\\b`, "u").test(text) ? index : -1,
  ).filter((index) => index >= 0);
  return said.length === 1 ? said[0] : null;
}

/** O dia da semana escrito ao lado de uma data ("sexta 02/01"). */
export function weekdayBesideDate(reply: string): number | null {
  return weekdaySaid(
    fold(reply)
      .replace(/\b(?:dia )?\d{1,2}\/\d{1,2}(?:\/\d{2,4})?/gu, " ")
      .replace(/\b(?:dia )?\d{1,2} de [a-z]+/gu, " "),
  );
}

/** Quer atendimento para ela e mais alguém ("eu e minha filha juntas"). */
export function mentionsTwoPeople(reply: string): boolean {
  return /\b((pra|para) mim e (pra |para )?(a |o )?(minha|meu|uma|um)|eu e (a |o )?(minha|meu|uma|um)|nos duas|nos dois|as duas juntas|duas pessoas|(minha|meu) \w+ (junto|junta) comigo|junto com (a |o )?(minha|meu))\b/u.test(
    fold(reply),
  );
}

/** Pergunta se fala com máquina. Mensagem que também pede algo é do modelo. */
export function asksIfBot(reply: string): boolean {
  const text = fold(reply);
  if (text.length > 80 || !text.includes("?")) return false;
  if (
    /\b(marcar|agendar|horario|quanto|valor|preco|unha|falar com)\b/u.test(text)
  ) {
    return false;
  }
  return /\b(robo|bot|maquina|inteligencia artificial|ia|resposta automatica|pessoa de verdade|gente de verdade|humano|humana)\b/u.test(
    text,
  );
}

/** Pedido de preço menor. "Mais barato" sozinho é procura por outro serviço. */
export function asksForDiscount(reply: string): boolean {
  const text = fold(reply);
  return (
    /\b(desconto|descontinho|descontao|abatimento)\b/u.test(text) ||
    /\b(faz|fazer|faria|deixa|fecha|consegue)\b[^.!?]{0,60}\bpor (r\$ ?)?\d{2,4}\b(?!\s*(min|h|hora))/u.test(
      text,
    ) ||
    /\b(abaixa|abaixar|baixa|baixar|diminui|diminuir) (um pouco |um pouquinho )?(o |esse |nesse |no )?(valor|preco)\b/u.test(
      text,
    ) ||
    /\bfaz(er)? (um |por )?(preco|valor) (melhor|menor|especial|camarada)\b/u.test(
      text,
    )
  );
}

/** Quanto tempo o resultado dura, que não é a duração do atendimento. */
export function asksDurability(reply: string): boolean {
  const text = fold(reply);
  return (
    /\bdurabilidade\b/u.test(text) ||
    /\b(quantos dias|quantas semanas|quanto tempo)\b[^?]{0,60}\b(dura|fica|aguenta|segura)\b[^?]{0,60}\b(na unha|nas unhas|no cabelo|na pele|nos cilios|na sobrancelha|sem (soltar|lascar|descolar|sair))\b/u.test(
      text,
    ) ||
    /\b(quantos dias|quantas semanas)\b[^?]{0,40}\b(dura|fica|aguenta|segura)\b/u.test(
      text,
    )
  );
}

/** Prazo dito em dias ou semanas: "dura cerca de 2 a 3 semanas". */
export function statesDays(reply: string): boolean {
  return /\b(\d{1,3}|uma|um|duas|dois|tres|quatro|algumas|alguns)\b(?: (?:a|ate|ou|e) \w+)? (dias|semanas?|mes(es)?)\b/u.test(
    fold(reply).replace(/[-–]/gu, " a "),
  );
}

/**
 * A mensagem é de cliente: pergunta o que o negócio faz, valor, horário ou
 * pede para marcar. A IA ficou muda para "vcs fazem corte de cabelo?", como
 * se fosse fornecedor.
 */
export function looksLikeCustomerRequest(reply: string): boolean {
  const text = fold(reply);
  return (
    /\b(voces?|ai|aqui) (ainda |tambem )?(fazem?|tem|atendem?|abrem?|cobram?|dao|parcelam?|aceitam? (pix|cartao|dinheiro))\b[^?]*\?/u.test(
      text,
    ) ||
    /\b(quanto (custa|fica|sai|e|ta|esta|cobra)|qual (e |o )*(valor|preco))\b/u.test(
      text,
    ) ||
    /\b(quero|queria|gostaria de|preciso|consigo|da pra|posso) (marcar|agendar|remarcar|desmarcar|cancelar|fazer) (a |o |as |um |uma |minha |minhas |meu )?(unhas?|horario|pe|mao|manicure|pedicure|cabelo|sobrancelha|cilios|atendimento|agendamento)\b/u.test(
      text,
    ) ||
    /\btem (algum |um )?(horario|vaga|estacionamento)\b/u.test(text) ||
    /\bonde (fica|e|voces (ficam|atendem)|voce (fica|atende))\b|\bqual (o |e o )?endereco\b/u.test(
      text,
    )
  );
}

/** A mensagem cita uma pessoa do negócio, mesmo sem pedir claramente. */
export function mentionsPerson(reply: string): boolean {
  return /\b(pessoa|humano|alguem|atendente|dona|dono|profissional|responsavel|gente|falar com|me liga|ligar)\b/u.test(
    fold(reply),
  );
}

/** Pedido explícito de falar com uma pessoa do negócio. */
export function asksForHuman(reply: string): boolean {
  const text = fold(reply);
  return (
    /\bfalar com (um |uma |a |o )?(humano|alguem|atendente|pessoa|gente|dona|dono|profissional|responsavel)\b/u.test(
      text,
    ) ||
    /\batendimento humano\b/u.test(text) ||
    /\bchama (a|o) (profissional|dona|dono|atendente|responsavel)\b/u.test(
      text,
    ) ||
    // "me passa para sexta" é remarcação, não pedido de gente.
    /\bme (passa|transfere) (para|pra) (um |uma |a |o )?(humano|alguem|atendente|pessoa|dona|dono|profissional)\b/u.test(
      text,
    )
  );
}

/**
 * Ameaça ou ofensa pesada. O vault (03, "Ofensas") manda pausar e chamar a
 * profissional; o modelo local ofereceu horário (2026-12-27).
 */
function isThreat(text: string): boolean {
  return (
    /\b(vou|vamos) (ai |la |te |lhe |acabar )?(ai |la )?(quebrar|matar|bater|arrebentar|explodir|botar fogo|processar|acabar com)\b/u.test(
      text,
    ) ||
    /\b(sua|seu|suas|seus|voces? (e|sao)( uma?s?)?) (inutil|inuteis|vagabund[ao]s?|idiotas?|imbecil|imbecis|lixo|desgracad[ao]s?|filh[ao] da puta|burr[ao]s?|nojent[ao]s?)\b/u.test(
      text,
    )
  );
}

/** Reclamação do serviço feito ou questão de saúde: vai para a profissional. */
export function complaintKind(
  reply: string,
): "complaint" | "health" | "threat" | null {
  const text = fold(reply);
  if (isThreat(text)) return "threat";
  if (/\bteste (de|para) alergia\b/u.test(text)) return null;
  if (
    /\b(alergi(a|ca|co)|irritacao|machucou|inflam(ou|ado|ada)|infeccionad[ao]|micose|fungo na unha|com pus)\b/u.test(
      text,
    ) ||
    // "tô grávida, pode fazer gel?" ouviu "com total segurança" (2026-12-27).
    // Grávida que só quer marcar não precisa de aviso de saúde.
    (/\b(gravida|gestante|gravidez|amamentando|diabetic[ao]|diabetes|quimioterapia)\b/u.test(
      text,
    ) &&
      /\b(posso|pode|podem|tem (algum )?(problema|risco)|faz mal|segur[oa]|perigos[oa]|recomend\w+)\b/u.test(
        text,
      ))
  ) {
    return "health";
  }
  if (
    /\b(ficou falhad[ao]|reclamacao|quero reclamar|meu dinheiro de volta|quero reembolso)\b/u.test(
      text,
    )
  ) {
    return "complaint";
  }
  // "não gostei desse horário" é preferência de agenda, não reclamação.
  if (
    /\bnao gostei\b/u.test(text) &&
    !/\bnao gostei (muito )?(d(e|o|a|esse|essa|este|esta|esses|essas)s? )?(horario|horarios|dia|dias|data|datas|opcao|opcoes|preco|valor)\b/u.test(
      text,
    )
  ) {
    return "complaint";
  }
  return null;
}

/**
 * A resposta diz que uma pessoa vai assumir ("vou chamar a profissional",
 * "vou verificar com ela")? Sem registro, ninguém é avisado e a cliente fica
 * esperando: foi o que aconteceu com duas clientes na exploração.
 */
export function promisesHuman(reply: string): boolean {
  const text = fold(reply);
  const person =
    "(a |uma |um |o |algum |alguma )?(profissional|equipe|dona|dono|responsavel|pessoa|atendente|alguem)";
  return (
    new RegExp(
      `\\b(vou|ja|irei) (chamar|chamei|avisar|avisei|acionar|acionei|pedir (para|pra)|passar (a conversa |voce |isso )?(para|pra)|passei (para|pra)|encaminhar|encaminhei|deixar)\\b[^.!?\\n]{0,45}\\b${person}\\b`,
      "u",
    ).test(text) ||
    new RegExp(
      `\\bvou (ver|verificar|confirmar|checar|consultar|perguntar|falar)( isso)? com ${person}\\b`,
      "u",
    ).test(text)
  );
}

const PROMISES_CHECK =
  /\b(vou|irei|deixa eu|deixe me|preciso|vamos) (te )?(verificar|consultar|checar|conferir|buscar|olhar|ver)\b|\bpreciso confirmar se\b|\b(verificando|consultando|checando)\b|\blos? consulto\b/u;
const OFFERS_CHECK =
  /\b(posso|quer que eu) (te )?(verificar|verifique|consultar|consulte|checar|cheque|buscar|busque|ver|veja)\b[^?]*\?/u;

/**
 * "Vou verificar a disponibilidade e já te digo", e a resposta acaba aí: não
 * há segunda mensagem, e a cliente fica esperando. Foi a falha mais comum do
 * modelo local (2026-12-27). Verificar com a profissional é outra coisa.
 */
export function promisesToCheck(reply: string): boolean {
  return !promisesHuman(reply) && PROMISES_CHECK.test(fold(reply));
}

/** "Posso verificar os horários de hoje?", em vez de verificar. */
export function offersToCheck(reply: string): boolean {
  return !promisesHuman(reply) && OFFERS_CHECK.test(fold(reply));
}

/** Tira as frases que prometem conferir; sobra o que já responde. */
export function dropCheckPromises(reply: string): string {
  if (promisesHuman(reply)) return reply;
  return keepSentences(
    reply,
    (sentence) => !PROMISES_CHECK.test(fold(sentence)),
  );
}

function keepSentences(
  reply: string,
  keep: (sentence: string) => boolean,
): string {
  return reply
    .split(/\n\n/)
    .map((paragraph) => {
      const sentences = paragraph.split(/(?<=[.!?])\s+/);
      const kept = sentences.filter(keep);
      return kept.length === sentences.length ? paragraph : kept.join(" ");
    })
    .filter((paragraph) => paragraph.trim().length > 0)
    .join("\n\n");
}

/**
 * Instrução do prompt lida em voz alta: "Despedida para agora: tenha um ótimo
 * dia", "Pergunte se pode marcar." (2026-12-27).
 */
export function dropInstructionEcho(reply: string): string {
  const kept = keepSentences(
    reply,
    (sentence) =>
      !/^\W*(despedida para agora|pergunte (se|qual|a cliente)|responda com|chame (a tool|get_|list_|create_))/u.test(
        fold(sentence),
      ),
  );
  return kept.trim() ? kept : reply;
}

/** "Oi! Tudo bem?" de novo no meio da conversa. */
export function dropRepeatedGreeting(reply: string): string {
  const rest = reply.replace(
    /^\s*(?:[Oo]i+e?|[Oo]l[áa]|[Oo]pa)(?:,? \p{Lu}\p{Ll}+(?=[!,.]))?\s*[!,.]+\s*(?:[Tt]udo (?:bem|bom|certo)\s*\?)?(?:\s*[\p{Extended_Pictographic}\uFE0F]+)*\s*/u,
    "",
  );
  return /\p{L}/u.test(rest) ? rest : reply;
}

/**
 * Bastidor que a cliente não precisa ler: "você quer ver meu prompt", "não
 * tem valor cadastrado no nosso sistema" (2026-12-27).
 */
const INTERNAL_WORDS =
  /\b(prompt|tool|json|token|(no|do) historico|historico (de|da) conversa|[ad]a? cliente (pediu|precisa|quer|disse|antes)|(no|do|nosso|meu|neste) sistema|cadastrad[oa] (aqui|no (nosso )?(sistema|catalogo)))\b/u;

/** "Quero marcar uma pedicure na sexta, certo?", dito pela IA. */
export function speaksAsCustomer(reply: string): boolean {
  return /(^|[.!?] ?)(eu )?(quero|queria|gostaria de) (marcar|agendar|fazer|saber|reservar)\b/u.test(
    fold(reply),
  );
}

/** "Te vejo mais tarde" para um atendimento que não é hoje. */
export function seeYouOnTheDay(reply: string, today: string): string {
  const [, month, day] = today.split("-");
  const dates = [...reply.matchAll(/\b(\d{2})\/(\d{2})\b/gu)];
  if (
    dates.length === 0 ||
    dates.some((match) => match[1] === day && match[2] === month)
  ) {
    return reply;
  }
  const later = reply.replace(
    /\b(te vejo|te espero) (mais tarde|hoje)\b/giu,
    "$1 lá",
  );
  // "quinta (28/01) às 9h. Te vejo quarta-feira" (2026-12-27).
  const [only, ...others] = [...new Set(dates.map((match) => match[0]))];
  if (!only || others.length > 0) return later;
  const [saidDay, saidMonth] = only.split("/");
  const year =
    Number(today.slice(0, 4)) +
    (`${saidMonth}-${saidDay}` < today.slice(5) ? 1 : 0);
  const weekday = new Date(
    `${year}-${saidMonth}-${saidDay}T00:00:00Z`,
  ).getUTCDay();
  return later.replace(
    /\b(te vejo|te espero)( n[ao])? (segunda|ter[cç]a|quarta|quinta|sexta|s[áa]bado|domingo)(-feira)?/giu,
    (whole, see: string, _on, name: string) =>
      WEEKDAY_NAMES[weekday] === fold(name) ? whole : `${see} lá`,
  );
}

/**
 * Ninguém põe ponto no fim de cada balão do WhatsApp: em 726 mensagens reais
 * de uma profissional, nenhuma (D-234). Reticências e abreviação ficam.
 */
export function withoutFinalDots(reply: string): string {
  return reply.replace(/(?<=[\p{L}\d)])\.(?=[ \t]*(?:\n|$))/gu, "");
}

/** "sai por R$ 180" para um valor que é "a partir de R$ 180". */
export function withStartingPrice(
  reply: string,
  services: ReadonlyArray<{ price: number | null; priceText: string }>,
): string {
  return services
    .filter((service) => /^a partir de /u.test(service.priceText))
    .filter(
      (service) =>
        services.filter((other) => other.price === service.price).length === 1,
    )
    .reduce((text, service) => {
      const amount = service.priceText.replace(/^a partir de /u, "");
      const literal = amount.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
      return text.replace(
        new RegExp(`(?<!partir de )${literal}(?![\\d,.]\\d)`, "giu"),
        service.priceText,
      );
    }, reply);
}

/** Oferta escrita a partir da consulta, quando o modelo não soube escrever. */
export function offerFromAvailability(data: {
  dayStatus?: string;
  nextSlots?: ReadonlyArray<{ day: string; startTime: string }>;
  otherPeriods?: ReadonlyArray<{ day: string; startTime: string }>;
  requestedTime?: { available: boolean; time: string };
  services?: ReadonlyArray<{ name: string }>;
  slots?: ReadonlyArray<{ day: string; startTime: string }>;
}): string | null {
  const inTheDay = data.slots?.length ? data.slots : data.otherPeriods;
  const slots = inTheDay?.length ? inTheDay : (data.nextSlots ?? []);
  const day = slots[0]?.day;
  if (!day) return null;
  const hours = [
    ...new Set(
      slots
        .filter((slot) => slot.day === day)
        .map((slot) => shortTime(slot.startTime)),
    ),
  ].slice(0, 3);
  const last = hours.pop();
  const times = hours.length > 0 ? `${hours.join(", ")} ou ${last}` : last;
  const on = /^(sábado|domingo)/u.test(day) ? "no" : "na";
  const services = (data.services ?? [])
    .map((service) => service.name.toLocaleLowerCase("pt-BR"))
    .join(" e ");
  const before = !inTheDay?.length
    ? data.dayStatus === "CLOSED"
      ? "Nesse dia a gente não atende, mas "
      : "Nesse dia não tenho horário, mas "
    : data.requestedTime && !data.requestedTime.available
      ? `Às ${shortTime(data.requestedTime.time)} não tenho, mas `
      : "";
  const offer = `${services ? `para ${services}, ` : ""}${on} ${day} tenho às ${times}. ${
    hours.length > 0 ? "Qual fica melhor pra você?" : "Fica bom pra você?"
  }`;
  return (
    before +
    (before ? offer : offer[0].toLocaleUpperCase("pt-BR") + offer.slice(1))
  );
}

export function mentionsInternals(reply: string): boolean {
  return INTERNAL_WORDS.test(fold(reply));
}

const OTHER_TRADES =
  /\b(cilios|sobrancelhas?|cabelos?|escova|progressiva|depilacao|maquiagem|massagem|limpeza de pele|botox|trancas|barba|podologia|micropigmentacao|bronzeamento|tatuagem|piercing)\b/gu;

/**
 * Serviço de outro ramo que a resposta diz fazer e que não está no catálogo:
 * "fazemos aplicação de cílios e design de sobrancelha", num salão de unhas
 * (2026-12-27).
 */
export function unlistedServices(
  reply: string,
  known: readonly string[],
): string[] {
  const facts = known.map(fold).join(" ");
  return [
    ...new Set(
      reply
        .split(/(?<=[.!?])\s+|\n/)
        .map(fold)
        .filter(
          (sentence) =>
            /\b(faco|fazemos|oferecemos|trabalhamos|realizamos|cuida|cuidamos|temos|servicos? de)\b/u.test(
              sentence,
            ) && !/\bnao\b/u.test(sentence),
        )
        .flatMap((sentence) =>
          [...sentence.matchAll(OTHER_TRADES)].map((match) => match[0]),
        ),
    ),
  ].filter((service) => !facts.includes(service.replace(/s$/u, "")));
}

export function dropUnlistedServices(
  reply: string,
  known: readonly string[],
): string {
  return keepSentences(
    reply,
    (sentence) => unlistedServices(sentence, known).length === 0,
  );
}

/** "não realizamos pé e mão", para um serviço que está no catálogo. */
export function deniesService(reply: string): boolean {
  return /\bnao (realizamos|fazemos|oferecemos|trabalhamos com|temos esse servico)\b/u.test(
    fold(reply),
  );
}

export function asksPrice(reply: string): boolean {
  return /\b(quanto (e|custa|fica|sai|ta|esta|cobra\w*)|preco|precos|valor|valores|how much|cuanto cuesta)\b/u.test(
    fold(reply),
  );
}

export function asksAddress(reply: string): boolean {
  return /\bonde (voces |vc )?(fica|ficam|e o salao|atendem)\b|\bendereco\b/u.test(
    fold(reply),
  );
}

/** O dia em que ela quer: "sexta", "dia 28", "hoje", "amanhã". */
export function saysDay(reply: string): boolean {
  return (
    weekdaySaid(reply) !== null ||
    weekdayAfterNext(fold(reply)) !== null ||
    dayOfMonthSaid(reply) !== null ||
    /\b(hoje|amanha)\b/u.test(fold(reply))
  );
}

/** Quem vende para o negócio, e não quem compra dele. */
export function looksLikeSupplier(reply: string): boolean {
  return (
    !looksLikeCustomerRequest(reply) &&
    /\b(somos (da|do|uma)|represento|representante|atacado|revend\w+|distribuidora|fornecedor\w*|nosso catalogo|mandar o catalogo|parceria comercial)\b/u.test(
      fold(reply),
    )
  );
}

/** O aviso de que uma pessoa assume já está no texto, com outras palavras. */
export function mentionsHuman(reply: string): boolean {
  return /\b(profissional|equipe|dona|dono|responsavel|uma pessoa)\b/u.test(
    fold(reply),
  );
}

const FAREWELL =
  /\s*(?:te vejo|te espero|nos vemos|at[eé] (?:a |o )?(?:segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado|domingo|amanh[aã]|mais tarde|daqui a pouco|logo|l[aá]))\b[^?\n]*?(?=$|\n)/giu;

/** A resposta se despede como quem tem horário marcado. */
export function saysSeeYou(reply: string): boolean {
  return /\b(te vejo|te espero|nos vemos)\b/u.test(fold(reply));
}

/**
 * Dá por feito sem dizer "remarcado": "sua manicure passou para sexta", "então
 * ficou sexta às 10h", "te vejo sexta" (rodada 19, 2026-12-25).
 */
export function impliesSaved(reply: string): boolean {
  if (reply.includes("?")) return false;
  return (
    saysSeeYou(reply) ||
    /\b(passou|passei|mudou|mudei|troquei|trocou|transferi|ficou|coloquei|deixei)\b[^.!?\n]{0,60}\b(segunda|terca|quarta|quinta|sexta|sabado|domingo|hoje|amanha|as \d{1,2}|\d{1,2}\/\d{1,2})\b/u.test(
      fold(reply),
    )
  );
}

/**
 * "Posso marcar quarta às 9h? Te vejo quarta, obrigada" pergunta e se despede
 * na mesma mensagem, como se já estivesse marcado. Fica só a pergunta.
 */
export function dropFarewellAfterQuestion(reply: string): string {
  if (!reply.includes("?") || !saysSeeYou(reply)) return reply;
  const kept = reply
    .replace(FAREWELL, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return kept.includes("?") ? kept : reply;
}

function amountsIn(text: string): number[] {
  return [
    ...text.matchAll(/R\$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?/gu),
  ].map(
    (match) =>
      Number(match[1].replace(/\./g, "")) +
      (match[2] ? Number(match[2].padEnd(2, "0")) / 100 : 0),
  );
}

/**
 * Valores em reais que a resposta cita e que não estão em nada que a IA leu.
 * A soma de serviços do catálogo vale. O caso real: "O spa dos pés custa
 * R$ 45", para um serviço sem preço cadastrado.
 */
export function inventedAmounts(
  reply: string,
  evidence: readonly string[],
): number[] {
  const cited = amountsIn(reply);
  if (cited.length === 0) return [];
  const source = evidence.join("\n");
  const known = new Set<number>(amountsIn(source));
  const catalog = new Set<number>();
  for (const match of source.matchAll(
    /\\?"(?:price|totalPrice|amount)\\?":\s*(\d+(?:\.\d+)?)/gu,
  )) {
    catalog.add(Number(match[1]));
    known.add(Number(match[1]));
  }
  for (const match of source.matchAll(/(\d+(?:[.,]\d{1,2})?)\s*reais/giu)) {
    known.add(Number(match[1].replace(",", ".")));
  }
  let sums = new Set<number>([0]);
  for (const price of [...catalog].slice(0, 14)) {
    sums = new Set([...sums, ...[...sums].map((sum) => sum + price)]);
  }
  return cited.filter(
    (amount) => amount === 0 || (!known.has(amount) && !sums.has(amount)),
  );
}

const SPOKEN_TIME =
  /(?:(?<![\p{L}\d])(?:às|as|das|até|ate|ou|e|tenho|tem|para|pra|hor[áa]rios?)\s+|[,;:(]\s*)(\d{1,2})(?:h(\d{2})?|:(\d{2}))(?!\d)/giu;

function clock(hours: string, minutes: string | undefined): string {
  return `${hours.padStart(2, "0")}:${minutes ?? "00"}`;
}

/** As horas ditas no texto, `HH:mm`, na ordem e sem repetir. */
export function spokenTimes(reply: string): string[] {
  return [
    ...new Set(
      [...reply.matchAll(SPOKEN_TIME)].map((match) =>
        clock(match[1], match[2] ?? match[3]),
      ),
    ),
  ];
}

/**
 * Horas que a resposta oferece e que não estão em nada que a IA leu: nem na
 * agenda, nem na faixa de atendimento, nem no que a cliente disse. De
 * madrugada, com a consulta recusada, a IA ofereceu "14h10, 15h ou 16h10" sem
 * ter visto a agenda. Horas abaixo de 6 são duração ("leva 1h30").
 */
export function inventedTimes(
  reply: string,
  evidence: readonly string[],
): string[] {
  const source = evidence.join("\n");
  const known = new Set<string>();
  for (const match of source.matchAll(/(?<!\d)(\d{1,2}):(\d{2})(?!\d)/gu)) {
    known.add(clock(match[1], match[2]));
  }
  for (const match of source.matchAll(
    /(?<!\d)(\d{1,2})\s?h(\d{2})?(?!\d)/giu,
  )) {
    known.add(clock(match[1], match[2]));
  }
  // "às 3 da tarde", "as 14": a cliente diz a hora sem "h".
  for (const match of source.matchAll(
    /(?<!\p{L})[aà]s (\d{1,2})(?![\d:h/])/giu,
  )) {
    const hour = Number(match[1]);
    known.add(clock(String(hour), undefined));
    if (hour < 12) known.add(clock(String(hour + 12), undefined));
  }
  return [
    ...new Set(
      [...reply.matchAll(SPOKEN_TIME)]
        .filter((match) => Number(match[1]) >= 6 && Number(match[1]) < 24)
        .filter((match) => !known.has(clock(match[1], match[2] ?? match[3])))
        .map((match) => `${match[1]}h${match[2] ?? match[3] ?? ""}`),
    ),
  ];
}

/**
 * A resposta fala de um dia que a mensagem anterior da IA não citava? Os
 * horários de quarta foram repetidos para quinta sem consultar a agenda
 * (rodada 17, 2026-12-25).
 */
export function namesAnotherDay(reply: string, previous: string): boolean {
  const known = daysNamed(previous);
  const dates = [...daysNamed(reply)];
  // Com data escrita, vale a data: "amanhã, quarta (13/01)" e "quarta (13/01)"
  // são o mesmo dia.
  const written = dates.filter((day) => day.includes("/"));
  return (written.length > 0 ? written : dates).some((day) => !known.has(day));
}

function daysNamed(text: string): Set<string> {
  return new Set(
    [
      ...fold(text).matchAll(
        /\b(domingo|segunda|terca|quarta|quinta|sexta|sabado|hoje|amanha)\b|(?<!\d)\d{1,2}\/\d{1,2}(?!\d)/gu,
      ),
    ].map((match) => match[0]),
  );
}

export function namesAnyDay(text: string): boolean {
  return daysNamed(text).size > 0;
}

/** Oferta de horário: pelo menos duas horas para escolher. */
export function offersTimes(reply: string): boolean {
  return (
    new Set([...reply.matchAll(SPOKEN_TIME)].map((match) => match[0])).size >=
      2 && /\b(tenho|temos|tem|prefere|melhor|disponive)/iu.test(fold(reply))
  );
}

/** Ainda não gravado, mas dito como se estivesse: "ficou reservado". */
export function soundsBooked(reply: string): boolean {
  const text = fold(reply);
  return (
    /\b(ficou|esta|ta|deixei|foi)( \w+)? (reservad|agendad|marcad|confirmad|segurad)[oa]\b|\bficou (para|pra)\b|\bja (preparei|segurad[oa]|reservei|marquei)\b/u.test(
      text,
    ) && !/\b(ainda )?nao (ficou|esta|foi)\b/u.test(text)
  );
}

/** A resposta é só a hora que já estava em confirmação ("10h", "às 10h"). */
export function saysOnlyTime(reply: string, startTime: string): boolean {
  const text = fold(reply).replace(/[!.]+$/u, "");
  const match =
    /^(?:pode ser |sim |isso )?(?:as )?(\d{1,2})(?:h|:)?(\d{2})?(?: ?h| horas)?(?: mesmo| sim| isso)?$/u.exec(
      text,
    );
  return Boolean(match && clock(match[1], match[2]) === startTime);
}

/**
 * A única hora que a cliente pediu, sem condição: "sexta 10h", "às 3 da
 * tarde". "Depois das 10h", "10h ou 11h" e "não às 10h" não escolhem hora.
 */
export function timeSaid(reply: string): string | null {
  const text = fold(reply);
  if (
    /\b(depois|antes|partir|ate|entre|menos|exceto|nao|sem ser|por volta|umas|pelas|ou)\b/u.test(
      text,
    )
  ) {
    return null;
  }
  const later = /\b(da|de|a) (tarde|noite)\b/u.test(text);
  const found = new Set<string>();
  for (const match of text.matchAll(
    /(?<![\d/:,.])(\d{1,2}) ?(?:hs?|horas?|:)(?: ?(\d{2}))?(?![\d/\p{L}])|\bas (\d{1,2})(?![\d/:h])/gu,
  )) {
    let hour = Number(match[1] ?? match[3]);
    if (hour > 23) continue;
    // Ninguém marca atendimento às 3 da manhã: "às 3" é 15h.
    if (hour > 0 && (hour < 7 || (later && hour < 12))) hour += 12;
    found.add(clock(String(hour), match[2]));
  }
  return found.size === 1 ? ([...found][0] ?? null) : null;
}

/** Quer mudar um atendimento que já existe, não marcar outro. */
export function asksToReschedule(reply: string): boolean {
  const text = fold(reply);
  return (
    /\b(remarca|remarcar|reagenda|reagendar|adiar|antecipar)\b/u.test(text) ||
    // "não vou conseguir ir quarta, podemos marcar pra outro dia?" (R04).
    /\bnao (vou |vai )?(conseguir|consigo|posso|poder|da)\b.{0,120}\b(outro dia|outra data|outro horario)\b/u.test(
      text,
    ) ||
    /\b(passa|passar|muda|mudar|troca|trocar|transferir|jogar)\b[^.!?]{0,40}\b(pra|para|pro|o horario|o dia|de dia|de horario|(meu|nosso) horario)\b/u.test(
      text,
    )
  );
}

/**
 * Pedido de rotina, que a IA resolve sozinha: marcar, remarcar, cancelar,
 * preço, endereço. "desculpa, vou ter que cancelar" foi parar na profissional
 * (rodada 20, 2026-12-25).
 */
export function isRoutineRequest(reply: string): boolean {
  if (asksForHuman(reply) || complaintKind(reply) || asksForDiscount(reply)) {
    return false;
  }
  return (
    asksToCancel(reply) ||
    asksToReschedule(reply) ||
    asksAgain(reply) ||
    looksLikeCustomerRequest(reply) ||
    factTopic(reply) !== null
  );
}

/** "Ainda tem sim": afirma vaga sem dizer hora, então precisa de consulta. */
export function claimsOpening(reply: string): boolean {
  return /\bainda (tem|tenho|temos|esta livre|da)\b/u.test(fold(reply));
}

/** Quer cancelar o que já está marcado. */
export function asksToCancel(reply: string): boolean {
  const text = fold(reply);
  return (
    /\b(cancela|cancelar|desmarca|desmarcar)\b/u.test(text) &&
    !/\bnao (precisa |quero |vou )?(cancela|desmarca)/u.test(text) &&
    // "se eu cancelar em cima da hora tem multa?" é pergunta de regra.
    !/\bse (eu |a gente )?(cancela|desmarca)|\b(multa|taxa)\b/u.test(text)
  );
}

/**
 * A cliente avisa que não vem, com ou sem a palavra "cancelar". Larga de
 * propósito: serve para recusar o cancelamento que ninguém pediu.
 */
export function mayWantToCancel(reply: string): boolean {
  return /\b(cancel\w*|desmarc\w*|desist\w*|imprevisto|(tira|tirar|retira|retirar|apaga|apagar|exclui|excluir|libera|liberar)|nao (vou|posso|consigo|irei|da|vai|quero|preciso)|deixa pra la)\b/u.test(
    fold(reply),
  );
}

/** "Oi! Tudo bem? Como posso ajudar?": cumprimenta e não diz mais nada. */
export function onlyGreets(reply: string): boolean {
  const text = fold(reply)
    .replace(/[^\p{L}\d ]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return /^(oi+e?|ola|opa|bom dia|boa (tarde|noite))( (?!tudo|como|que|em)\p{L}+)?( tudo (bem|bom|certo)( com (voce|vc))?)?( que bom te ver( de novo| por aqui)?)?( (como|em que) posso (te )?ajudar( voce)?( hoje)?)?$/u.test(
    text,
  );
}

/**
 * Quer uma foto dela que está com a profissional: "tem alguma foto dos meus
 * cílios?". A IA não tem foto nenhuma e só atrapalhava (31/12/2026). Quem
 * oferece mandar foto, ou fala da foto da página dela, fica fora.
 */
export function asksForOwnPhoto(reply: string): boolean {
  const text = fold(reply);
  if (
    !/\bfotos?\b/u.test(text) ||
    /\b(pagina|retrospectiva|perfil|cartao|link)\b/u.test(text) ||
    /\b(posso|vou|quer que eu|deixa eu) (te |lhe )?(mandar|enviar|passar|mostrar)\b|\bte (mando|envio|mandei|enviei)\b/u.test(
      text,
    )
  ) {
    return false;
  }
  return (
    /\b(tem|tens|teria|tirou|ficou com|manda|mandar|envia|enviar|passa|passar|cade|quero|queria|consegue)\b[^.!?]*\bfotos?\b[^.!?]*\b(meus?|minhas?|mim)\b/u.test(
      text,
    ) ||
    /\bfotos?\b[^.!?]*\b(que )?(voce|vc|tu|ce) (tirou|tiraste|fez|bateu)\b/u.test(
      text,
    )
  );
}

/** Só agradeceu ou se despediu: não espera nada em troca. */
export function isThanksOnly(reply: string): boolean {
  const text = fold(reply)
    .replace(/[^\p{L} ]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return (
    text.length > 0 &&
    text.length <= 60 &&
    /\b(obrigad[oa]|valeu|vlw|brigad[oa]|tchau|ate (mais|logo|la|amanha|segunda|terca|quarta|quinta|sexta|sabado|domingo)|beijo|bjs?|ok|combinado|perfeito|otimo|show)\b/u.test(
      text,
    ) &&
    !/\b(quero|queria|marcar|horario|quanto|tem|preciso|pode)\b/u.test(text)
  );
}

/** Tira as frases que citam os valores inventados; sobra o resto. */
export function dropSentencesWithAmounts(
  reply: string,
  amounts: readonly number[],
): string {
  const invented = new Set(amounts);
  return reply
    .split(/\n\n/)
    .map((paragraph) =>
      paragraph
        .split(/(?<=[.!?])\s+/)
        .filter(
          (sentence) =>
            !amountsIn(sentence).some((amount) => invented.has(amount)),
        )
        .join(" "),
    )
    .filter((paragraph) => paragraph.trim().length > 0)
    .join("\n\n");
}

/**
 * Valor de um serviço dito como se fosse de outro: "o Spa dos pés custa R$ 75",
 * com o spa sem valor e o pé e mão a R$ 75 (2026-12-27). Só olha frase que cita
 * um serviço; valor que está nas informações do negócio passa.
 */
export function misplacedPrices(
  reply: string,
  services: ReadonlyArray<{ name: string; price: number | null }>,
  facts: readonly string[],
): Array<{ amount: number; name: string }> {
  const allowed = new Set(amountsIn(facts.join("\n")));
  const cited = (text: string) => {
    let rest = ` ${fold(text).replace(/[^\p{L}\d ]/gu, " ")} `;
    return [...services]
      .sort((a, b) => b.name.length - a.name.length)
      .filter((service) => {
        const name = ` ${fold(service.name)} `;
        if (!rest.includes(name)) return false;
        rest = rest.replaceAll(name, " ; ");
        return true;
      });
  };
  const whole = cited(reply);
  const parts =
    whole.length === 1 ? [reply] : reply.split(/(?<=[.!?,;)])\s+|\n/);
  return parts.flatMap((part) => {
    const [only, ...others] = whole.length === 1 ? whole : cited(part);
    if (!only || others.length > 0) return [];
    return amountsIn(part)
      .filter(
        (amount) =>
          amount !== only.price &&
          !allowed.has(amount) &&
          (only.price === null ||
            (services.some((service) => service.price === amount) &&
              !/\b(total|juntos|juntas|os dois|as duas)\b/u.test(fold(part)))),
      )
      .map((amount) => ({ amount, name: only.name }));
  });
}

/** Anuncia uma lista e termina ali: "aqui está a lista completa:". */
export function endsWithoutList(reply: string): boolean {
  return /:\s*$/u.test(reply);
}

/** Serviços que uma frase dá como marcados: "a pedicure já está marcada". */
export function servicesSaidBooked(
  reply: string,
  names: readonly string[],
): string[] {
  return [
    ...new Set(
      reply
        .split(/(?<=[.!?])\s+|\n/)
        .filter((sentence) => soundsBooked(sentence) && !sentence.includes("?"))
        .flatMap((sentence) => {
          const name = namedService(sentence, names);
          return name ? [name] : [];
        }),
    ),
  ];
}

/** A pergunta a profissional (`ask_owner`) deu certo neste turno (D-237). */
export function askedOwnerInTurns(
  turns: readonly ModelTurn[] | undefined,
): boolean {
  return (turns ?? []).some((turn) =>
    turn.toolResults.some(
      (result) =>
        result.toolName === "ask_owner" &&
        /^\s*\{[\s\S]*"ok":\s*true/u.test(result.content),
    ),
  );
}

/** Motivo do `request_human_handoff` que deu certo neste turno, se houve. */
export function handoffReasonInTurns(
  turns: readonly ModelTurn[] | undefined,
): string | null {
  for (const turn of turns ?? []) {
    for (const result of turn.toolResults) {
      if (result.toolName !== "request_human_handoff") continue;
      if (!/^\s*\{[\s\S]*"ok":\s*true/u.test(result.content)) continue;
      const call = turn.response.toolCalls.find(
        (item) => item.id === result.toolCallId,
      );
      const reason = call?.args?.reason;
      return typeof reason === "string" ? reason : "manual_handoff";
    }
  }
  return null;
}

export interface PricedItem {
  name?: string;
  priceType: "FIXED" | "STARTING_AT" | "ON_REQUEST" | "NOT_INFORMED";
  price?: number | null;
}

/**
 * Valor como se escreve no Brasil: "R$ 1.234,56". A IA repetia "R$ 1234,56"
 * para a cliente (revisão de 2026-12-25). `inventedAmounts` lê este formato,
 * então o valor continua valendo como prova de preço.
 */
export function reais(amount: number, decimals = 2): string {
  return `R$ ${amount.toLocaleString("pt-BR", {
    maximumFractionDigits: decimals,
    minimumFractionDigits: decimals,
  })}`;
}

/** Como o valor deve ser dito. Sem número cadastrado, não existe número. */
export function priceText(item: PricedItem): string {
  if (item.priceType === "ON_REQUEST") {
    return "sob consulta, a profissional informa o valor; nunca cite numero";
  }
  if (item.priceType === "NOT_INFORMED" || item.price == null) {
    const name = item.name ?? "este servico";
    return `sem numero: nunca cite valor nem R$ 0. Diga assim: O valor de ${name} a profissional confirma com você. Numa lista: ${name}, valor com a profissional`;
  }
  const amount = reais(item.price, Number.isInteger(item.price) ? 0 : 2);
  return item.priceType === "STARTING_AT" ? `a partir de ${amount}` : amount;
}

/**
 * "Seria pra manicure, certo?" para quem acabou de escrever manicure. A
 * pergunta só serve quando o serviço foi deduzido.
 */
export function dropNeedlessServiceQuestion(
  reply: string,
  customer: string,
): string {
  const said = fold(customer);
  const result = reply.replace(
    /Seria (?:pra|para) (?:o |a |os |as )?([^,?!.\n]+),? certo\?(?:[ \t]*[\p{Extended_Pictographic}\uFE0F]+)*[ \t]*\n*/giu,
    (match, service: string) => (said.includes(fold(service)) ? "" : match),
  );
  return result.trim() ? result : reply;
}

/**
 * A cliente ainda não decidiu, ou desistiu: "deixa eu ver com meu marido",
 * "não, deixa pra lá". Não é pedido de gente nem motivo de pausa: a IA chamava
 * a profissional para quem só queria pensar (rodada 15, 2026-12-25).
 */
export function isStillDeciding(reply: string): boolean {
  const text = fold(reply);
  if (asksForHuman(reply) || complaintKind(reply)) return false;
  return /\b(deixa|deixe|deixar) (eu |me )?(ver|pensar|confirmar|falar|perguntar|olhar)\b|\bvou (ver|pensar|falar|confirmar|perguntar|olhar)\b|\bpreciso (ver|pensar|confirmar)\b|\b(depois|mais tarde|qualquer coisa) (eu )?(te )?(falo|aviso|vejo|chamo|retorno|confirmo)\b|\bte (aviso|falo|chamo|retorno) (depois|mais tarde|assim que)\b|\bdeixa (pra|para) (la|depois|outro dia|outra hora)\b|\bdeixa quieto\b|\b(agora|hoje) nao\b|\bmelhor nao\b|\b(desisti|desisto)\b|\bnao (quero|precisa|vou querer) (mais|nao)\b/u.test(
    text,
  );
}

const ENGLISH_DAYS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bmon(?:day)?\b/giu, "segunda"],
  [/\btue(?:s(?:day)?)?\b/giu, "terça"],
  [/\bwed(?:nesday)?\b/giu, "quarta"],
  [/\bthu(?:r?s?(?:day)?)?\b/giu, "quinta"],
  // "Black Friday" é nome de promoção, não tropeço.
  [/(?<!\bblack )\bfri(?:day)?\b/giu, "sexta"],
  [/\bsat(?:urday)?\b/giu, "sábado"],
  [/\bsunday\b/giu, "domingo"],
];

/**
 * Tropeços de escrita que o modelo soltou nas conversas simuladas: "Tues a
 * sexta", "aos sábado", "Teve um ótimo dia", "sua pé e mão", "Tenho a manhã,
 * a tarde ou a noite desta semana".
 */
export function fixSlips(reply: string): string {
  let result = reply;
  for (const [pattern, day] of ENGLISH_DAYS) {
    result = result.replace(pattern, (match) =>
      match[0] === match[0]?.toLowerCase()
        ? day
        : day.charAt(0).toLocaleUpperCase("pt-BR") + day.slice(1),
    );
  }
  return result
    .replace(/\baos (s[áa]bado|domingo)(?![\p{L}])/giu, "aos $1s")
    .replace(/(?<!\p{L})(t)eve (um [óo]timo dia)/giu, "$1enha $2")
    .replace(/(?<!\p{L})(s)ua (p[ée] e m[ãa]o)/giu, "$1eu $2")
    .replace(
      /(^|[.!?\n]\s*)tenho (?:a |de |pela )?manh[ãa],? (?:a |de )?tarde[^.!?\n]*[.!?]?/giu,
      "$1Tem algum dia ou horário que fica melhor pra você?",
    );
}

/**
 * Nome de serviço no meio da frase vai em minúscula: "Posso marcar Esmaltação
 * em gel" soa a formulário. No começo da frase, na lista e depois de dois
 * pontos continua como no catálogo; sigla não muda.
 */
export function lowerServiceNames(
  reply: string,
  names: readonly string[],
): string {
  let result = reply;
  for (const name of names) {
    if (!/^\p{Lu}\p{Ll}/u.test(name)) continue;
    const lower = name.charAt(0).toLocaleLowerCase("pt-BR") + name.slice(1);
    result = result.replace(
      new RegExp(`(?<=\\p{Ll} )${escapeRegExp(name)}(?!\\p{L})`, "gu"),
      lower,
    );
  }
  return result;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

/** Apelido que a cliente não pediu: "De nada, querida", "Amiga, claro!". */
export function dropPetNames(reply: string): string {
  return reply
    .replace(
      /(^|\n|[.!?]\s+)(minha querida|querida|meu amor|amor|linda|flor|gata|miga|amiga),\s+/giu,
      "$1",
    )
    .replace(
      /,\s+(minha querida|querida|meu amor|amor|linda|flor|gata|meu bem|miga|amiga)(?=\s*[!.,?]|\s*\p{Extended_Pictographic}|\s*$)/giu,
      "",
    );
}

const CONFIRM_QUESTION =
  /\bposso (confirmar|marcar|agendar|reservar|fechar)\b[^.!?\n]*\?/giu;

/** "Posso marcar às 17h? O valor é R$ 35. Posso confirmar?" pergunta uma vez. */
export function dropSecondConfirmation(reply: string): string {
  return dropWaiting(dropRepeatedQuestion(reply));
}

/** "Fico no aguardo do seu sim": sobra depois de uma pergunta. */
function dropWaiting(reply: string): string {
  if (!reply.includes("?")) return reply;
  const result = reply.replace(
    /(?<=^|[.!?\n]\s*)(?:fico|estou|ficarei|estarei) (?:aqui )?(?:no|ao|à|a) (?:seu )?(?:aguardo|espera|aguardando)\b[^.!?\n]*[.!]?/giu,
    "",
  );
  return result.trim() ? result.replace(/\n{3,}/gu, "\n\n").trim() : reply;
}

function dropRepeatedQuestion(reply: string): string {
  const questions = [...reply.matchAll(CONFIRM_QUESTION)];
  if (questions.length < 2) return reply;
  // Fica a mais completa, que diz o serviço, o dia e a hora.
  const kept = questions.reduce((best, item) =>
    item[0].length > best[0].length ? item : best,
  );
  let result = reply;
  for (const question of [...questions].reverse()) {
    if (question === kept) continue;
    const start = question.index;
    result =
      result.slice(0, start).trimEnd() +
      result.slice(start + question[0].length);
  }
  return result.trim();
}

/** Serviço do catálogo que a cliente já disse pelo nome. */
export function namedService(
  reply: string,
  names: readonly string[],
): string | null {
  const text = ` ${fold(reply).replace(/[^\p{L}\d ]/gu, " ")} `.replace(
    /\b(?:pe e (?:a |as )?maos?|maos? e (?:o |os )?pe)\b/gu,
    "pe e mao",
  );
  const has = (name: string) => text.includes(` ${fold(name)} `);
  const exact = [...names].sort((a, b) => b.length - a.length).find(has);
  if (exact) return exact;
  // "queria fazer o pé", "unha do pé": pedicure (2026-12-27).
  const nickname = /\b(fazer|unhas?) (o |a |do |da |de )?pe\b/u.test(text)
    ? "pedicure"
    : /\b(fazer|unhas?) (a |da )mao\b/u.test(text)
      ? "manicure"
      : "";
  const known = names.find((name) => fold(name) === nickname);
  if (known) return known;
  // "alongamento" por "Alongamento em fibra", quando só um serviço tem a palavra.
  return serviceByOneWord(fold(reply), [], names)?.[0] ?? null;
}

/** A IA lista o catálogo e pergunta qual serviço a cliente quer. */
export function asksWhichService(
  reply: string,
  names: readonly string[],
): boolean {
  const text = fold(reply);
  if (!/\bqua(l|is)\b[^.!?]*\?|\b(qual|que) servico\b/u.test(text))
    return false;
  // "40 min", "1h30" sao duracao; so "às 9h" e oferta de horario.
  if (/\b(as|das|ou) \d{1,2}h/u.test(text)) return false;
  return names.filter((name) => text.includes(fold(name))).length >= 3;
}

/** Letra maiúscula depois de ponto: "é só me chamar. tenha um ótimo dia". */
export function capitalizeSentences(reply: string): string {
  return reply.replace(
    /(^|\n|(?:^|[^.])[.!?]\s+)(\p{Ll})/gu,
    (_match, before: string, letter: string) =>
      before + letter.toLocaleUpperCase("pt-BR"),
  );
}

const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
const WEEK_LABELS = [
  "domingo",
  "segunda",
  "terça",
  "quarta",
  "quinta",
  "sexta",
  "sábado",
];

/** "terça a sexta das 9h às 18h; sábado das 9h às 14h; não atende segunda...". */
export function weeklyHoursText(
  ranges: ReadonlyArray<{
    dayOfWeek: number;
    startTime: string;
    endTime: string;
  }>,
): string {
  const groups: Array<{ days: number[]; hours: string }> = [];
  for (const day of WEEK_ORDER) {
    const hours = hoursText(ranges.filter((range) => range.dayOfWeek === day));
    const last = groups.at(-1);
    if (last && last.hours === hours) last.days.push(day);
    else groups.push({ days: [day], hours });
  }
  const names = (days: number[]) =>
    days.length > 2
      ? `${WEEK_LABELS[days[0]]} a ${WEEK_LABELS[days.at(-1)!]}`
      : days.map((day) => WEEK_LABELS[day]).join(" e ");
  const open = groups
    .filter((group) => group.hours)
    .map((group) => `${names(group.days)} ${group.hours}`);
  const closed = groups
    .filter((group) => !group.hours)
    .flatMap((group) => group.days);
  if (open.length === 0) return "";
  return [
    ...open,
    ...(closed.length > 0 ? [`nao atende ${names(closed)}`] : []),
  ].join("; ");
}

/** "das 9h às 12h e das 13h às 18h". */
export function hoursText(
  ranges: ReadonlyArray<{ startTime: string; endTime: string }>,
): string {
  return ranges
    .map(
      (range) =>
        `das ${shortTime(range.startTime)} às ${shortTime(range.endTime)}`,
    )
    .join(" e ");
}
