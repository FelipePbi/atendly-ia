"use client";

import clsx from "clsx";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { useLoyaltyAccess } from "@/features/loyalty/loyaltyAccess";
import {
  NotificationsDrawerProvider,
  useNotificationsDrawer,
} from "@/features/notifications/NotificationsDrawer";
import {
  unreadNotificationsSpoken,
  whatsappDownCopy,
} from "@/features/notifications/notificationViews";
import { Icon } from "@/shared/icons/Icon";
import { GlideGroup } from "@/shared/motion/GlideGroup";
import { useLeaveGhost } from "@/shared/motion/leaveGhost";
import {
  useScreenArrival,
  useScreenTransitions,
} from "@/shared/motion/screenTransitions";
import {
  ConversationAlertsProvider,
  useConversationAlerts,
} from "@/shared/runtime/conversationAlerts";
import {
  getProductServices,
  useProductRuntime,
} from "@/shared/runtime/ProductRuntime";
import {
  accountDeletionDeadline,
  aiCardView,
  type StatusView,
  SystemStatusProvider,
  useSystemStatus,
} from "@/shared/runtime/systemStatus";
import { Brand } from "@/shared/ui/Brand";
import { Dialog } from "@/shared/ui/Dialog";
import { MessageAlertHost } from "@/shared/ui/MessageAlertHost";
import { ToastHost } from "@/shared/ui/ToastHost";

import {
  BottomNavMenuButtons,
  useBottomNavTabCount,
} from "./BottomNavOverflow";
import { MoreMenu } from "./MoreMenu";
import {
  BOTTOM_NAV_DESTINATIONS,
  bottomNavFitsAll,
  bottomNavMinWidth,
  bottomNavOverflow,
  bottomNavSectionOf,
  isDestinationActive,
  NOTIFICATIONS_DESTINATION,
  notificationsBadgeLabel,
  SETTINGS_DESTINATION,
  SIDEBAR_DESTINATIONS,
  unreadConversationsLabel,
  withLoyalty,
} from "./navigation";
import type { ShellConfig } from "./ShellConfig";
import { useStatusBannerSnooze } from "./statusBannerSnooze";
import { useWideLayout } from "./useWideLayout";

export type {
  PlatformSection,
  ShellContextualAction,
  ShellModule,
} from "./navigation";
export { SHELL_MODULES } from "./navigation";

export type AppShellProps = ShellConfig & {
  children: ReactNode;
};

/**
 * `SystemStatusProvider` monta o único poller de `GET /v1/status` da árvore
 * (Goal018/WU-10): o chrome do shell e a tela filha (ex.: `DashboardScreen`)
 * leem o mesmo resultado via `useSystemStatus`, em vez de cada um abrir seu
 * próprio `setInterval`/listener de `focus`.
 *
 * `NotificationsDrawerProvider` monta a gaveta da central (Goal077 §3): o
 * item "Notificações" da sidebar e o sino da Home abrem a mesma gaveta.
 *
 * `ConversationAlertsProvider` (D-195) lê as conversas não lidas: o contador
 * de "Conversas" na navegação e o aviso de mensagem nova no topo.
 */
export function AppShell(props: AppShellProps) {
  return (
    <SystemStatusProvider>
      <ConversationAlertsProvider>
        <NotificationsDrawerProvider>
          <AppShellChrome {...props} />
        </NotificationsDrawerProvider>
      </ConversationAlertsProvider>
    </SystemStatusProvider>
  );
}

