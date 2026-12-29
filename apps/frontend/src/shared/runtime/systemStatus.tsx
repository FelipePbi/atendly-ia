"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";

import type {
  AiStateValue,
  NotificationSummary,
  SystemStatus,
  WhatsAppStatusValue,
} from "@/data";

import { refreshFeatures } from "./features";
import { getProductServices } from "./ProductRuntime";

export type StatusFetchPhase = "error" | "loaded" | "loading";
export type StatusView = "active" | "loading" | "off" | "pending" | "unknown";

/**
 * Quatro estados visuais, nunca um default conectado: enquanto a primeira
 * resposta de `GET /v1/status` não chega, o estado é "loading"; se a
 * requisição falhar, é "unknown" — nunca "active". Só uma leitura honesta do
 * BFF (Goal014/WU-02) pode produzir "active".
 */
export function whatsappStatusView(
  phase: StatusFetchPhase,
  status?: WhatsAppStatusValue,
): StatusView {
  if (phase === "loading") return "loading";
  if (phase === "error") return "unknown";
  if (status === "CONNECTED") return "active";
  if (status === "UNKNOWN") return "unknown";
  return "off";
}

/**
 * Mesmo princípio para a IA, com uma quinta apresentação própria: `PENDING`
 * (desejado ligado, IA ainda não confirma) deixa de cair sob "off" — resíduo
 * do review014 — e passa a ter leitura distinta de desligada e de
 * indisponível (Goal018/WU-10).
 */
export function aiStatusView(
  phase: StatusFetchPhase,
  state?: AiStateValue,
): StatusView {
  if (phase === "loading") return "loading";
  if (phase === "error") return "unknown";
  if (state === "ACTIVE") return "active";
  if (state === "PENDING") return "pending";
  if (state === "UNKNOWN") return "unknown";
  return "off";
}

export type AiCardTone = "active" | "danger" | "neutral" | "warning";

export type AiCardView = {
  action: { href: string; label: string } | null;
  support: string | null;
  title: string;
  tone: AiCardTone;
};

/**
 * O que o cartão da IA na sidebar mostra (Goal085, quadro H3). A desconexão
 * confirmada do WhatsApp vem antes de qualquer estado da IA — "IA ativa" com o
 * número fora do ar seria mentira — e é a mesma prioridade da faixa da Home e
 * do banner da casca. Sem conseguir confirmar a conexão, o cartão também não
 * diz "IA ativa": com o número fora do ar e a leitura falhando, a tela mostrava
 * a IA no comando (pedido de 2026-12-27, D-243).
 */
export function aiCardView(
  ai: StatusView,
  whatsapp: StatusView,
  /** Desligada por escolha da pessoa, e não por falta de configuração. */
  paused = false,
): AiCardView {
  if (whatsapp === "off") {
    return {
      action: { href: "/configuracoes/whatsapp", label: "Reconectar" },
      support: "a IA não está atendendo",
      title: "WhatsApp desconectado",
      tone: "danger",
    };
  }
  if (whatsapp === "unknown" && ai === "active") {
    return {
      action: { href: "/configuracoes/whatsapp", label: "Verificar" },
      support: "não dá para saber se a IA está atendendo",
      title: "WhatsApp não confirmado",
      tone: "warning",
    };
  }
  switch (ai) {
    case "loading":
      return {
        action: null,
        support: null,
        title: "Verificando IA",
        tone: "neutral",
      };
    case "unknown":
      return {
        action: null,
        support: null,
        title: "IA não confirmada",
        tone: "neutral",
      };
    case "active":
      return {
        action: { href: "/configuracoes/ia", label: "Pausar" },
        support: "atendendo pelo WhatsApp",
        title: "IA ativa",
        tone: "active",
      };
    case "pending":
      return {
        action: null,
        support: null,
        title: "IA em ativação",
        tone: "warning",
      };
    default:
      return {
        action: null,
        support: null,
        title: paused ? "IA pausada" : "IA desligada",
        tone: paused ? "warning" : "danger",
      };
  }
}

/**
 * O WhatsApp está fora, ou respondemos sem conseguir confirmar que está no ar?
 * Nos dois casos nenhuma tela diz que a IA está atendendo (D-243). Falha geral
 * de leitura não entra: quem avisa dela é a faixa de conexão.
 */
