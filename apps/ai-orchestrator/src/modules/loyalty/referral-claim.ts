/**
 * O que a mensagem da amiga diz sobre indicação (D-249). Lido por código: o
 * convite é uma marca exata, e "a Maria me indicou" não pode depender de o
 * modelo lembrar de registrar.
 */

const INVITE = /\b(?:presente:|convite:?)\s*([A-HJ-KMNP-Z2-9]{10})\b/iu;

/**
 * Código do convite, como a página dele escreve na mensagem pronta. "Convite" é
 * a palavra de antes de 2026-12-30, que ainda está em conversa já aberta.
 */
export function inviteCodeIn(text: string): string | null {
  return INVITE.exec(text)?.[1].toUpperCase() ?? null;
}

/** Palavra seguida de quatro números que é data ou endereço, não código. */
const NOT_A_CODE =
  /^(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|ano|de|em|dia|as|rua|avenida|av|numero|casa|apto|ap|cep|sala|reais|rs|codigo|cupom|convite|presente|e|o|meu|dela|dele)$/u;

/**
 * Códigos pessoais que a mensagem pode trazer: "MARIA4821", "maria 4821" ou só
 * "4821". Quem decide se existe é a agenda; aqui basta não perder nenhum.
 */
export function shareCodesIn(text: string): string[] {
  const said = fold(text);
  const named = [...said.matchAll(/\b([a-z]{2,10})[\s-]?(\d{4})(?!\d)/gu)]
    .filter(([, word]) => !NOT_A_CODE.test(word))
    .map(([, word, digits]) => `${word}${digits}`.toUpperCase());
  const alone = [...said.matchAll(/(?<![\d\p{L}/:.,-])\d{4}(?![\d\p{L}/:-])/gu)].map(
    ([digits]) => digits,
  );
  return [...new Set([...named, ...alone])].slice(0, 3);
}

/** Falou em código: se nenhum existir, ela precisa saber que não valeu. */
export function speaksOfCode(text: string): boolean {
  return /\b(codigo|cupom|cod)\b/u.test(fold(text));
}

const fold = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");

/** Palavra que cerca o nome, ou que mostra que não há nome de cliente ali. */
const NOT_A_NAME = new Set(
  (
    "a o as os e um uma uns umas de da do pela pelo por com minha meu minhas meus nossa sua " +
    "que quem foi era tambem ja so la aqui hoje ontem oi ola bom boa dia tarde noite tudo bem " +
    "voce voces vc vcs ela ele elas eles alguem ninguem nao sim gente pessoal povo " +
    "amiga amigo amigas amigos colega vizinha vizinho prima primo irma irmao mae pai tia tio cunhada cunhado sogra filha filho avo esposa marido namorada namorado cliente conhecida conhecido " +
    "dona seu medica medico doutora doutor dra dr dermatologista professora professor profissional manicure cabeleireira " +
    "manha noite curiosidade rua google instagram insta facebook tiktok internet site youtube anuncio indicacao indicou indicaram recomendou recomendaram salao studio estudio clinica me te lhe eu"
  ).split(" "),
);

const WORDS = "((?:[\\p{L}'-]+\\s+){0,3}?[\\p{L}'-]+)";
const VERB = "(?:indicou|recomendou)";
const BEFORE = new RegExp(`${WORDS}\\s+(?:que\\s+|quem\\s+)?me\\s+${VERB}`, "iu");
const AFTER = [
  /\b(?:indicad[ao]|recomendad[ao])\s+(?:pel[ao]|por|d[aeo])\s+(.{2,60})/iu,
  /\b(?:por|pela|vim|cheguei|sou)\b.{0,20}\bindica[cç][aã]o\s+(?:d[aeo]|pel[ao])\s+(.{2,60})/iu,
  // "vim pela Maria, ela me indicou": só vale se a frase fala de indicação.
  /\b(?:vim|cheguei)\s+(?:pel[ao]|por|atrav[eé]s\s+d[aeo])\s+(?=.*\b(?:indic|recomend))(.{2,60})/iu,
  /\bquem\s+(?:me\s+)?(?:indicou|recomendou|passou\s+(?:o\s+|seu\s+)*(?:contato|n[uú]mero))\s+(?:foi|e|é)\s+(.{2,60})/iu,
];

