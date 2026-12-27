"use client";

import clsx from "clsx";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";

import type { Conversation } from "@/data";
import { Icon } from "@/shared/icons/Icon";
import { GlideGroup } from "@/shared/motion/GlideGroup";
import { MotionList } from "@/shared/motion/MotionList";
import { formatBrazilianPhone } from "@/shared/phone";
import { useProductRuntime } from "@/shared/runtime/ProductRuntime";
import { useSystemStatus } from "@/shared/runtime/systemStatus";
import { LoadMoreButton } from "@/shared/ui/Loading";
import { StatePanel } from "@/shared/ui/States";

import { ConversationRow } from "./ConversationRow";
import { DEFAULT_BUSINESS_TIMEZONE } from "./format";
import {
  groupInbox,
  type InboxLens,
  inboxTabs,
  lensLabels,
  useInboxConversations,
  useTabAttention,
} from "./inboxLenses";

/** A aba em que a coluna abre ao lado de uma conversa: a categoria dela. */
export function lensForConversation(conversation: Conversation): InboxLens {
  if (conversation.category === "PERSONAL") return "personal";
  if (conversation.category === "UNCLASSIFIED") return "unclassified";
  return "commercial";
}

export type ConversationListState = ReturnType<typeof useConversationList>;

/**
 * O estado da lista de Conversas (Goal113): aba, busca, leitura da aba e
 * contador da Comercial. Mora num hook para que `/conversas` declare a casca
 * com o que a lista sabe (atenção, carregando) sem que a coluna declare
 * `useShellConfig` — a mesma coluna também aparece ao lado do chat.
 */
export function useConversationList(
  initialLens: InboxLens = "commercial",
  enabled = true,
) {
  const { whatsapp, whatsappView } = useSystemStatus();
  const [lens, setLens] = useState<InboxLens>(initialLens);
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const { session } = useProductRuntime();
  const timezone =
    session?.businessProfile?.timezone ?? DEFAULT_BUSINESS_TIMEZONE;
  const {
    attention,
    conversations,
    error,
    hasMore,
    isCapped,
    loading,
    loadingMore,
    reload,
    searching,
    showMore,
  } = useInboxConversations(lens, search, enabled);
  const term = search.trim();
  const ready = !loading && !error;
  const commercialAttention = useTabAttention(
    "commercial",
    lens === "commercial" && !term ? conversations : null,
    ready,
    enabled,
  );
  const unclassifiedAttention = useTabAttention(
    "unclassified",
    lens === "unclassified" && !term ? conversations : null,
    ready,
    enabled,
  );
  const emptyTab = !loading && !error && conversations.length === 0 && !term;
  const connectedEmpty =
    emptyTab && lens === "commercial" && whatsappView === "active";
  const connectedPhone = whatsapp?.phoneNumber
    ? formatBrazilianPhone(whatsapp.phoneNumber, "plus")
    : null;

  return {
    attention,
    commercialAttention,
    connectedEmpty,
    connectedPhone,
    conversations,
    emptyTab,
    error,
    hasMore,
    isCapped,
    lens,
    loading,
    loadingMore,
    reload,
    search,
    searchOpen,
    searching,
    setLens,
    setSearch,
    setSearchOpen,
    showMore,
    term,
    timezone,
    unclassifiedAttention,
  };
}

/**
 * A coluna da lista: cabeçalho com a lupa, abas, nota da aba e grupos. É a
 * mesma em `/conversas` e ao lado do chat de 1024 px em diante (Goal114); ao
 * lado do chat, a linha da conversa aberta vem marcada (`selectedId`).
 */
