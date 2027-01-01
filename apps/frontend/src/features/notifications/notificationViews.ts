import {
  type FeatureKey,
  featureKeySchema,
  FEATURES,
  type Notification,
  type NotificationKind,
  type NotificationLevel,
} from "@/data";

export type NotificationLevelView = {
  className: string;
  label: string;
};

/**
 * Três níveis do vault (`01-Regras/07-Lembretes-Notificacoes-e-Instabilidade`),
 * distintos por rótulo visível, pela forma do marcador e pela cor — nunca só
 * por cor (AGENTS.md). O rótulo também entra no nome acessível da linha.
 */
const LEVEL_VIEWS: Record<NotificationLevel, NotificationLevelView> = {
  INFO: { className: "is-info", label: "Informativa" },
  ATTENTION: { className: "is-attention", label: "Atenção" },
  CRITICAL: { className: "is-critical", label: "Crítica" },
};

export function notificationLevelView(
  level: NotificationLevel,
): NotificationLevelView {
  return LEVEL_VIEWS[level];
}

/**
 * Mesmo vocabulário fechado de `AppointmentNotificationReason` que
 * `LifecycleActions.tsx` traduz para o detalhe do agendamento — aqui em frases
 * inteiras, para o cartão da central. `detail` nunca chega até aqui.
 */
const REMINDER_REASON_LABELS: Record<string, string> = {
  LEAD_ALREADY_PASSED: "A antecedência do lembrete já tinha passado.",
  APPOINTMENT_VERSION_SUPERSEDED: "O agendamento mudou antes do envio.",
  APPOINTMENT_NOT_CONFIRMED: "O agendamento não estava confirmado.",
  APPOINTMENT_CANCELLED: "O agendamento foi cancelado.",
  APPOINTMENT_ALREADY_STARTED: "O atendimento já tinha começado.",
  REMINDER_CONFIGURATION_CHANGED: "A configuração de lembretes mudou.",
  CUSTOMER_WITHOUT_PHONE: "O cliente não tem telefone.",
  CONTACT_IGNORED: "O contato está na lista que a IA não responde.",
  AI_NOT_ENABLED: "A IA não estava ligada.",
  AI_SANDBOX: "O modo sandbox estava ligado.",
  CHANNEL_NOT_CONNECTED: "O WhatsApp estava desconectado.",
  TRANSPORT_FAILED: "O WhatsApp recusou o envio.",
  TRANSPORT_UNKNOWN: "Não deu para confirmar se a mensagem chegou.",
  ATTEMPTS_EXHAUSTED: "Tentamos mais de uma vez e não deu certo.",
};

/** Vocabulário fechado de `onboardingIssues` (BFF), lido aqui só para copy. */
const SETUP_ISSUE_LABELS: Record<string, string> = {
  BUSINESS_PROFILE_INCOMPLETE: "dados do negócio incompletos",
  BUSINESS_MODALITY_NOT_SELECTED: "modalidade de atendimento não escolhida",
  BUSINESS_ADDRESS_REQUIRED: "endereço do negócio pendente",
  CALENDAR_NOT_SELECTED: "fonte da agenda não escolhida",
  AI_TONE_NOT_SELECTED: "estilo da IA não escolhido",
  ACTIVE_SERVICE_REQUIRED: "nenhum serviço ativo cadastrado",
  AVAILABILITY_REQUIRED: "disponibilidade não configurada",
};

/** Onde cada pendência se resolve: o toque leva a ela, não à lista. */
const SETUP_ISSUE_HREFS: Record<string, string> = {
  BUSINESS_PROFILE_INCOMPLETE: "/configuracoes/negocio",
  BUSINESS_MODALITY_NOT_SELECTED: "/configuracoes/negocio",
  BUSINESS_ADDRESS_REQUIRED: "/configuracoes/negocio",
  CALENDAR_NOT_SELECTED: "/configuracoes/agenda",
  AI_TONE_NOT_SELECTED: "/configuracoes/ia",
  ACTIVE_SERVICE_REQUIRED: "/servicos",
  AVAILABILITY_REQUIRED: "/configuracoes/disponibilidade",
};

