import type { Message } from "@/data";

/** Quantas mensagens vêm de cada vez; "Ver anteriores" pede outra leva. */
export const messagePageSize = 200;

/** As mensagens na tela e se ainda há anteriores para carregar. */
export type LoadedMessages = { hasOlder: boolean; items: Message[] };

export function firstPage(page: Message[]): LoadedMessages {
  return { hasOlder: page.length >= messagePageSize, items: page };
}

/**
 * Junta a leitura mais nova ao que a pessoa já carregou para trás. Sem mensagem
 * em comum (muita conversa com a aba parada), recomeça da leitura nova: melhor
 * pedir as anteriores de novo do que esconder um buraco no meio.
 */
export function withLatest(
  current: LoadedMessages,
  page: Message[],
): LoadedMessages {
  const start = current.items.findIndex((item) => item.id === page[0]?.id);
  if (start <= 0) return firstPage(page);
  return {
    hasOlder: current.hasOlder,
    items: [...current.items.slice(0, start), ...page],
  };
}

/** As anteriores a `before`, se a tela ainda começa nela. */
export function withOlder(
  current: LoadedMessages,
  before: string,
  page: Message[],
): LoadedMessages {
  if (current.items[0]?.id !== before) return current;
  return {
    hasOlder: page.length >= messagePageSize,
    items: [...page, ...current.items],
  };
}