const BEFORE_NAME =
  /^(a|o|uma?|minha|meu|sua|dona|seu|amig[ao]|colega|vizinh[ao]|prim[ao]|irma|irmao|mae|pai|ti[ao]|cunhad[ao]|sogra|filh[ao]|cliente|conhecid[ao])$/u;
const isName = (word: string) => !NOT_A_NAME.has(fold(word));
const isCapital = (word: string) => /^\p{Lu}/u.test(word);

/** Nome de quem indicou, ou `null` quando a mensagem não o diz com clareza. */
export function referrerNameIn(text: string): string | null {
  for (const pattern of AFTER) {
    const said = pattern.exec(text)?.[1];
    if (!said) continue;
    const words = (/^[\p{L}\s'-]+/u.exec(said)?.[0] ?? "").trim().split(/\s+/u);
    // Só o que apresenta o nome: "minha amiga Ana", nunca "manhã e voltar".
    while (words.length > 0 && BEFORE_NAME.test(fold(words[0]))) words.shift();
    if (words.length === 0 || !isName(words[0])) continue;
    return fullName(words);
  }
  const words = BEFORE.exec(text)?.[1].trim().split(/\s+/u) ?? [];
  const near: string[] = [];
  for (const word of words.reverse()) {
    if (!isName(word)) break;
    near.unshift(word);
  }
  if (near.length === 0) return null;
  const capital = near.findIndex(isCapital);
  return near.slice(capital === -1 ? -1 : capital).join(" ");
}

/** "Maria Silva quero marcar" → "Maria Silva"; "maria e quero" → "maria". */
function fullName([first, ...rest]: string[]): string {
  const name = [first];
  for (const word of rest) {
    if (name.length === 3 || !isCapital(first) || !isCapital(word)) break;
    name.push(word);
  }
  return name.join(" ");
}

/** A resposta já conta a oferta: os números dela e a palavra principal. */
export function mentionsOffer(reply: string, offer: string): boolean {
  const said = fold(reply);
  const numbers = offer.match(/\d+/gu) ?? [];
  const word = fold(offer).match(/\p{L}{5,}/u)?.[0];
  return (
    numbers.every((number) => new RegExp(`\\b${number}\\b`, "u").test(said)) &&
    (!word || said.includes(word))
  );
}

/** Disse que veio por alguém, com nome ou sem: é hora de pedir o código. */
export function saysReferred(text: string): boolean {
  const said = fold(text);
  return (
    referrerNameIn(text) !== null ||
    /\bme indicaram\b|\b(fui|sou) (indicad|recomendad)|\b(por|pela) (uma )?indicacao\b|\b(amig[ao]s?|colega|prim[ao]|irma|irmao|cunhad[ao]|vizinh[ao]|ti[ao]|mae|sogra|conhecid[ao]|cliente)( \S+){0,3} me (indicou|recomendou)\b/u.test(
      said,
    )
  );
}

/** A amiga falou de indicação: sem isso, nenhum nome é registrado. */
export function speaksOfReferral(text: string): boolean {
  return /\b(indic\w*|recomend\w*|convite|presente|contato|amig[ao])\b/u.test(fold(text));
}

/** O nome que o modelo mandou está mesmo no que ela escreveu. */
export function saidName(text: string, name: string): boolean {
  const [first] = fold(name).split(/\s+/u);
  return (
    first.length > 1 &&
    isName(first) &&
    fold(text).split(/[^\p{L}]+/u).includes(first)
  );
}