/** Onde cada função começa. */
const FEATURE_HREFS: Record<FeatureKey, string> = {
  LOYALTY: "/fidelidade",
  RECAP: "/fidelidade",
  REFERRAL: "/fidelidade/indicacoes",
  TIME_BUTTONS: "/configuracoes/ia",
};

const KIND_TITLES: Record<NotificationKind, string> = {
  CUSTOMER_WAITING_HUMAN: "Cliente aguardando você",
  REMINDER_FAILED: "Lembrete não enviado",
  IMPORT_COMPLETED: "Importação concluída",
  AI_APPOINTMENT_CREATED: "Agendamento criado pela IA",
  WHATSAPP_DISCONNECTED: "WhatsApp desconectado",
  AI_UNAVAILABLE: "IA indisponível",
  SETUP_INCOMPLETE: "Configuração incompleta",
  AI_ACTIVATED: "Sua IA está ativa",
  OWNER_QUESTION: "A IA precisa da sua resposta",
  CUSTOMER_CONFIRMED: "Presença confirmada",
  CUSTOMER_RESCHEDULED: "Cliente remarcou",
  CUSTOMER_CANCELLED: "Cliente cancelou",
  FEATURE_ENABLED: "Nova função liberada",
  FEATURE_DISABLED: "Função desativada",
};

/**
 * Desfecho da condição resolvida (Goal077 §2): a descrição diz como foi
 * resolvida, em vez de repetir a instrução do problema aberto. Só afirma o que
 * a condição prova: o WhatsApp volta também com a IA pausada, e a espera acaba
 * também sem ninguém ter respondido (revisão de 2026-12-25).
 */
const RESOLVED_OUTCOMES: Partial<Record<NotificationKind, string>> = {
  WHATSAPP_DISCONNECTED: "WhatsApp reconectado.",
  AI_UNAVAILABLE: "a IA voltou a responder.",
  CUSTOMER_WAITING_HUMAN: "não está mais aguardando você.",
  SETUP_INCOMPLETE: "a configuração foi concluída.",
  OWNER_QUESTION: "não precisa mais da sua resposta.",
};

function record(payload: unknown): Record<string, unknown> {
  return typeof payload === "object" && payload !== null
    ? (payload as Record<string, unknown>)
    : {};
}
function str(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}
function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
function formatShortDate(date: string): string {
  const parsed = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
  }).format(parsed);
}

export type NotificationCopy = {
  description: string;
  href: string | null;
  title: string;
};

/**
 * Título e descrição prontos para a central, a partir do `kind` fechado e do
 * `payload` que o BFF já reduziu ao que a copy precisa (PUBLIC_API_V1.md). Um
 * campo ausente ou de forma inesperada nunca quebra a tela — só empobrece a
 * frase para a versão genérica da espécie.
 */
export function notificationCopy(
  notification: Notification,
  { aiOn = false, now = new Date() }: { aiOn?: boolean; now?: Date } = {},
): NotificationCopy {
  const copy = openCopy(notification, aiOn);
  const outcome = RESOLVED_OUTCOMES[notification.kind];
  if (isResolvedCondition(notification) && outcome && notification.resolvedAt) {
    return {
      ...copy,
      description: `${resolvedWhen(notification.occurredAt, notification.resolvedAt, now)} · ${outcome}`,
    };
  }
  return copy;
}

/** Condição que o motor da central já deu por encerrada. */
export function isResolvedCondition(notification: Notification): boolean {
  return notification.shape === "CONDITION" && notification.resolvedAt !== null;
}

/** "Resolvido às 09:00", com o dia quando não é o mesmo em que aconteceu. */
function resolvedWhen(occurredAt: string, resolvedAt: string, now: Date): string {
  const clock = formatClock(resolvedAt);
  const resolved = new Date(resolvedAt);
  if (localDayKey(resolved) === localDayKey(new Date(occurredAt)))
    return `Resolvido às ${clock}`;
  const day = dayLabel(resolved, now);
  return day === "Hoje" || day === "Ontem"
    ? `Resolvido ${day.toLowerCase()} às ${clock}`
    : `Resolvido em ${day} às ${clock}`;
}

/** "Manicure, 02/01 às 18:00"; vazio na linha antiga, sem esses dados. */
function appointmentLabel(payload: Record<string, unknown>): string | null {
  const date = str(payload.date);
  const startTime = str(payload.startTime);
  if (!date || !startTime) return null;
  const when = `${formatShortDate(date)} às ${startTime}`;
  const service = str(payload.service);
  return service ? `${service}, ${when}` : when;
}

