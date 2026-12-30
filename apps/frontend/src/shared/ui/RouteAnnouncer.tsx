"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

const routeTitles: [RegExp, string][] = [
  [/^\/login$/, "Entrar"],
  [/^\/cadastro$/, "Criar conta"],
  [/^\/recuperar-senha$/, "Recuperar senha"],
  [/^\/solicitacao-enviada$/, "Senha redefinida"],
  [/^\/nova-senha$/, "Nova senha"],
  [/^\/link-expirado$/, "Link expirado"],
  [/^\/onboarding/, "Configuração inicial"],
  [/^\/inicio/, "Início"],
  [/^\/c$/, "Sua área"],
  [/^\/i$/, "Presente"],
  [/^\/fidelidade\/indicacoes/, "Indique e ganhe"],
  [/^\/fidelidade/, "Fidelidade"],
  [/^\/conversas/, "Conversas"],
  [/^\/agenda/, "Agenda"],
  [/^\/clientes/, "Clientes"],
  [/^\/servicos/, "Serviços"],
  [/^\/importacao/, "Importação"],
  [/^\/configuracoes/, "Configurações"],
  [/^\/termos-de-uso$/, "Termos de Uso"],
  [/^\/politica-de-privacidade$/, "Política de Privacidade"],
];

export function RouteAnnouncer() {
  const pathname = usePathname();
  const title =
    routeTitles.find(([pattern]) => pattern.test(pathname))?.[1] ?? "Avenly";

  useEffect(() => {
    document.title = title === "Avenly" ? title : `${title} · Avenly`;
  }, [title]);

  return (
    <div
      className="sr-only"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      Página carregada: {title}
    </div>
  );
}