function AppShellChrome({
  action,
  active,
  children,
  loading = false,
  mainClassName,
  module,
  pushed = false,
  pushedWide = false,
  showBottomNav: showBottomNavConfig = true,
  title,
  whatsappInBand = false,
}: AppShellProps) {
  const wide = useWideLayout();
  const hideTabBar = pushed && (!wide || pushedWide);
  const showBottomNav = showBottomNavConfig && !hideTabBar;
  const router = useRouter();
  const pathname = usePathname();
  useScreenTransitions(pathname, router);
  const { session, setUnauthenticated } = useProductRuntime();
  const status = useSystemStatus();
  const notificationsDrawer = useNotificationsDrawer();
  const [accountOpen, setAccountOpen] = useState(false);
  // "Mais" do celular e do tablet: modal centralizado e compacto (2026-10-18).
  const [moreOpen, setMoreOpen] = useState(false);
  const closeMore = useCallback(() => setMoreOpen(false), []);
  // Quantos destinos cabem na barra inferior nesta largura (D-194).
  const bottomTabCount = useBottomNavTabCount();
  const bottomSection = bottomNavSectionOf(active);
  // Retorno vira Fidelidade só na conta que a enxerga (D-247).
  const loyalty = useLoyaltyAccess() === true;
  const isCurrent = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const accountPanelRef = useRef<HTMLDivElement>(null);
  useLeaveGhost(accountPanelRef, accountOpen);
  // O menu da conta fecha ao clicar fora dele (pedido de 2026-10-16), como
  // fecha pelo próprio botão e pelo Esc.
  useEffect(() => {
    if (!accountOpen) return;
    function closeOutside(event: PointerEvent) {
      if (!accountMenuRef.current?.contains(event.target as Node))
        setAccountOpen(false);
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [accountOpen]);
  const mainRef = useRef<HTMLElement>(null);
  useScreenArrival({ loading, mainRef, pathname });
  const frameRef = useRef<HTMLDivElement>(null);
  const firstRender = useRef(true);

  const styleModule =
    module === "system" || module === "migration" ? "settings" : module;
  const shellClass = styleModule ? `${styleModule}-shell` : "platform-shell";
  const bottomNavClass =
    module === "dashboard"
      ? "dashboard-bottom-nav"
      : `${styleModule ?? "platform"}-bottom-nav`;
  const mainClass = mainClassName ?? `${styleModule ?? "platform"}-main`;
  const businessName =
    session?.businessProfile?.businessName ??
    session?.tenant.name ??
    "Seu negócio";
  const accountLabel =
    session?.user.name?.trim() || session?.user.email || "Conta principal";
  const notificationsBadge = notificationsBadgeLabel(
    status.notificationsSummary?.unreadCount ?? 0,
  );
  const notificationsBadgeSpoken = unreadNotificationsSpoken(
    status.notificationsSummary?.unreadCount ?? 0,
  );
  const unreadConversations =
    useConversationAlerts()?.unreadConversations ?? 0;
  const conversationsBadge = notificationsBadgeLabel(unreadConversations);
  const conversationsBadgeSpoken = unreadConversationsLabel(unreadConversations);
  const whatsappDisconnected = status.whatsappView === "off";
  // Sem falar com o servidor não se afirma nada da IA: a faixa é a da conexão
  // (revisão de 2026-12-25: sem internet no celular, dizia "IA indisponível").
  const connectionLost = status.connectionLost;
  const aiUnavailable =
    !connectionLost &&
    (status.aiView === "pending" || status.aiView === "unknown");
  const aiOn = status.ai?.desiredEnabled === true;
  // Goal025 §7: o aviso persistente do prazo de exclusão. Vem do mesmo
  // `GET /v1/status` que os outros dois banners, e não de um segundo estado
  // inventado no cliente — `dueAt` é o vencimento que o servidor devolve.
  // Enquanto a resposta não chega, `accountDeletion` é `null` e não há banner:
  // anunciar exclusão por suposição seria pior que não anunciar.
  const deletionDueAt =
    status.accountDeletion?.status === "SCHEDULED"
      ? status.accountDeletion.dueAt
      : null;
  const [whatsappBannerHidden, hideWhatsappBanner] = useStatusBannerSnooze(
    "whatsapp-disconnected",
  );
  const [aiBannerHidden, hideAiBanner] =
    useStatusBannerSnooze("ai-unavailable");
  const showWhatsappBanner =
    !deletionDueAt &&
    !connectionLost &&
    whatsappDisconnected &&
    !whatsappInBand &&
    !whatsappBannerHidden;
  const showAiBanner = !deletionDueAt && aiUnavailable && !aiBannerHidden;
  // Modo sandbox (D-199): lembrete discreto e sem "ocultar" enquanto estiver
  // ligado, para ninguém esquecer que as mensagens não estão saindo. Só com
  // leitura confirmada: `null` (IA sem resposta) não afirma nada.
  const sandboxOn = status.ai?.sandboxEnabled === true;
  // Quem está na tela é a administração da Avenly, com senha temporária
  // (D-259): o aviso não se oculta, para ninguém esquecer de quem é a conta.
  const supportUntil = session?.supportAccess?.expiresAt;
  const statusLayerRef = useRef<HTMLDivElement>(null);
  useShellStatusHeight(
    frameRef,
    statusLayerRef,
    Boolean(
      supportUntil ||
        deletionDueAt ||
        connectionLost ||
        showWhatsappBanner ||
        showAiBanner ||
        sandboxOn,
    ),
  );
  // O aviso ocultado sai da árvore: o foco não pode ficar num botão que sumiu.
  const hideBanner = (hide: () => void) => () => {
    hide();
    mainRef.current?.focus();
  };

  useEffect(() => {
    document.title = title ? `${title} · Avenly` : "Avenly";
  }, [title]);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    mainRef.current?.focus();
  }, [pathname]);

  async function logout() {
    await getProductServices()
      .auth.logout()
      .catch(() => undefined);
    setUnauthenticated();
    router.replace("/login");
  }

  return (
    <>
      <a className="skip-link" href="#main-content">
        Ir para o conteúdo
      </a>
      <div
        className={clsx(
          shellClass,
          "app-frame",
          mainClassName === "conversation-detail-main" &&
            "conversation-detail-shell",
          hideTabBar && "is-pushed",
        )}
        ref={frameRef}
      >
        <aside className="sidebar" aria-label="Navegação da aplicação">
          <div className="sidebar-brand">
            <Brand signature="check" />
          </div>
          <GlideGroup
            aria-label="Navegação principal"
            as="nav"
            className="nav"
          >
            {withLoyalty(SIDEBAR_DESTINATIONS, loyalty).map((item) => (
              <Link
                className={clsx(
                  "nav-item",
                  isDestinationActive(item.section, active) && "is-active",
                )}
                href={item.href}
                key={item.section}
                aria-current={
                  isDestinationActive(item.section, active) ? "page" : undefined
                }
              >
                <Icon name={item.icon} />
                <span>{item.label}</span>
                {item.section === "conversas" && conversationsBadge && (
                  <>
                    <span
                      aria-hidden="true"
                      className="badge-count"
                      key={conversationsBadge}
                    >
                      {conversationsBadge}
                    </span>
                    <span className="sr-only">
                      , {conversationsBadgeSpoken}
                    </span>
                  </>
                )}
              </Link>
            ))}
            <Link
              className={clsx(
                "nav-item",
                active === SETTINGS_DESTINATION.section && "is-active",
              )}
              href={SETTINGS_DESTINATION.href}
              aria-current={
                active === SETTINGS_DESTINATION.section ? "page" : undefined
              }
            >
              <Icon name={SETTINGS_DESTINATION.icon} />
              <span>{SETTINGS_DESTINATION.label}</span>
            </Link>
            {/*
              A sidebar só aparece a partir de 1100 px, e o clique no item abre
              a central sobre a tela em vez de navegar (Goal077 §3). Continua
              link para /notificacoes — abrir em nova aba e o destino atual
              seguem funcionando. Divergência declarada frente ao protótipo,
              que não tem o item: sem ele a central ficaria inalcançável fora
              da Home.
            */}
            <Link
              className={clsx(
                "nav-item",
                active === "notificacoes" && "is-active",
              )}
              href={NOTIFICATIONS_DESTINATION.href}
              onClick={(event) => {
                if (
                  !notificationsDrawer ||
                  active === "notificacoes" ||
                  event.button !== 0 ||
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey ||
                  event.altKey
                ) {
                  return;
                }
                event.preventDefault();
                notificationsDrawer.open();
              }}
              aria-haspopup={active === "notificacoes" ? undefined : "dialog"}
              aria-current={active === "notificacoes" ? "page" : undefined}
            >
              <Icon name={NOTIFICATIONS_DESTINATION.icon} />
              <span>{NOTIFICATIONS_DESTINATION.label}</span>
              {notificationsBadge && (
                <>
                  <span aria-hidden="true" className="badge-count">
                    {notificationsBadge}
                  </span>
                  <span className="sr-only">, {notificationsBadgeSpoken}</span>
                </>
              )}
            </Link>
          </GlideGroup>
          <div className="sidebar-bottom">
            <IaCard
              aiView={status.aiView}
              paused={Boolean(status.ai?.pausedAt)}
              whatsappView={status.whatsappView}
            />
            <div
              className="dropdown sidebar-account-menu"
              ref={accountMenuRef}
              onKeyDown={(event) => {
                if (event.key !== "Escape" || !accountOpen) return;
                event.preventDefault();
                setAccountOpen(false);
                event.currentTarget
                  .querySelector<HTMLButtonElement>(".account-button")
                  ?.focus();
              }}
            >
              <button
                className="account-button business-context"
                type="button"
                onClick={() => setAccountOpen((value) => !value)}
                aria-expanded={accountOpen}
                aria-controls="account-menu"
              >
                <span className="avatar" aria-hidden="true">
                  {initials(accountLabel)}
                </span>
                <span className="account-names">
                  <span className="account-person">{accountLabel}</span>
                  <span className="business-name">
                    <strong>{businessName}</strong>
                  </span>
                </span>
              </button>
              {accountOpen && (
                <div className="menu" id="account-menu" ref={accountPanelRef}>
                  <Link
                    className="menu-item"
                    href="/configuracoes/conta"
                    onClick={() => setAccountOpen(false)}
                  >
                    Minha conta
                  </Link>
                  <div className="menu-divider" />
                  <button
                    className="menu-item danger"
                    type="button"
                    onClick={() => {
                      setAccountOpen(false);
                      void logout();
                    }}
                  >
                    Sair
                  </button>
                </div>
              )}
            </div>
          </div>
        </aside>
        <main
          className={mainClass}
          id="main-content"
          ref={mainRef}
          tabIndex={-1}
        >
          {/* Os avisos ocupam o topo da área de conteúdo e empurram a tela:
              flutuando por cima (2026-10-12), tapavam botões do topo das
              telas (bug de 2026-10-16). A altura da camada vai para
              `--shell-status-h`, que as telas de altura cheia descontam. */}
          {(supportUntil ||
            deletionDueAt ||
            connectionLost ||
            showWhatsappBanner ||
            showAiBanner ||
            sandboxOn) && (
            <div className="shell-status-layer" ref={statusLayerRef}>
              {sandboxOn && (
                <Link
                  className="shell-sandbox-chip"
                  href="/configuracoes/ia#modo-sandbox"
                >
                  <Icon name="shield" />
                  <span>
                    <strong>Modo sandbox:</strong> mensagens não saem para
                    clientes
                  </span>
                </Link>
              )}
              {supportUntil && (
                <PersistentStatusBanner
                  text={`Você está na conta de ${businessName} até ${supportTime(supportUntil)}. O que fizer aqui vale de verdade.`}
                  title="Acesso de suporte da Avenly"
                  actionLabel="Sair da conta"
                  onAction={() => void logout()}
                />
              )}
              {deletionDueAt && (
                <PersistentStatusBanner
                  text={accountDeletionBannerCopy(
                    deletionDueAt,
                    session?.businessProfile?.timezone,
                  )}
                  title="Exclusão de conta agendada"
                  href="/configuracoes/conta"
                  linkLabel="Ver exclusão da conta"
                />
              )}
              {connectionLost && (
                <PersistentStatusBanner
                  text="Confira sua internet. A tela mostra a última informação que chegou."
                  title="Sem conexão com a Avenly"
                  actionLabel="Tentar de novo"
                  onAction={status.refresh}
                />
              )}
              {showWhatsappBanner && (
                <PersistentStatusBanner
                  text={whatsappDownCopy(aiOn)}
                  title={
                    aiOn
                      ? "Atendimento automático parado"
                      : "WhatsApp desconectado"
                  }
                  href="/configuracoes/whatsapp"
                  linkLabel="Reconectar WhatsApp"
                  onHide={hideBanner(hideWhatsappBanner)}
                />
              )}
              {showAiBanner && (
                <PersistentStatusBanner
                  text="A IA não está respondendo. As conversas seguem para atendimento humano."
                  title="IA indisponível"
                  href="/configuracoes/ia"
                  linkLabel="Ver configurações da IA"
                  onHide={hideBanner(hideAiBanner)}
                />
              )}
            </div>
          )}
          {children}
        </main>
        {/* Avisos flutuantes numa coluna só (D-195): mensagem nova em cima,
            toasts embaixo, sem sobrepor. */}
        <div className="shell-float-layer">
          <MessageAlertHost />
          <ToastHost />
        </div>
        {showBottomNav && action && (
          <Link className="fab" href={action.href} aria-label={action.label}>
            <Icon name={action.icon} />
          </Link>
        )}
        {showBottomNav && (
          <nav className={bottomNavClass} aria-label="Navegação principal">
            {withLoyalty(BOTTOM_NAV_DESTINATIONS, loyalty).map((item) => (
              <Link
                className={clsx(
                  "bottom-nav-item",
                  isDestinationActive(item.section, bottomSection) &&
                    "is-active",
                )}
                data-bottom-from={bottomNavMinWidth(item.section) || undefined}
                href={item.href}
                key={item.section}
                aria-current={
                  isDestinationActive(item.section, bottomSection)
                    ? "page"
                    : undefined
                }
              >
                <Icon name={item.icon} />
                <span>{item.label}</span>
                {item.section === "notificacoes" && notificationsBadge && (
                  <>
                    <span aria-hidden="true" className="badge-count">
                      {notificationsBadge}
                    </span>
                    <span className="sr-only">
                      , {notificationsBadgeSpoken}
                    </span>
                  </>
                )}
                {item.section === "conversas" && conversationsBadge && (
                  <>
                    <span
                      aria-hidden="true"
                      className="bottom-nav-badge"
                      key={conversationsBadge}
                    >
                      {conversationsBadge}
                    </span>
                    <span className="sr-only">
                      , {conversationsBadgeSpoken}
                    </span>
                  </>
                )}
              </Link>
            ))}
            <BottomNavMenuButtons
              accountInitials={initials(accountLabel)}
              active={active}
              expanded={moreOpen}
              onOpen={() => setMoreOpen(true)}
              tabCount={bottomTabCount}
            />
          </nav>
        )}
      </div>
      <Dialog
        onClose={closeMore}
        open={moreOpen}
        title={bottomNavFitsAll(bottomTabCount) ? "Conta" : "Mais"}
      >
        <MoreMenu
          conversationsBadge={conversationsBadge}
          conversationsBadgeSpoken={conversationsBadgeSpoken}
          isCurrent={isCurrent}
          notificationsBadge={notificationsBadge}
          notificationsBadgeSpoken={notificationsBadgeSpoken}
          onLogout={() => void logout()}
          onNavigate={closeMore}
          shortcuts={withLoyalty(bottomNavOverflow(bottomTabCount), loyalty)}
        />
      </Dialog>
    </>
  );
}