/**
 * O aviso de mudança que falhou tem título próprio (revisão de 2026-12-25): o
 * cancelamento que não chegou aparecia como "Lembrete não enviado", e a cliente
 * podia aparecer num horário que já não era dela.
 */
function changeNoticeCopy(
  payload: Record<string, unknown>,
): Pick<NotificationCopy, "description" | "title"> {
  const name = str(payload.customerName) ?? "O cliente";
  const label = appointmentLabel(payload);
  if (payload.cancelled === true) {
    return {
      description: `${name} pode não saber que o horário foi cancelado${label ? `: ${label}` : ""}. Avise por mensagem.`,
      title: "Cancelamento não avisado",
    };
  }
  return {
    description: `${name} pode não saber da mudança no agendamento${label ? `: ${label}` : ""}. Avise por mensagem.`,
    title: "Mudança não avisada",
  };
}

function openCopy(notification: Notification, aiOn: boolean): NotificationCopy {
  const payload = record(notification.payload);
  const title = KIND_TITLES[notification.kind];
  switch (notification.kind) {
    case "CUSTOMER_WAITING_HUMAN": {
      const name = str(payload.contactName) ?? "Um cliente";
      return {
        description: `${name} está esperando atendimento humano.`,
        href: notification.subjectId
          ? `/conversas/${notification.subjectId}`
          : null,
        title,
      };
    }
    case "REMINDER_FAILED": {
      const href = notification.subjectId
        ? `/agenda/agendamento?id=${notification.subjectId}`
        : null;
      if (payload.kind === "CHANGE_NOTICE")
        return { ...changeNoticeCopy(payload), href };
      const reason = str(payload.reason);
      const who = [str(payload.customerName), appointmentLabel(payload)]
        .filter(Boolean)
        .join(" · ");
      const why =
        (reason ? REMINDER_REASON_LABELS[reason] : undefined) ??
        "Não foi possível enviar o lembrete.";
      return {
        description: who ? `${who}. ${why}` : why,
        href,
        // O envio incerto não é afirmado como falha.
        title:
          reason === "TRANSPORT_UNKNOWN" ? "Lembrete sem confirmação" : title,
      };
    }
    case "OWNER_QUESTION": {
      const name = str(payload.contactName) ?? "Uma cliente";
      const question = str(payload.question);
      const conversationId = str(payload.conversationId);
      return {
        description: question
          ? `${name} quer saber: ${question}`
          : `${name} fez uma pergunta que só você responde.`,
        href: conversationId ? `/conversas/${conversationId}` : "/inicio",
        title,
      };
    }
    case "CUSTOMER_CONFIRMED":
    case "CUSTOMER_RESCHEDULED":
    case "CUSTOMER_CANCELLED": {
      const name = str(payload.customerName) ?? "A cliente";
      const label = appointmentLabel(payload);
      const did = {
        CUSTOMER_CANCELLED: "cancelou",
        CUSTOMER_CONFIRMED: "confirmou que vem",
        CUSTOMER_RESCHEDULED: "remarcou",
      }[notification.kind];
      return {
        description: label
          ? notification.kind === "CUSTOMER_RESCHEDULED"
            ? `${name} ${did}. Agora é ${label}.`
            : `${name} ${did}: ${label}.`
          : `${name} ${did}.`,
        href: notification.subjectId
          ? `/agenda/agendamento?id=${notification.subjectId}`
          : null,
        title,
      };
    }
    case "IMPORT_COMPLETED": {
      const count = num(payload.importedCount);
      return {
        description:
          count !== null
            ? `${count} registro${count === 1 ? "" : "s"} importado${count === 1 ? "" : "s"} do Minha Agenda.`
            : "Sua importação do Minha Agenda foi concluída.",
        href: "/importacao",
        title,
      };
    }
    case "AI_APPOINTMENT_CREATED": {
      const date = str(payload.date);
      const startTime = str(payload.startTime);
      return {
        description:
          date && startTime
            ? `A IA confirmou um horário para ${formatShortDate(date)} às ${startTime}.`
            : "A IA confirmou um novo horário.",
        href: notification.subjectId
          ? `/agenda/agendamento?id=${notification.subjectId}`
          : null,
        title,
      };
    }
    case "WHATSAPP_DISCONNECTED":
      return {
        description: whatsappDownCopy(aiOn),
        href: "/configuracoes/whatsapp",
        title,
      };
    case "AI_UNAVAILABLE":
      return {
        description:
          "A IA não está respondendo. As conversas seguem para atendimento humano.",
        href: "/configuracoes/ia",
        title,
      };
    case "SETUP_INCOMPLETE": {
      const issues = Array.isArray(payload.issues)
        ? payload.issues.filter(
            (value): value is string => typeof value === "string",
          )
        : [];
      const labels = issues
        .map((issue) => SETUP_ISSUE_LABELS[issue])
        .filter((value): value is string => Boolean(value));
      const hrefs = new Set(issues.map((issue) => SETUP_ISSUE_HREFS[issue]));
      const [only] = hrefs;
      return {
        description:
          labels.length > 0
            ? `Pendente: ${labels.join(", ")}.`
            : "Há uma configuração essencial pendente.",
        href: hrefs.size === 1 && only ? only : "/configuracoes",
        title,
      };
    }
    case "FEATURE_ENABLED":
    case "FEATURE_DISABLED": {
      const on = notification.kind === "FEATURE_ENABLED";
      const feature = featureKeySchema.safeParse(payload.feature);
      if (!feature.success) {
        return {
          description: on
            ? "A Avenly liberou uma função na sua conta."
            : "A Avenly desativou uma função da sua conta.",
          href: null,
          title,
        };
      }
      const { disabledText, enabledText, name } = FEATURES[feature.data];
      return {
        description: on ? enabledText : disabledText,
        href: on ? FEATURE_HREFS[feature.data] : null,
        title: on ? `${name} liberado` : `${name} desativado`,
      };
    }
    case "AI_ACTIVATED":
      // `payload` é sempre vazio (PUBLIC_API_V1.md): nenhum telefone aqui.
      return {
        description:
          "Teste real concluído. A IA passou a atender pelo WhatsApp.",
        href: "/configuracoes/ia",
        title,
      };
  }
}

