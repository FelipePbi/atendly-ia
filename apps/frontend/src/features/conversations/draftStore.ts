/**
 * O que a profissional digitou e ainda não enviou, por conversa. Trocar de
 * conversa na lista ao lado ou recarregar apagava o texto (revisão de
 * 2026-12-25). Fica só nesta aba do navegador e some ao enviar.
 */
const PREFIX = "avenly:conversa:rascunho:";

export function readDraft(conversationId: string): string {
  try {
    return window.sessionStorage.getItem(PREFIX + conversationId) ?? "";
  } catch {
    // Sem armazenamento (navegação privada restrita), vale só o campo.
    return "";
  }
}

export function saveDraft(conversationId: string, text: string): void {
  try {
    if (text) window.sessionStorage.setItem(PREFIX + conversationId, text);
    else window.sessionStorage.removeItem(PREFIX + conversationId);
  } catch {
    // Idem: não guardar o rascunho nunca impede de escrever.
  }
}