export function ConversationListColumn({
  list,
  pending = false,
  selectedId,
}: {
  list: ConversationListState;
  /**
   * O status do WhatsApp ainda não respondeu: só o título, sem abas (Goal096)
   * e sem esqueleto; o resto entra com fade quando chega (2026-10-16).
   */
  pending?: boolean;
  selectedId?: string;
}) {
  const {
    commercialAttention,
    connectedEmpty,
    connectedPhone,
    conversations,
    emptyTab,
    error,
    hasMore,
    isCapped,
    lens,
    loading,
    loadingMore,
    reload,
    search,
    searchOpen,
    searching,
    setLens,
    setSearch,
    setSearchOpen,
    showMore,
    term,
    timezone,
    unclassifiedAttention,
  } = list;
  const searchInput = useRef<HTMLInputElement | null>(null);
  const searchToggle = useRef<HTMLButtonElement | null>(null);
  const searchPanelId = useId();

  useEffect(() => {
    if (searchOpen) searchInput.current?.focus();
  }, [searchOpen]);

  const closeSearch = () => {
    setSearch("");
    setSearchOpen(false);
    if (lens === "ignored") setLens("commercial");
    searchToggle.current?.focus();
  };

  // A primeira leitura entra com fade, sem esqueleto antes (2026-10-16): a
  // classe fica só na leva que chegou depois de a tela abrir carregando.
  const [arrived, setArrived] = useState(false);
  const [waited, setWaited] = useState(loading || pending);
  if ((loading || pending) && !waited) setWaited(true);
  if (waited && !loading && !pending && !arrived) setArrived(true);

  const groups = groupInbox(lens, conversations, timezone);
  const showRows = !loading && !error && conversations.length > 0;
  const noResults =
    !loading && !error && conversations.length === 0 && Boolean(term);
  const note = lensNotes[lens];

  return (
    <div
      className={clsx(
        "conversation-list-page is-inbox",
        connectedEmpty && "is-connected-empty",
        arrived && "is-arriving",
      )}
    >
      <header className="conversation-page-header">
        <h1>Conversas</h1>
        {!pending && (
          <button
            aria-controls={searchOpen ? searchPanelId : undefined}
            aria-expanded={searchOpen}
            aria-label="Buscar conversas"
            className="conversation-search-toggle"
            onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
            ref={searchToggle}
            type="button"
          >
            <span className="conversation-search-toggle-disc">
              <svg
                aria-hidden="true"
                fill="none"
                height="20"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.75"
                viewBox="0 0 24 24"
                width="20"
              >
                {searchOpen ? (
                  <path d="M6 6l12 12M18 6L6 18" />
                ) : (
                  <>
                    <circle cx="11" cy="11" r="6.5" />
                    <path d="M20 20l-4.2-4.2" />
                  </>
                )}
              </svg>
            </span>
          </button>
        )}
      </header>
      {pending ? (
        <p className="sr-only" role="status">
          Carregando conversas
        </p>
      ) : (
        <>
          {searchOpen && (
            <div className="conversation-search-panel" id={searchPanelId}>
              <div className="conversation-search">
                <label className="sr-only" htmlFor="conversation-search">
                  Buscar por nome ou telefone
                </label>
                <Icon name="search" />
                <input
                  className="input"
                  id="conversation-search"
                  onChange={(event) => setSearch(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") closeSearch();
                  }}
                  placeholder="Buscar por nome ou telefone"
                  ref={searchInput}
                  type="search"
                  value={search}
                />
              </div>
              <button
                aria-pressed={lens === "ignored"}
                className={clsx(
                  "chip conversation-lens",
                  lens === "ignored" && "is-active",
                )}
                onClick={() => setLens("ignored")}
                type="button"
              >
                <Icon name="eye" />
                Ignorados
              </button>
            </div>
          )}

          <InboxTabs
            attention={{
              commercial: commercialAttention,
              unclassified: unclassifiedAttention,
            }}
            lens={lens}
            onSelect={setLens}
          />

          {note && <div className="conversation-lens-note">{note}</div>}

          <section
            aria-busy={loading || undefined}
            aria-label={`Conversas · ${lensLabels[lens]}`}
            className={clsx(
              "conversation-list-surface",
              (loading || error || conversations.length === 0) &&
                !connectedEmpty &&
                "conversation-list-state",
              emptyTab && !connectedEmpty && "conversation-empty-surface",
            )}
            role="tabpanel"
          >
            {loading && searching && (
              <p className="conversation-searching" role="status">
                Buscando conversas em {lensLabels[lens]}…
              </p>
            )}
            {loading && !searching && (
              <p className="sr-only" role="status">
                Carregando conversas
              </p>
            )}

            {!loading && error && (
              <StatePanel
                actionLabel="Tentar novamente"
                description={error}
                icon="alert"
                onAction={reload}
                title="Não foi possível carregar as conversas"
                tone="error"
              />
            )}

            {noResults && (
              <p className="conversation-no-results" role="status">
                Nenhuma conversa em {lensLabels[lens]} corresponde a{" "}
                {`“${term}”`}.
              </p>
            )}

            {connectedEmpty && <ConnectedEmpty phone={connectedPhone} />}

            {emptyTab && !connectedEmpty && (
              <StatePanel
                actionLabel="Atualizar lista"
                description={emptyStates[lens].description}
                icon="chat"
                onAction={reload}
                title={emptyStates[lens].title}
              />
            )}

            {showRows &&
              groups.map((group, index) => (
                <div
                  className={clsx(
                    "conversation-group",
                    `is-${group.key}`,
                    group.key === "earlier" &&
                      group.labelHidden &&
                      index > 0 &&
                      "is-continued",
                  )}
                  key={group.key}
                >
                  {group.label && (
                    <h2
                      className={clsx(
                        "conversation-group-label",
                        group.labelHidden && "sr-only",
                      )}
                    >
                      {group.label}
                    </h2>
                  )}
                  {/* Quem recebe mensagem sobe até o lugar novo; trocar de aba
                      é outra lista. */}
                  <MotionList
                    as="div"
                    className="conversation-group-rows"
                    key={`${lens}:${searching}`}
                  >
                    {group.conversations.map((conversation) => (
                      <ConversationRow
                        conversation={conversation}
                        key={conversation.id}
                        selected={conversation.id === selectedId}
                        timezone={timezone}
                      />
                    ))}
                  </MotionList>
                </div>
              ))}
            {showRows && hasMore && (
              <LoadMoreButton
                className="btn btn-secondary conversation-list-more"
                loading={loadingMore}
                onClick={showMore}
              >
                Mostrar mais
              </LoadMoreButton>
            )}
            {showRows && isCapped && (
              <p className="conversation-list-capped">
                Para achar uma conversa mais antiga, use a busca.
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}

/** C4: o vazio desenhado com os elementos do chat e a pílula de conexão. */
function ConnectedEmpty({ phone }: { phone: string | null }) {
  return (
    <div className="conversation-connected-empty">
      <div aria-hidden="true" className="conversation-connected-art">
        <span className="conversation-connected-bubble is-left" />
        <span className="conversation-connected-bubble is-right">
          <span />
          <span />
          <span />
        </span>
      </div>
      <div className="conversation-connected-copy">
        <h2>
          Quando alguém falar com você pelo WhatsApp, a conversa aparecerá aqui.
        </h2>
        <p>
          A IA responde clientes automaticamente e avisa quando precisar de
          você.
        </p>
      </div>
      <span className="conversation-connected-pill">
        <span aria-hidden="true" className="conversation-connected-dot" />
        {phone ? `Conectado · ${phone}` : "Conectado"}
      </span>
    </div>
  );
}

/**
 * As três abas do vault, sublinhadas como no quadro. Roving tabindex: a aba
 * corrente recebe o foco pelo Tab e as setas andam entre elas — teclado sem
 * depender de cor para saber onde se está. O contador âmbar de Comercial e de
 * Não classificadas conta só quem exige atenção e some em zero; o texto acessível dele é a descrição
 * da aba, para o nome dela continuar sendo só "Comercial".
 */
function InboxTabs({
  attention,
  lens,
  onSelect,
}: {
  attention: Partial<Record<InboxLens, number | null>>;
  lens: InboxLens;
  onSelect: (lens: InboxLens) => void;
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const countNoteId = useId();
  const current = inboxTabs.findIndex((tab) => tab.id === lens);
  const focusable = current === -1 ? 0 : current;

  return (
    <GlideGroup
      aria-label="Categorias de conversa"
      className="conversation-tabs"
      role="tablist"
    >
      {inboxTabs.map((tab, index) => {
        const waiting = attention[tab.id];
        const counted = Boolean(waiting);
        const noteId = `${countNoteId}-${tab.id}`;
        return (
          <button
            aria-describedby={counted ? noteId : undefined}
            aria-selected={lens === tab.id}
            className={clsx("conversation-tab", lens === tab.id && "is-active")}
            key={tab.id}
            onClick={() => onSelect(tab.id)}
            onKeyDown={(event) => {
              const step =
                event.key === "ArrowRight"
                  ? 1
                  : event.key === "ArrowLeft"
                    ? -1
                    : 0;
              if (!step) return;
              event.preventDefault();
              const next = (index + step + inboxTabs.length) % inboxTabs.length;
              onSelect(inboxTabs[next].id);
              refs.current[next]?.focus();
            }}
            ref={(node) => {
              refs.current[index] = node;
            }}
            role="tab"
            tabIndex={index === focusable ? 0 : -1}
            type="button"
          >
            {tab.label}
            {counted && (
              <>
                <span aria-hidden="true" className="conversation-tab-count">
                  {waiting}
                </span>
                <span hidden id={noteId}>
                  {waiting} aguardando você
                </span>
              </>
            )}
          </button>
        );
      })}
    </GlideGroup>
  );
}

const lensNotes: Record<InboxLens, ReactNode> = {
  commercial: null,
  ignored:
    "A IA não usa estas conversas: o conteúdo não vira contexto e o histórico anterior deixa de ser contexto. As mensagens continuam aqui.",
  personal: (
    <>
      <svg
        aria-hidden="true"
        fill="none"
        height="18"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
        viewBox="0 0 24 24"
        width="18"
      >
        <path d="M9 6v12M15 6v12" />
      </svg>
      <span>
        <strong>IA desativada.</strong> Ela não responde nem usa estas
        conversas. Elas ficam fora dos seus números.
      </span>
    </>
  ),
  unclassified:
    "Ainda não dá para saber se são clientes ou pessoais. A IA só responde quando a intenção fica clara ou quando você move a conversa.",
};

const emptyStates: Record<InboxLens, { description: string; title: string }> = {
  commercial: {
    description:
      "As mensagens de atendimento recebidas pelo WhatsApp aparecerão aqui. Compartilhe seu número ou aguarde o próximo contato.",
    title: "Nenhuma conversa comercial por enquanto",
  },
  ignored: {
    description:
      "Contatos marcados para a IA não usar aparecem aqui, com as mensagens preservadas.",
    title: "Nenhum contato ignorado",
  },
  personal: {
    description:
      "Conversas reconhecidas como pessoais aparecerão aqui, sempre sem resposta automática.",
    title: "Nenhuma conversa pessoal por enquanto",
  },
  unclassified: {
    description:
      "Conversas que a plataforma ainda não separou entre comercial e pessoal aparecerão aqui.",
    title: "Nenhuma conversa sem classificação",
  },
};
