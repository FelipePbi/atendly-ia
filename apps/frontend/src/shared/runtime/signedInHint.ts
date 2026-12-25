/**
 * Pista de que este navegador já entrou no Avenly.
 *
 * As telas de acesso esperavam a verificação da sessão para mostrar o
 * formulário, o que no celular custava até um segundo a quem nunca entrou
 * (revisão de 2026-12-25). Com a pista, o splash continua cobrindo o login de
 * quem já está logado (pedido de 2026-10-21); sem ela, o formulário aparece na
 * primeira pintura. É só uma pista de tela: quem decide o acesso é o servidor.
 */
const STORAGE_KEY = "avenly:signed-in";

export function rememberSignedIn(signedIn: boolean): void {
  try {
    if (signedIn) window.localStorage.setItem(STORAGE_KEY, "1");
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Sem armazenamento, a tela de acesso só deixa de esperar.
  }
}

export function mayBeSignedIn(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Roda durante a leitura do HTML: marca o `<html>` para o CSS decidir se o
 * splash cobre a tela de acesso, e segura o envio de um formulário tocado
 * antes de o React assumir a página.
 */
export const SIGNED_IN_BOOT_SCRIPT = `(function(){var d=document.documentElement;try{if(localStorage.getItem(${JSON.stringify(
  STORAGE_KEY,
)})==="1")d.setAttribute("data-signed-in","")}catch(e){}document.addEventListener("submit",function(e){if(!d.hasAttribute("data-ready"))e.preventDefault()},true)})()`;