export function whatsappKeepsAiOut(
  status: Pick<UseSystemStatusResult, "phase" | "whatsappView"> | null,
): boolean {
  if (!status) return false;
  return (
    status.whatsappView === "off" ||
    (status.phase === "loaded" && status.whatsappView === "unknown")
  );
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * O prazo da exclusão em palavras, a partir do vencimento que `GET /v1/status`
 * devolve — nunca contado no cliente a partir do instante do pedido.
 *
 * Mora aqui, junto das outras derivações de `/v1/status`, porque tem dois
 * consumidores: o aviso persistente do shell e a seção Conta. Duas cópias
 * poderiam mostrar prazos diferentes para a mesma exclusão, na mesma tela.
 *
 * Nas últimas 24 horas vale a hora, não o dia: a três horas do fim a tela dizia
 * "Falta 1 dia", e "termina hoje" só aparecia depois de vencido, com um
 * cancelamento que o servidor recusava (revisão de 2026-12-25).
 */
export function accountDeletionDeadline(
  dueAt: string,
  timeZone = "America/Sao_Paulo",
  now: Date = new Date(),
): { canCancel: boolean; copy: string } {
  const due = new Date(dueAt);
  const remaining = due.getTime() - now.getTime();
  if (remaining <= 0) {
    return {
      canCancel: false,
      copy: "O prazo para cancelar acabou. Os dados desta conta estão sendo apagados.",
    };
  }
  if (remaining <= MS_PER_DAY) {
    const day = new Intl.DateTimeFormat("en-CA", { timeZone });
    const time = new Intl.DateTimeFormat("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone,
    }).format(due);
    const when = day.format(due) === day.format(now) ? "hoje" : "amanhã";
    return {
      canCancel: true,
      copy: `O prazo para cancelar termina ${when}, às ${time}. Depois disso os dados são apagados sem volta.`,
    };
  }
  return {
    canCancel: true,
    copy: `Faltam ${Math.ceil(remaining / MS_PER_DAY)} dias para os dados serem apagados definitivamente.`,
  };
}

const REVALIDATE_MS = 45_000;
/**
 * Quantas leituras seguidas precisam falhar para a tela dizer que não sabe.
 * Com uma só — o celular voltando sem rede —, o Início afirmava "IA
 * indisponível" e pedia para conectar um WhatsApp conectado (revisão de
 * 2026-12-25). Até lá vale a última resposta do servidor.
 */
const FAILURES_TO_DOUBT = 3;

export type UseSystemStatusResult = {
  accountDeletion: SystemStatus["accountDeletion"] | null;
  ai: SystemStatus["ai"] | null;
  aiView: StatusView;
  phase: StatusFetchPhase;
  /**
   * O app não consegue falar com o servidor: o aparelho está sem internet ou as
   * leituras de status pararam de responder. Não diz nada sobre a IA.
   */
  connectionLost: boolean;
  /** Refaz `GET /v1/status` fora do intervalo de 45s, sem inventar estado. */
  refresh: () => void;
  whatsapp: SystemStatus["whatsapp"] | null;
  whatsappView: StatusView;
  notificationsPhase: StatusFetchPhase;
  notificationsSummary: NotificationSummary | null;
};

/**
 * Carrega `GET /v1/status` e o resumo da central de notificações
 * (`GET /v1/notifications/summary`, Goal022/WU-06) sob o mesmo tick — uma
 * montagem, um intervalo, um listener de foco. O resumo tem fase própria:
 * uma falha nele nunca deve aparentar que WhatsApp ou IA caíram, e
 * vice-versa. Ele é pedido depois do status, que é quem grava na central a
 * queda e a volta do WhatsApp e da IA: pedidos juntos, a faixa avisava e o
 * contador só acompanhava 45 s depois (revisão de 2026-12-25).
 */