/**
 * O que fazer com o WhatsApp fora, na central e na faixa da casca. Com a IA
 * pausada, reconectar não a faz voltar a responder: só cita a IA ligada.
 */
export function whatsappDownCopy(aiOn: boolean): string {
  return aiOn
    ? "Reconecte o WhatsApp para a IA voltar a responder."
    : "Reconecte o WhatsApp para voltar a receber e enviar mensagens por aqui.";
}

/** Hora "HH:MM" no fuso do navegador, como o resto da central. */
export function formatClock(value: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

/** O contador do sino como se ouve: "1 não lida", "3 não lidas". */
export function unreadNotificationsLabel(count: number): string {
  return count === 1 ? "1 não lida" : `${count} não lidas`;
}

/** O mesmo contador ao lado do item do menu, onde o número sozinho não diz. */
export function unreadNotificationsSpoken(count: number): string {
  return count === 1
    ? "1 notificação não lida"
    : `${count} notificações não lidas`;
}

export type NotificationDayGroup = {
  key: string;
  label: string;
  items: Notification[];
};

function localDayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function dayLabel(date: Date, now: Date): string {
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const key = localDayKey(date);
  if (key === localDayKey(now)) return "Hoje";
  if (key === localDayKey(yesterday)) return "Ontem";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
  }).format(date);
}

/**
 * Histórico agrupado pelo dia de `occurredAt` no fuso do navegador: "Hoje",
 * "Ontem" e, antes disso, a data curta ("15/09"). A ordem das linhas é a que
 * a rota devolveu; o grupo só junta as consecutivas do mesmo dia.
 */
export function groupNotificationsByDay(
  items: Notification[],
  now: Date = new Date(),
): NotificationDayGroup[] {
  const groups: NotificationDayGroup[] = [];
  for (const item of items) {
    const occurred = new Date(item.occurredAt);
    const key = localDayKey(occurred);
    const last = groups.at(-1);
    if (last && last.key === key) {
      last.items.push(item);
      continue;
    }
    groups.push({ key, label: dayLabel(occurred, now), items: [item] });
  }
  return groups;
}
