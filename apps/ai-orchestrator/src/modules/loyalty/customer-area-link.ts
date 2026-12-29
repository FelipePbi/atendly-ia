import { env } from "../../config/env.js";

/**
 * Link pessoal da área da cliente nas mensagens (D-247).
 *
 * O modelo de linguagem nunca vê nem escreve o link: ele escreve a marca, e o
 * código a troca na hora de gravar a resposta. Um endereço de 32 letras copiado
 * por modelo sai errado, e o código não precisa ir para o provedor dele.
 */
export const AREA_LINK_MARK = "[link do cartao]";

const MARK = /\[link do cart[aã]o\][.!]?/giu;
const LINK = /https?:\/\/\S+?\/c#[\w-]{32}/gu;

export function customerAreaUrl(code: string): string | null {
  const origin = env.APP_PUBLIC_URL.trim().replace(/\/$/u, "");
  return origin ? `${origin}/c#${code}` : null;
}

export function hasAreaLinkMark(text: string): boolean {
  return text.search(MARK) >= 0;
}

export function withAreaLink(text: string, url: string): string {
  return text.replace(MARK, () => url);
}

/** Histórico que volta ao modelo: o link enviado vira a marca de novo. */
export function maskAreaLinks(text: string): string {
  return text.replace(LINK, AREA_LINK_MARK);
}