/** Os atalhos em destaque no topo da folha "Mais" do celular. */


/** O prazo da Conta, com o caminho para cancelar enquanto ainda dá. */
function accountDeletionBannerCopy(dueAt: string, timeZone?: string): string {
  const { canCancel, copy } = accountDeletionDeadline(dueAt, timeZone);
  return canCancel ? `${copy} Cancele em Configurações → Conta.` : copy;
}

/**
 * Publica a altura da camada de avisos em `--shell-status-h` na casca. As
 * telas de altura cheia (`100dvh`) descontam esse valor: o aviso empurra a
 * tela sem fazê-la rolar. Sem aviso, a variável sai e vale o `0px` do CSS.
 * `--shell-status-seen` é a parte dela que ainda está à vista: some conforme a
 * página rola, e a coluna fixa ao lado cresce junto até o fim da tela.
 * Medida antes da pintura, para a tela não piscar com a altura cheia.
 */
function useShellStatusHeight(
  frameRef: RefObject<HTMLDivElement | null>,
  layerRef: RefObject<HTMLDivElement | null>,
  visible: boolean,
) {
  useLayoutEffect(() => {
    const frame = frameRef.current;
    const layer = layerRef.current;
    if (!visible || !frame || !layer) return;
    let seen = -1;
    const publishSeen = () => {
      const { bottom, height } = layer.getBoundingClientRect();
      const next = Math.min(height, Math.max(0, bottom));
      if (next === seen) return;
      seen = next;
      frame.style.setProperty("--shell-status-seen", `${next}px`);
    };
    const publish = () => {
      frame.style.setProperty(
        "--shell-status-h",
        `${layer.getBoundingClientRect().height}px`,
      );
      publishSeen();
    };
    publish();
    window.addEventListener("scroll", publishSeen, { passive: true });
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(publish);
    observer?.observe(layer);
    return () => {
      observer?.disconnect();
      window.removeEventListener("scroll", publishSeen);
      frame.style.removeProperty("--shell-status-h");
      frame.style.removeProperty("--shell-status-seen");
    };
  }, [frameRef, layerRef, visible]);
}