function useSystemStatusPolling(): UseSystemStatusResult {
  const [phase, setPhase] = useState<StatusFetchPhase>("loading");
  const [data, setData] = useState<SystemStatus | null>(null);
  const [notificationsPhase, setNotificationsPhase] =
    useState<StatusFetchPhase>("loading");
  const [notificationsSummary, setNotificationsSummary] =
    useState<NotificationSummary | null>(null);
  const online = useOnline();
  const [reloadToken, setReloadToken] = useState(0);
  const refresh = useCallback(() => setReloadToken((token) => token + 1), []);

  useEffect(() => {
    let cancelled = false;
    let failures = 0;
    let doubts = 0;
    const controller = new AbortController();

    function load() {
      const services = getProductServices();
      void refreshFeatures();

      void services.status
        .get(controller.signal)
        .then((result) => {
          if (cancelled) return;
          failures = 0;
          doubts = result.whatsapp.status === "UNKNOWN" ? doubts + 1 : 0;
          // Uma leitura do número que falha não derruba o que a tela diz: vale
          // a última resposta, como na falha do status inteiro.
          const keep = doubts > 0 && doubts < FAILURES_TO_DOUBT;
          setData((current) =>
            keep && current
              ? { ...result, whatsapp: current.whatsapp }
              : result,
          );
          setPhase("loaded");
        })
        .catch(() => {
          if (cancelled || controller.signal.aborted) return;
          failures += 1;
          setPhase((current) =>
            current === "loaded" && failures < FAILURES_TO_DOUBT
              ? current
              : "error",
          );
        })
        .then(() => (cancelled ? undefined : loadSummary(services)));
    }

    function loadSummary(services: ReturnType<typeof getProductServices>) {
      return services.notifications
        .summary(controller.signal)
        .then((result) => {
          if (cancelled) return;
          setNotificationsSummary(result);
          setNotificationsPhase("loaded");
        })
        .catch(() => {
          if (cancelled || controller.signal.aborted) return;
          setNotificationsPhase("error");
        });
    }

    load();
    const interval = window.setInterval(load, REVALIDATE_MS);
    window.addEventListener("focus", load);
    window.addEventListener("online", load);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearInterval(interval);
      window.removeEventListener("focus", load);
      window.removeEventListener("online", load);
    };
    // `reloadToken` existe só para permitir que `refresh()` force uma nova
    // passada (ex.: depois de pedir/cancelar a exclusão de conta) sem esperar
    // os 45s do intervalo — o efeito reabre o listener/intervalo, mas o
    // estado exposto continua vindo sempre de `GET /v1/status`.
  }, [reloadToken]);

  return {
    accountDeletion: data?.accountDeletion ?? null,
    ai: data?.ai ?? null,
    aiView: aiStatusView(phase, data?.ai.state),
    connectionLost: !online || phase === "error",
    phase,
    refresh,
    whatsapp: data?.whatsapp ?? null,
    whatsappView: whatsappStatusView(phase, data?.whatsapp.status),
    notificationsPhase,
    notificationsSummary,
  };
}

function subscribeOnline(onChange: () => void): () => void {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** O aparelho tem rede? `true` no servidor e em navegador que não informa. */
function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine !== false,
    () => true,
  );
}

const SystemStatusContext = createContext<UseSystemStatusResult | null>(null);

/**
 * Único ponto de `useSystemStatusPolling` da árvore: `AppShell` monta este
 * provider uma vez (Goal018/WU-10) e tanto o próprio shell quanto a tela
 * filha (ex.: `DashboardScreen`) leem o mesmo resultado via `useSystemStatus`,
 * em vez de cada um abrir seu próprio `setInterval`/listener de `focus`.
 */
export function SystemStatusProvider({ children }: { children: ReactNode }) {
  const value = useSystemStatusPolling();
  return (
    <SystemStatusContext.Provider value={value}>
      {children}
    </SystemStatusContext.Provider>
  );
}

/** Lê o status compartilhado pelo `SystemStatusProvider` mais próximo. */
/** O mesmo estado, ou `null` fora do provider (telas montadas sozinhas). */
export function useOptionalSystemStatus(): UseSystemStatusResult | null {
  return useContext(SystemStatusContext);
}

export function useSystemStatus(): UseSystemStatusResult {
  const value = useContext(SystemStatusContext);
  if (!value) {
    throw new Error(
      "useSystemStatus must be used inside SystemStatusProvider.",
    );
  }
  return value;
}
