import { AREA_LINK_MARK } from "./customer-area-link.js";

/**
 * Pedido da retrospectiva (D-267). A profissional divulga "me manda
 * RETROSPECTIVA": a palavra é lida por código, e a resposta é sempre a mesma,
 * para o link não depender de o modelo lembrar dele.
 */

const fold = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");

export function asksForRecap(text: string): boolean {
  return /\bretrospectivas?\b/u.test(fold(text));
}

/** O que cerca o pedido sem ser outro assunto. */
const AROUND = new Set(
  (
    "oi ola oie oii bom boa dia tarde noite tudo bem a o as os e de do da um uma minha meu sua seu " +
    "quero queria gostaria posso pode poderia manda mandar me envia enviar ver receber recebe por favor pfv pf " +
    "retrospectiva retrospectivas ano obrigada obrigado link aqui eu voce vc voces vcs ai com pra para la " +
    "feliz novo natal linda amiga amore querida pfvr please qual cade como foi vi no insta instagram status story stories"
  ).split(" "),
);

/** Só o pedido, sem outro assunto que o modelo precise responder. */
export function onlyAsksForRecap(text: string): boolean {
  return (
    asksForRecap(text) &&
    (fold(text).match(/\p{L}+/gu) ?? []).every((word) => AROUND.has(word))
  );
}

export function recapReply(recap: {
  areaCustomerId?: string | null;
  customerId: string | null;
  year: number;
}): string {
  // Poucas visitas no ano: ela não sai de mãos vazias, recebe a página dela.
  if (!recap.customerId && recap.areaCustomerId) {
    return `Ainda não tenho uma retrospectiva de ${recap.year} para você: ela sai para quem veio 3 vezes ou mais no ano. Mas a sua página já está pronta, com os seus horários e as suas vantagens:\n${AREA_LINK_MARK}\n\nEsse link é só seu. Se quiser, já marco seu próximo horário!`;
  }
  return recap.customerId
    ? `Sua retrospectiva de ${recap.year} está pronta! ✨ Abre aqui:\n${AREA_LINK_MARK}\n\nEsse link é só seu. Para postar, use a imagem que a página cria.`
    : `Não encontrei uma retrospectiva de ${recap.year} para este número. Ela sai para quem veio 3 vezes ou mais no ano. Se quiser, já marco seu próximo horário!`;
}