/**
 * Deriva de `/v1/status` (via `useSystemStatus`, mesmo tick do shell), não da
 * central de notificações: o banner afirma a condição agora, a central guarda
 * desde quando e até quando (Goal022/WU-08). A frase nunca repete a dos chips
 * de estado da sidebar (`IaCard`), que são "IA desligada" / "IA em ativação"
 * / etc.
 */
/** No relógio de quem dá o suporte, não no do negócio. */
function supportTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function PersistentStatusBanner({
  onHide,
  text,
  title,
  ...action
}: {
  /**
   * Sem `onHide`, o aviso não se oculta (exclusão de conta agendada, sem
   * conexão) e o texto fica à vista também no celular: é onde está o prazo.
   */
  onHide?: () => void;
  text: string;
  title: string;
} & (
  | { href: string; linkLabel: string }
  | { actionLabel: string; onAction: () => void }
)) {
  return (
    <div
      className={clsx(
        "alert alert-error shell-status-banner",
        onHide && "is-hideable",
      )}
      role="alert"
    >
      <Icon name="alert" />
      <div className="shell-status-copy">
        <p className="alert-title">{title}</p>
        <p className="alert-text">{text}</p>
      </div>
      <div className="shell-status-actions">
        {"href" in action ? (
          <Link
            className="btn btn-secondary shell-status-link"
            href={action.href}
          >
            {action.linkLabel}
          </Link>
        ) : (
          <button
            className="btn btn-secondary shell-status-link"
            onClick={action.onAction}
            type="button"
          >
            {action.actionLabel}
          </button>
        )}
        {onHide && (
          <button className="shell-status-hide" onClick={onHide} type="button">
            Ocultar por 1h
          </button>
        )}
      </div>
    </div>
  );
}

function IaCard({
  aiView,
  paused,
  whatsappView,
}: {
  aiView: StatusView;
  paused: boolean;
  whatsappView: StatusView;
}) {
  const card = aiCardView(aiView, whatsappView, paused);
  const disconnected = whatsappView === "off";
  const action = card.action && (
    <Link className="ia-card-action" href={card.action.href}>
      {card.action.label}
    </Link>
  );
  return (
    <div className={clsx("ia-card", disconnected && "is-disconnected")}>
      {disconnected ? (
        <Icon className="ia-card-ban" name="ban" />
      ) : (
        <span
          className={clsx(
            "ia-dot",
            card.tone === "active" ? "is-active" : card.tone,
          )}
          aria-hidden="true"
        />
      )}
      <div className="ia-card-text" role="status">
        <span className="ia-card-title">{card.title}</span>
        {card.support && <span className="ia-card-sub">{card.support}</span>}
        {disconnected && action}
      </div>
      {!disconnected && action}
    </div>
  );
}

function initials(value: string): string {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}
