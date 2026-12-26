/**
 * Para onde a pessoa volta depois de entrar de novo.
 *
 * A sessão que acabava no meio do uso jogava a pessoa no login sem explicação
 * e, depois de entrar, sempre no Início (revisão de 2026-12-25). O caminho fica
 * só nesta aba, junto de quem estava nele, e sai assim que é usado. "Sair" não
 * guarda nada.
 */
const STORAGE_KEY = "avenly:session-return";

type SessionReturn = {
  /** Havia uma sessão e ela acabou (não é só um link aberto sem entrar). */
  ended: boolean;
  path: string;
  /** Quem estava na tela; `null` quando o link foi aberto sem sessão lida. */
  userId: string | null;
};

/** Caminho do próprio app: nunca outra origem, nem `//host` ou `/\host`. */
function isInternalPath(path: string): boolean {
  if (!/^\/(?![/\\])./u.test(path)) return false;
  try {
    return new URL(path, window.location.origin).origin === window.location.origin;
  } catch {
    return false;
  }
}

export function rememberReturn(value: SessionReturn): void {
  if (!isInternalPath(value.path)) return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Sem armazenamento, a pessoa volta ao Início, como antes.
  }
}

export function clearReturn(): void {
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nada guardado.
  }
}

function read(): SessionReturn | null {
  try {
    const value = JSON.parse(
      window.sessionStorage.getItem(STORAGE_KEY) ?? "null",
    ) as Partial<SessionReturn> | null;
    if (typeof value?.path !== "string" || !isInternalPath(value.path)) {
      return null;
    }
    return {
      ended: value.ended === true,
      path: value.path,
      userId: typeof value.userId === "string" ? value.userId : null,
    };
  } catch {
    return null;
  }
}

/** O login diz por que a pessoa está ali. */
export function sessionJustEnded(): boolean {
  return read()?.ended ?? false;
}

/** Destino depois de entrar: a tela de antes, só para a mesma pessoa. */
export function returnPathFor(userId: string): string {
  const value = read();
  if (!value || (value.userId && value.userId !== userId)) return "/inicio";
  return value.path;
}
