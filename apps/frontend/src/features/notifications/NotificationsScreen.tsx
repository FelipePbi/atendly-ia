"use client";

import Link from "next/link";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import type { Notification } from "@/data";
import { PushedBar } from "@/shared/layout/PushedBar";
import { useShellConfig } from "@/shared/layout/ShellConfig";
import { useWideLayout } from "@/shared/layout/useWideLayout";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { useSystemStatus } from "@/shared/runtime/systemStatus";
import { Skeleton, StatePanel } from "@/shared/ui/States";
import { showToast } from "@/shared/ui/toastBus";

import { NotificationPreferenceSection } from "./NotificationPreferenceSection";
import {
  formatClock,
  groupNotificationsByDay,
  isResolvedCondition,
  notificationCopy,
  notificationLevelView,
} from "./notificationViews";

const PAGE_SIZE = 20;

type NotificationListState = {
  error: boolean;
  items: Notification[] | null;
  loadingOlder: boolean;
  loadOlder: () => Promise<void>;
  /** Tira o destaque de nova de uma linha, ou de todas, sem reler a lista. */
  markShownAsRead: (id?: string) => void;
  reload: () => Promise<void>;
  total: number;
};

/**
 * Junta a primeira página relida ao que já está na tela: o que veio de "Ver
 * mais antigas" continua, e a linha que chegou nova mantém o destaque — abrir a
 * central já a marcou como lida no servidor. A condição que reabriu
 * (`occurredAt` novo) vem como o servidor diz.
 */
function mergeFirstPage(
  current: Notification[],
  page: Notification[],
): Notification[] {
  const shown = new Map(current.map((item) => [item.id, item]));
  const fresh = page.map((item) => {
    const before = shown.get(item.id);
    return before?.readAt === null && before.occurredAt === item.occurredAt
      ? { ...item, readAt: null }
      : item;
  });
  const last = page.at(-1);
  if (!last || page.length < PAGE_SIZE) return fresh;
  const ids = new Set(page.map((item) => item.id));
  return [
    ...fresh,
    ...current.filter(
      (item) => !ids.has(item.id) && item.occurredAt <= last.occurredAt,
    ),
  ];
}

/**
 * A leitura de `GET /v1/notifications` que a página e a gaveta compartilham
 * (Goal077 §3): a mesma lista, com a mesma página e o mesmo recarregamento.
 *
 * Com a central aberta, a lista é relida a cada resumo novo da casca: antes o
 * contador subia e a lista ficava parada (revisão de 2026-12-25).
 */
