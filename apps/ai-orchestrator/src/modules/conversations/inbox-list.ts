import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";

/**
 * O que a lista de Conversas le alem do recorte mais recente.
 *
 * Revisao de 2026-12-25: a lista parava em 50 conversas, e uma cliente que
 * esperava a profissional sumia da tela (e do contador) quando outras 50
 * tinham mensagem mais nova.
 */

/** Teto da busca, aplicado antes do filtro de aba: por isso e folgado. */
const SEARCH_LIMIT = 5_000;

/** Teto de conversas em espera anexadas a lista: muito acima do uso real. */
export const AWAITING_OWNER_LIMIT = 200;

/**
 * Conversa que a IA passou para a profissional e ninguem assumiu: sessao fora
 * do atendimento humano e contato que a IA ainda atende.
 */
export function awaitingOwnerWhere(): Prisma.ConversationWhereInput {
  return {
    status: "HUMAN_HANDOFF",
    humanHandoff: true,
    sessions: { some: { endedAt: null, humanHandling: false } },
    handoffs: { none: { status: "OPEN", reason: "OWNER_TAKEOVER" } },
    NOT: { contact: { is: { ignored: true } } },
  };
}

/**
 * A busca digitada, pronta para comparar: nome sem acento e em minusculas, e
 * os digitos so quando a busca parece telefone ("11 98100-1357" procura
 * telefone, "Ana 2" nao). E a mesma regra de `matchesPerson` no frontend.
 */
export function searchNeedles(search: string): {
  digits: string;
  name: string;
} {
  const name = search
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
  const looksLikePhone = !/[^\d\s()+.-]/u.test(search);
  return { digits: looksLikePhone ? search.replace(/\D/gu, "") : "", name };
}

const ACCENTED =
  "áàâãäåéèêëíìîïóòôõöúùûüçñýÿÁÀÂÃÄÅÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑÝ";
const PLAIN = "aaaaaaeeeeiiiiooooouuuucnyyaaaaaaeeeeiiiiooooouuuucny";

/**
 * Ids das conversas que a busca acha, as mais recentes primeiro.
 *
 * SQL cru porque o filtro do Prisma nao tira acento nem mascara: "natalia" nao
 * achava "Natália" e o telefone como a propria tela escreve nao achava ninguem
 * (revisao de 2026-12-25). As maiusculas acentuadas entram no `translate`
 * porque `lower()` depende do locale do banco. `position` compara o texto como
 * ele e: `%` e `_` digitados nao viram curinga.
 */
export async function searchConversationIds(
  prisma: PrismaClient,
  tenantId: string,
  search: string,
): Promise<string[]> {
  const { digits, name } = searchNeedles(search);
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT c."id"
    FROM "Conversation" AS c
    WHERE c."tenantId" = ${tenantId}
      AND (
        (${name} <> '' AND position(
          ${name} IN lower(translate(COALESCE(c."customerName", ''), ${ACCENTED}, ${PLAIN}))
        ) > 0)
        OR (${digits} <> '' AND position(
          ${digits} IN regexp_replace(c."externalContactId", '\\D', '', 'g')
        ) > 0)
      )
    ORDER BY c."updatedAt" DESC, c."id" DESC
    LIMIT ${SEARCH_LIMIT}
  `;
  return rows.map((row) => row.id);
}
