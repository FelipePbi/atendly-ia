/**
 * Leitura adiantada: enquanto a sessão ainda é verificada, a tela que vai
 * abrir já pede o dado dela. As duas idas ao servidor eram em fila, e no
 * celular cada uma custa uns 300 ms (revisão de 2026-12-25). Quem consome
 * pega a promessa uma vez só; a próxima leitura vai ao servidor. Sessão
 * inválida recusa as duas, e ninguém usa o resultado.
 */
const reads = new Map<string, { at: number; promise: Promise<unknown> }>();

/** Depois disso a leitura já não é a da tela que está abrindo. */
const MAX_AGE_MS = 10_000;

export function readEarly(key: string, read: () => Promise<unknown>): void {
  if (reads.has(key)) return;
  const promise = read();
  // A recusa é de quem consumir; sem consumidor, não vira erro solto.
  promise.catch(() => undefined);
  reads.set(key, { at: Date.now(), promise });
}

/** A sessão acabou: nada do que ela pediu vale para a próxima. */
export function dropEarlyReads(): void {
  reads.clear();
}

export function takeEarly<T>(key: string): Promise<T> | null {
  const read = reads.get(key);
  reads.delete(key);
  if (!read || Date.now() - read.at > MAX_AGE_MS) return null;
  return read.promise as Promise<T>;
}
