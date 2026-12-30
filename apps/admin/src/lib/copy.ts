import {
  ADMIN_CONDITIONS,
  type AdminConditionKey,
  type AdminServiceKey,
  type AdminUserStatus,
  type AdminWhatsappStatus,
} from "@avenly-ia/public-api-contract";

import type { BadgeTone } from "@/ui/Badge";

export const SERVICE_NAMES: Record<AdminServiceKey, string> = {
  bff: "BFF",
  "ai-orchestrator": "Serviço de IA",
  "scheduling-service": "Agenda",
  "evolution-go": "Conexão WhatsApp",
  "platform-whatsapp": "Número oficial",
  openai: "OpenAI",
};

export const SERVICE_ROLES: Record<AdminServiceKey, string> = {
  bff: "Contas, sessões e a API do app",
  "ai-orchestrator": "Conversas, respostas e todo envio",
  "scheduling-service": "Agenda, clientes e lembretes",
  "evolution-go": "Sessões do WhatsApp dos usuários",
  "platform-whatsapp": "Faz o teste da IA dos usuários novos",
  openai: "Modelo que responde as clientes",
};

export const WORKER_NAMES: Record<string, string> = {
  inbox: "Tratar mensagens recebidas",
  reminders: "Enviar lembretes e avisos",
  customerReturn: "Enviar retorno de clientes",
  retention: "Apagar conversas vencidas",
  accountPurge: "Apagar contas excluídas",
  monitor: "Vigiar os serviços",
};

export const USAGE_KINDS: Record<string, string> = {
  REPLY: "Respostas às clientes",
  SUGGESTION: "Sugestões à profissional",
  SUMMARY: "Resumos de cliente",
  AUDIO: "Áudios transcritos",
  KNOWLEDGE: "Busca no conhecimento",
  CHECK: "Testes da conexão",
};

export const USER_STATUS: Record<
  AdminUserStatus,
  { label: string; tone: BadgeTone }
> = {
  ACTIVE: { label: "Ativo", tone: "success" },
  ONBOARDING: { label: "Em cadastro", tone: "neutral" },
  SUSPENDED: { label: "Inativo", tone: "danger" },
  DELETION_SCHEDULED: { label: "Exclusão agendada", tone: "warning" },
};

export const WHATSAPP_STATUS: Record<
  AdminWhatsappStatus,
  { label: string; tone: BadgeTone }
> = {
  CONNECTED: { label: "Conectado", tone: "success" },
  DISCONNECTED: { label: "Desconectado", tone: "danger" },
  NONE: { label: "Nunca conectou", tone: "neutral" },
};

export const ACTION_NAMES: Record<string, string> = {
  "admin.login": "Entrou na administração",
  "user.suspended": "Inativou o usuário",
  "user.reactivated": "Reativou o usuário",
  "user.signed_out": "Encerrou as sessões do usuário",
  "user.support_password_created": "Gerou senha temporária do usuário",
  "user.support_entered": "Entrou na conta do usuário",
  "ai.checked": "Testou a conexão com a OpenAI",
  "ai.balance_informed": "Informou o saldo da OpenAI",
  "feature.enabled": "Ligou uma função para o usuário",
  "feature.disabled": "Desligou uma função do usuário",
};

/** Eventos de conexão gravados pela Evolution Go. */
const CONNECTION_EVENTS: Record<string, { label: string; tone: BadgeTone }> = {
  Connected: { label: "Conectou", tone: "success" },
  Paired: { label: "Leu o QR code", tone: "success" },
  Disconnected: { label: "Caiu e está voltando", tone: "warning" },
  LoggedOut: { label: "Desvinculado: precisa de QR novo", tone: "danger" },
  ClientOutdated: {
    label: "Versão antiga demais para o WhatsApp",
    tone: "danger",
  },
  StreamReplaced: { label: "Aberto em outro lugar", tone: "warning" },
  StreamError: { label: "Erro na conexão", tone: "warning" },
  ConnectFailure: { label: "Não conseguiu conectar", tone: "warning" },
  KeepAliveTimeout: { label: "Parou de responder", tone: "warning" },
  TemporaryBan: { label: "Bloqueio temporário do WhatsApp", tone: "danger" },
};

export function connectionEvent(event: string) {
  return CONNECTION_EVENTS[event] ?? { label: event, tone: "neutral" };
}

export function conditionCopy(key: string) {
  return (
    ADMIN_CONDITIONS[key as AdminConditionKey] ?? {
      severity: "warning",
      title: key,
      advice: "",
    }
  );
}

/** Onde se resolve cada problema. */
export function conditionHref(key: string): string {
  if (key === "service:platform-whatsapp" || key === "accounts-offline") {
    return "/whatsapp";
  }
  return key.startsWith("openai") ? "/ia" : "/saude";
}

const MISSING: Record<string, string> = {
  ai: "o serviço de IA",
  scheduling: "a agenda",
  whatsapp: "a conexão com o WhatsApp",
};

export function missingCopy(missing: string[]): string {
  const names = missing.map((key) => MISSING[key] ?? key);
  const list = new Intl.ListFormat("pt-BR").format(names);
  return names.length === 1
    ? `${list[0].toUpperCase()}${list.slice(1)} não respondeu. Os números que dependem disso aparecem zerados.`
    : `Não responderam: ${list}. Os números que dependem disso aparecem zerados.`;
}
