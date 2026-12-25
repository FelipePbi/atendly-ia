/**
 * Os serviços escrevem as mensagens de erro em inglês, para quem desenvolve.
 * Várias telas mostram `error.message`, e a pessoa lia "Internal server error."
 * (revisão de 2026-12-25). Aqui fica o que ela pode ler: o texto do servidor só
 * passa quando já está em português; senão, uma frase conforme o tipo do erro.
 */
const PORTUGUESE =
  /[à-ú]|\b(de|em|um|uma|para|seu|sua|seus|suas|tente|aguarde|escolha|informe|confira)\b/iu;

export function shownMessage(status: number, message: string): string {
  if (PORTUGUESE.test(message)) return message;
  if (status === 401) return "Sua sessão terminou. Entre de novo.";
  if (status === 403) return "Esta conta não pode fazer isso.";
  if (status === 404) {
    return "Não encontramos isto. Pode ter sido apagado.";
  }
  if (status === 409) {
    return "Os dados mudaram enquanto você estava aqui. Atualize a página e tente de novo.";
  }
  if (status === 429) {
    return "Muitas tentativas. Aguarde alguns minutos e tente de novo.";
  }
  if (status >= 500) {
    return "Algo falhou do nosso lado. Tente de novo em instantes.";
  }
  return "Não foi possível concluir. Confira os dados e tente de novo.";
}
