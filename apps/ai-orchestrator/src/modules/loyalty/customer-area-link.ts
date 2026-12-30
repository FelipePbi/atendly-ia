import { env } from "../../config/env.js";

/**
 * Link pessoal da área da cliente nas mensagens (D-247).
 *
 * O modelo de linguagem nunca vê nem escreve o link: ele escreve a marca, e o
 * código a troca na hora de gravar a resposta. Um endereço de 32 letras copiado
 * por modelo sai errado, e o código não precisa ir para o provedor dele.
 */
export const AREA_LINK_MARK = "[link do cartao]";

/** O convite da indicação (D-249) segue a mesma regra, com página própria. */
export const INVITE_LINK_MARK = "[link de indicacao]";

const MARK = /\[link do cart[aã]o\][.!]?/giu;
const LINK = /https?:\/\/\S+?\/c#[\w-]{32}/gu;
const INVITE_MARK = /\[link d[ea] indica[cç][aã]o\][.!]?/giu;
const INVITE_LINK = /https?:\/\/\S+?\/i[#/][A-Z2-9]{10}/gu;

export function customerAreaUrl(code: string): string | null {
  const origin = env.APP_PUBLIC_URL.trim().replace(/\/$/u, "");
  return origin ? `${origin}/c#${code}` : null;
}

export function referralInviteUrl(code: string): string | null {
  const origin = env.APP_PUBLIC_URL.trim().replace(/\/$/u, "");
  return origin ? `${origin}/i/${code}` : null;
}

export function hasInviteLinkMark(text: string): boolean {
  return text.search(INVITE_MARK) >= 0;
}

/** O link e, junto, o codigo: a amiga pode abrir um ou dizer o outro. */
export function withInviteLink(
  text: string,
  invite: { url: string; shareCode: string },
): string {
  return text.replace(
    INVITE_MARK,
    () => `${invite.url} (ou ela diz o código ${invite.shareCode})`,
  );
}

export function hasAreaLinkMark(text: string): boolean {
  return text.search(MARK) >= 0;
}

export function withAreaLink(text: string, url: string): string {
  return text.replace(MARK, () => url);
}

/** Histórico que volta ao modelo: o link enviado vira a marca de novo. */
export function maskAreaLinks(text: string): string {
  return text
    .replace(LINK, AREA_LINK_MARK)
    .replace(INVITE_LINK, INVITE_LINK_MARK);
}