function useNotificationList(): NotificationListState {
  const { notificationsSummary } = useSystemStatus();
  const [items, setItems] = useState<Notification[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const load = useCallback((signal?: AbortSignal) => {
    return getProductServices()
      .notifications.list({ limit: PAGE_SIZE, offset: 0 }, signal)
      .then((result) => {
        if (signal?.aborted) return;
        setItems((current) =>
          current ? mergeFirstPage(current, result.items) : result.items,
        );
        setTotal(result.total);
        setError(false);
      })
      .catch(() => {
        if (signal?.aborted) return;
        setError(true);
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const seenSummary = useRef(notificationsSummary);
  useEffect(() => {
    if (seenSummary.current === notificationsSummary) return;
    seenSummary.current = notificationsSummary;
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, notificationsSummary]);

  async function loadOlder() {
    if (!items || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const result = await getProductServices().notifications.list({
        limit: PAGE_SIZE,
        offset: items.length,
      });
      setItems((current) => {
        const ids = new Set(current?.map((item) => item.id));
        return [
          ...(current ?? []),
          ...result.items.filter((item) => !ids.has(item.id)),
        ];
      });
      setTotal(result.total);
    } catch {
      showToast("Não foi possível carregar as mais antigas.", "danger");
    } finally {
      setLoadingOlder(false);
    }
  }

  const markShownAsRead = useCallback((id?: string) => {
    const readAt = new Date().toISOString();
    setItems(
      (current) =>
        current?.map((item) =>
          item.readAt === null && (id === undefined || item.id === id)
            ? { ...item, readAt }
            : item,
        ) ?? null,
    );
  }, []);

  return {
    // Uma releitura que falha não apaga a lista que já está na tela.
    error: error && !items,
    items,
    loadingOlder,
    loadOlder,
    markShownAsRead,
    reload: () => load(),
    total,
  };
}

/**
 * Ver é ler (pedido de 2026-10-12): assim que a lista aparece, cada não lida
 * visível é marcada como lida pelo próprio `id`, todas num pedido só — nunca
 * `{ all: true }`, que levaria junto o que chegou depois da leitura ou ficou
 * além da primeira página. O destaque de não lida continua enquanto a pessoa olha, para ela ver
 * o que é novo.
 *
 * O contador da casca (badge da sidebar, ponto do sino da Home) muda quando a
 * gaveta fecha ou a página é deixada: depois que as marcações terminam, o
 * resumo é relido do BFF — nunca zerado por conta própria. Se a marcação
 * falhar, o resumo relido continua contando a não lida.
 */
function useMarkVisibleAsRead(items: Notification[] | null) {
  const { refresh } = useSystemStatus();
  const marking = useRef<{ pending: Promise<unknown>; requested: Set<string> }>(
    {
      pending: Promise.resolve(),
      requested: new Set(),
    },
  );

  useEffect(() => {
    if (!items) return;
    const state = marking.current;
    // A condição que reabre é a mesma linha com `occurredAt` novo.
    const unread = items.filter(
      (item) =>
        item.readAt === null &&
        !state.requested.has(`${item.id}@${item.occurredAt}`),
    );
    if (unread.length === 0) return;
    const notifications = getProductServices().notifications;
    for (const item of unread)
      state.requested.add(`${item.id}@${item.occurredAt}`);
    state.pending = Promise.allSettled([
      state.pending,
      notifications.markRead({ ids: unread.map(({ id }) => id) }),
    ]);
  }, [items]);

  useEffect(() => {
    const state = marking.current;
    return () => {
      if (state.requested.size === 0) return;
      void state.pending.then(() => refresh());
    };
  }, [refresh]);
}

/**
 * Central de notificações (Goal022/WU-07, Goal077): três níveis distintos,
 * não lida destacada, marcar uma/todas como lidas, condição resolvida dizendo
 * como foi resolvida (nunca some da lista), histórico agrupado por dia e a
 * preferência de agendamento criado pela IA — esta última só aqui, nunca na
 * gaveta. O contador vem sempre do resumo do BFF, nunca de soma local. Abrir já
 * marca as não lidas visíveis (`useMarkVisibleAsRead`).
 */
export function NotificationsScreen() {
  const list = useNotificationList();
  useMarkVisibleAsRead(list.items);
  const wide = useWideLayout();

  useShellConfig({
    active: "notificacoes",
    loading: !list.items && !list.error,
    module: "settings",
    pushed: !wide,
    title: "Notificações",
  });

  if (!list.items && !list.error) {
    return (
      <Page pushed={!wide}>
        <NotificationsLoading />
      </Page>
    );
  }

  if (list.error || !list.items) {
    return (
      <Page pushed={!wide}>
        <NotificationsUnavailable onRetry={() => void list.reload()} />
      </Page>
    );
  }

  return (
    <Page
      pushed={!wide}
    >
      <NotificationHistory items={list.items} list={list} />
      <NotificationPreferenceSection />
    </Page>
  );
}

/**
 * O conteúdo da gaveta (Goal077 §3): a mesma lista e as mesmas mutações da
 * página, sem a preferência — que fica só em `/notificacoes`, alcançável pelo
 * link do rodapé.
 */
export function NotificationsDrawerContent({
  onNavigate,
}: {
  onNavigate: () => void;
}) {
  const list = useNotificationList();
  useMarkVisibleAsRead(list.items);

  return (
    <div className="notifications-drawer-body">
      {!list.items && !list.error ? (
        <NotificationsLoading />
      ) : list.error || !list.items ? (
        <NotificationsUnavailable onRetry={() => void list.reload()} />
      ) : (
        <NotificationHistory items={list.items} list={list} />
      )}
      <footer className="notifications-drawer-footer">
        <Link href="/notificacoes#preferencias" onClick={onNavigate}>
          Preferências de notificação
        </Link>
      </footer>
    </div>
  );
}

function NotificationsLoading() {
  return (
    <div aria-busy="true" className="notifications-panel">
      <Skeleton style={{ width: "60%", height: 20 }} />
      <Skeleton style={{ width: "100%", height: 72 }} />
      <Skeleton style={{ width: "100%", height: 72 }} />
    </div>
  );
}

function NotificationsUnavailable({ onRetry }: { onRetry: () => void }) {
  return (
    <StatePanel
      actionLabel="Tentar de novo"
      description="Nada foi alterado. Tente carregar a página novamente."
      icon="alert"
      onAction={onRetry}
      title="Notificações indisponíveis"
      tone="error"
    />
  );
}

function NotificationHistory({
  items,
  list,
}: {
  items: Notification[];
  list: NotificationListState;
}) {
  const { ai, notificationsSummary, refresh } = useSystemStatus();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  async function markOne(id: string) {
    setBusyId(id);
    try {
      await getProductServices().notifications.markRead({ id });
      list.markShownAsRead(id);
      refresh();
    } catch {
      showToast("Não foi possível marcar como lida. Tente de novo.", "danger");
    } finally {
      setBusyId(null);
    }
  }

  async function markAll() {
    setMarkingAll(true);
    try {
      await getProductServices().notifications.markRead({ all: true });
      list.markShownAsRead();
      refresh();
    } catch {
      showToast("Não foi possível marcar como lidas. Tente de novo.", "danger");
    } finally {
      setMarkingAll(false);
    }
  }

  // Também quando as não lidas ficaram além das linhas da tela: sem o botão, o
  // contador travava em "9+" para sempre (revisão de 2026-12-25).
  const hasUnread =
    items.some((item) => item.readAt === null) ||
    (items.length > 0 && (notificationsSummary?.unreadCount ?? 0) > 0);

  return (
    <>
      {hasUnread && (
        <div className="notifications-panel-header">
          <button
            aria-busy={markingAll || undefined}
            className="notifications-mark-all"
            disabled={markingAll}
            onClick={() => void markAll()}
            type="button"
          >
            Marcar lidas
          </button>
        </div>
      )}
      {items.length === 0 ? (
        <NotificationsEmpty />
      ) : (
        <div className="notifications-days">
          {groupNotificationsByDay(items).map((group) => (
            <section className="notifications-day" key={group.key}>
              <h3 className="notifications-day-title">{group.label}</h3>
              <ul className="notifications-list">
                {group.items.map((item) => (
                  <NotificationRow
                    aiOn={ai?.desiredEnabled === true}
                    busy={busyId === item.id}
                    key={item.id}
                    notification={item}
                    onMarkRead={() => void markOne(item.id)}
                  />
                ))}
              </ul>
            </section>
          ))}
          {list.total > items.length && (
            <button
              aria-busy={list.loadingOlder || undefined}
              className="btn btn-secondary notifications-older"
              disabled={list.loadingOlder}
              onClick={() => void list.loadOlder()}
              type="button"
            >
              {list.loadingOlder ? "Carregando…" : "Ver mais antigas"}
            </button>
          )}
        </div>
      )}
    </>
  );
}

/**
 * O vazio do quadro NT2, o mesmo na página e na gaveta. A pílula só confirma o
 * que o status compartilhado já provou: IA e WhatsApp `active`. Qualquer outro
 * estado, inclusive a leitura ainda em curso ou com erro, a deixa de fora.
 */
function NotificationsEmpty() {
  const { aiView, whatsappView } = useSystemStatus();
  const allClear = aiView === "active" && whatsappView === "active";

  return (
    <div className="notifications-empty">
      <div aria-hidden="true" className="notifications-empty-halo">
        <span className="notifications-empty-ring" />
        <span className="notifications-empty-disc">
          <svg
            fill="none"
            height="28"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.75"
            viewBox="0 0 24 24"
            width="28"
          >
            <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
            <path d="M10 20a2 2 0 0 0 4 0" />
          </svg>
        </span>
      </div>
      <div className="notifications-empty-text">
        <h3>Nada por aqui</h3>
        <p>
          Avisamos quando algo precisar de você: uma cliente aguardando, o
          WhatsApp desconectado ou um lembrete que não foi enviado.
        </p>
      </div>
      {allClear && (
        <span className="notifications-empty-pill">
          <span aria-hidden="true" className="notifications-empty-pill-dot" />
          IA ativa · tudo em ordem
        </span>
      )}
    </div>
  );
}

function NotificationRow({
  aiOn,
  busy,
  notification,
  onMarkRead,
}: {
  /** A IA está ligada: só assim a linha pode dizer que ela volta a responder. */
  aiOn: boolean;
  busy: boolean;
  notification: Notification;
  onMarkRead: () => void;
}) {
  const level = notificationLevelView(notification.level);
  const copy = notificationCopy(notification, { aiOn });
  const unread = notification.readAt === null;
  const resolved = isResolvedCondition(notification);

  const body = (
    <div className="notifications-row-body">
      <div className="notifications-row-top">
        <strong className="notifications-row-title">{copy.title}</strong>
        <span className="notifications-row-time">
          {formatClock(notification.occurredAt)}
        </span>
      </div>
      <p>{copy.description}</p>
    </div>
  );

  return (
    <li
      aria-label={`${level.label}: ${copy.title}${resolved ? " (resolvido)" : ""}`}
      className={`notifications-row ${level.className}${unread ? " is-unread" : ""}${resolved ? " is-resolved" : ""}`}
    >
      <NotificationMarker
        levelClassName={level.className}
        resolved={resolved}
      />
      {copy.href ? (
        <Link className="notifications-row-link" href={copy.href}>
          {body}
        </Link>
      ) : (
        body
      )}
      {unread && (
        <button
          aria-busy={busy || undefined}
          aria-label="Marcar como lida"
          className="notifications-unread-dot"
          disabled={busy}
          onClick={onMarkRead}
          type="button"
        >
          <span aria-hidden="true" />
        </button>
      )}
    </li>
  );
}

/**
 * O marcador do quadro NT1, sempre com forma própria além da cor: ponto para
 * informativa e atenção (a atenção não lida ganha também a faixa da linha),
 * triângulo para crítica e círculo com visto para a condição resolvida.
 */
function NotificationMarker({
  levelClassName,
  resolved,
}: {
  levelClassName: string;
  resolved: boolean;
}) {
  const stroke = {
    fill: "none",
    stroke: "currentColor",
    strokeLinecap: "round",
    strokeLinejoin: "round",
    viewBox: "0 0 24 24",
  } as const;
  let mark: ReactNode;
  if (resolved) {
    mark = (
      <span aria-hidden="true" className="notifications-level-dot is-resolved">
        <svg {...stroke} height="11" strokeWidth="3" width="11">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      </span>
    );
  } else if (levelClassName === "is-critical") {
    mark = (
      <svg
        {...stroke}
        aria-hidden="true"
        className="notifications-level-dot is-critical"
        height="18"
        strokeWidth="1.75"
        width="18"
      >
        <path d="M12 4 21 20H3z" />
        <path d="M12 10v4M12 17v.5" />
      </svg>
    );
  } else {
    mark = (
      <span
        aria-hidden="true"
        className={`notifications-level-dot ${levelClassName}`}
      />
    );
  }
  return <span className="notifications-marker">{mark}</span>;
}

function Page({
  children,
  pushed,
}: {
  children: ReactNode;
  pushed: boolean;
}) {
  return (
    <section
      className={`notifications-page${pushed ? " is-pushed" : ""}`}
    >
      {pushed ? (
        <PushedBar
          backHref="/inicio"
          backLabel="Voltar para o início"
          title="Notificações"
        />
      ) : (
        <header className="notifications-header">
          <h1>Notificações</h1>
        </header>
      )}
      {children}
    </section>
  );
}
