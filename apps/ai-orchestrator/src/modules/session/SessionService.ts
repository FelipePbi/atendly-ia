import { env } from "../../config/env.js";
import type {
  Prisma,
  PrismaClient,
} from "../../generated/prisma/client.js";
import { contactNumberForms } from "../../lib/phone.js";
import {
  type AiEligibilityReason,
  categoryFromClassification,
  type CategoryScope,
  type CategorySource,
  executionGuardReason,
  type HumanControlSource,
  isSessionExpired,
  resolveEffectiveCategory,
  type SessionCategory,
  sessionExpiresAt,
  type SessionPolicy,
} from "./session-policy.js";

/** Politica de sessao lida da configuracao do processo. */
export function sessionPolicyFromEnv(): SessionPolicy {
  return { inactivitySeconds: env.AI_SESSION_INACTIVITY_SECONDS };
}

/**
 * Retrato serializavel do contato e da sessao vigente.
 *
 * Entra no estado do grafo, entao so carrega decisao ja tomada: nada de
 * conteudo de mensagem, nome de cliente ou payload do transporte.
 */
export interface SessionSnapshot {
  contactId: string;
  sessionId: string;
  externalContactId: string;
  ignored: boolean;
  aiPaused: boolean;
  category: SessionCategory;
  categorySource: CategorySource;
  humanHandling: boolean;
  inboundVersion: number;
  startedAt: string;
  expiresAt: string;
  contextResetAt: string | null;
}

export interface SessionScope {
  tenantId: string;
  channelId: string;
  conversationId: string;
  externalContactId: string;
  customerName?: string | null;
}

/**
 * Porta consumida pelo grafo. Deliberadamente estreita: o grafo resolve o
 * contexto, marca a mensagem do contato, reavalia antes de agir com efeito e
 * assume a sessao quando o humano fala. Nada alem disso.
 */
export interface GraphSessionPort {
  resolveContext(scope: SessionScope, now?: Date): Promise<SessionSnapshot>;
  recordContactMessage(input: {
    tenantId: string;
    sessionId: string;
    now?: Date;
  }): Promise<SessionSnapshot>;
  evaluate(input: {
    tenantId: string;
    sessionId: string;
    observedInboundVersion: number;
    aiEnabled: boolean;
    channelConnected: boolean;
  }): Promise<{ reason: AiEligibilityReason | "input_superseded" | null }>;
  assumeHumanControl(input: {
    tenantId: string;
    sessionId: string;
    source: HumanControlSource;
    actor?: string | null;
    now?: Date;
  }): Promise<SessionSnapshot>;
  setContactAiPaused(input: {
    tenantId: string;
    contactId: string;
    paused: boolean;
    reason?: string;
    now?: Date;
  }): Promise<void>;
  /** `/bot on` pelo WhatsApp e `Retomar IA` pelo painel usam o mesmo caminho. */
  releaseToAi(input: {
    tenantId: string;
    conversationId: string;
    actor?: string | null;
    now?: Date;
  }): Promise<SessionSnapshot | null>;
}

/** Sugestao de categoria emitida pelo agente. Nunca vira override manual. */
export interface CategorySuggestionPort {
  recordCategorySuggestion(input: {
    tenantId: string;
    conversationId: string;
    classification: string | null | undefined;
    provenance: string;
    now?: Date;
  }): Promise<void>;
}

/**
 * Onde a marcacao de "ignorado" foi feita (Goal139). O banco guarda texto livre
 * em `ignoredSource`; a leitura volta ao enum e qualquer outro valor vira
 * `null`, sem migration nem reescrita do que ja foi gravado.
 */
export const IGNORED_ORIGINS = ["ONBOARDING", "CONVERSATION", "SETTINGS"] as const;
export type IgnoredOrigin = (typeof IGNORED_ORIGINS)[number];

const IGNORED_SOURCE_BY_ORIGIN: Record<IgnoredOrigin, string> = {
  ONBOARDING: "onboarding",
  CONVERSATION: "panel",
  SETTINGS: "settings",
};

export function ignoredSourceFromOrigin(origin: IgnoredOrigin): string {
  return IGNORED_SOURCE_BY_ORIGIN[origin];
}

export function ignoredOriginFromSource(
  source: string | null | undefined,
): IgnoredOrigin | null {
  const entry = IGNORED_ORIGINS.find(
    (origin) => IGNORED_SOURCE_BY_ORIGIN[origin] === source,
  );
  return entry ?? null;
}

function ignoredResult(contact: {
  id: string;
  externalContactId: string;
  ignored: boolean;
  ignoredAt: Date | null;
}) {
  return {
    contactId: contact.id,
    externalContactId: contact.externalContactId,
    ignored: contact.ignored,
    ignoredAt: contact.ignoredAt,
  };
}

export interface IgnoredContactEntry {
  contactId: string;
  externalContactId: string;
  displayName: string | null;
  ignoredAt: Date | null;
  origin: IgnoredOrigin | null;
}

export class SessionService implements GraphSessionPort, CategorySuggestionPort {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly policy: SessionPolicy = sessionPolicyFromEnv(),
  ) {}

  /**
   * Contato e sessao vigente do canal.
   *
   * Cria o que faltar e rotaciona a sessao expirada por inatividade **do
   * contato**. A sessao nova volta a `Nao classificadas` a menos que exista
   * override manual do contato, que atravessa a troca — e por isso que "nova
   * sessao pode reavaliar a intencao" nao desfaz uma decisao da profissional.
   * A decisao "so esta conversa" (`ConversationSession.categoryOverride`) nao
   * atravessa: a sessao nova nasce sem ela.
   */
  async resolveContext(
    scope: SessionScope,
    now = new Date(),
  ): Promise<SessionSnapshot> {
    const contact = await this.inheritIgnoredNumber(
      await this.prisma.contact.upsert({
        where: {
          tenantId_channelId_externalContactId: {
            tenantId: scope.tenantId,
            channelId: scope.channelId,
            externalContactId: scope.externalContactId,
          },
        },
        update: scope.customerName ? { displayName: scope.customerName } : {},
        create: {
          tenantId: scope.tenantId,
          channelId: scope.channelId,
          externalContactId: scope.externalContactId,
          displayName: scope.customerName ?? null,
        },
      }),
    );

    await this.prisma.conversation.updateMany({
      where: {
        tenantId: scope.tenantId,
        id: scope.conversationId,
        contactId: null,
      },
      data: { contactId: contact.id },
    });

    const open = await this.prisma.conversationSession.findFirst({
      where: {
        tenantId: scope.tenantId,
        conversationId: scope.conversationId,
        endedAt: null,
      },
      orderBy: { startedAt: "desc" },
    });

    if (open && !isSessionExpired({ expiresAt: open.expiresAt, now })) {
      const refreshed = await this.writeEffectiveCategory(
        scope.tenantId,
        open.id,
        {},
        { session: open, contact },
      );
      return toSnapshot(refreshed.session, refreshed.contact);
    }

    if (open) {
      // Expirou: a sessao anterior fecha com motivo, e nada dela e carregado
      // para a nova alem do que e do contato.
      await this.prisma.conversationSession.updateMany({
        where: { tenantId: scope.tenantId, id: open.id, endedAt: null },
        data: { endedAt: now, endedReason: "contact_inactivity" },
      });
    }

    const effective = resolveEffectiveCategory({
      override: contact.categoryOverride,
      suggestion: null,
      registeredCustomer: Boolean(contact.customerId),
    });
    // Duas mensagens do mesmo contato podem chegar juntas e tentar abrir a
    // sessão ao mesmo tempo. O índice único parcial em SQL (uma sessão aberta
    // por conversa) faz a segunda falhar; aqui o conflito é **absorvido**
    // relendo a sessão que venceu, em vez de duplicar.
    let created: SessionRow;
    try {
      created = await this.prisma.conversationSession.create({
        data: {
          tenantId: scope.tenantId,
          channelId: scope.channelId,
          conversationId: scope.conversationId,
          contactId: contact.id,
          startedAt: now,
          expiresAt: sessionExpiresAt(now, this.policy),
          category: effective.category,
          categorySource: effective.source,
          categoryUpdatedAt: contact.categoryOverrideAt,
          categoryUpdatedBy: contact.categoryOverrideBy,
        },
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const winner = await this.currentSession(
        scope.tenantId,
        scope.conversationId,
      );
      if (!winner) throw error;
      await this.syncLegacyPauseMirror(scope, contact);
      return toSnapshot(winner, contact);
    }
    await this.syncLegacyPauseMirror(scope, contact);
    return toSnapshot(created, contact);
  }

  async recordContactMessage(input: {
    tenantId: string;
    sessionId: string;
    now?: Date;
  }): Promise<SessionSnapshot> {
    const now = input.now ?? new Date();
    const session = await this.prisma.conversationSession.update({
      where: { tenantId_id: { tenantId: input.tenantId, id: input.sessionId } },
      data: {
        lastContactMessageAt: now,
        expiresAt: sessionExpiresAt(now, this.policy),
        inboundVersion: { increment: 1 },
      },
    });
    const contact = await this.requireContact(input.tenantId, session.contactId);
    return toSnapshot(session, contact);
  }

  async evaluate(input: {
    tenantId: string;
    sessionId: string;
    observedInboundVersion: number;
    aiEnabled: boolean;
    channelConnected: boolean;
  }): Promise<{ reason: AiEligibilityReason | "input_superseded" | null }> {
    const session = await this.prisma.conversationSession.findUnique({
      where: { tenantId_id: { tenantId: input.tenantId, id: input.sessionId } },
    });
    if (!session) return { reason: "human_handling" };
    const contact = await this.requireContact(input.tenantId, session.contactId);
    return {
      reason: executionGuardReason({
        contactIgnored: contact.ignored,
        contactAiPaused: contact.aiPaused,
        category: session.category,
        humanHandling: session.humanHandling,
        aiEnabled: input.aiEnabled,
        channelConnected: input.channelConnected,
        observedInboundVersion: input.observedInboundVersion,
        currentInboundVersion: session.inboundVersion,
      }),
    };
  }

  /**
   * Envio manual assume a sessao.
   *
   * Uma transacao so: marca o atendimento humano na sessao, no espelho legado
   * da conversa e, so na transicao real de IA para humano, no registro
   * duravel de tomada (Goal074). Nao existe "assumir depois de enviar" —
   * quando a resposta automatica chegar ao guard de envio, o controle humano
   * ja esta gravado.
   */
  async assumeHumanControl(input: {
    tenantId: string;
    sessionId: string;
    source: HumanControlSource;
    actor?: string | null;
    now?: Date;
  }): Promise<SessionSnapshot> {
    const now = input.now ?? new Date();
    const session = await this.prisma.$transaction(async (tx) => {
      const current = await tx.conversationSession.findUniqueOrThrow({
        where: {
          tenantId_id: { tenantId: input.tenantId, id: input.sessionId },
        },
      });
      const updated = await tx.conversationSession.update({
        where: {
          tenantId_id: { tenantId: input.tenantId, id: input.sessionId },
        },
        data: {
          humanHandling: true,
          // A hora em que ela assumiu, nao a da ultima mensagem: a linha "Voce
          // assumiu a conversa" andava a cada envio (revisao de 2026-12-25).
          humanHandlingSince:
            (current.humanHandling && current.humanHandlingSince) || now,
          humanHandlingSource: input.source,
          humanHandlingBy: input.actor ?? null,
        },
      });
      await tx.conversation.updateMany({
        where: { tenantId: input.tenantId, id: updated.conversationId },
        data: { humanHandoff: true, status: "HUMAN_HANDOFF" },
      });
      // So a transicao real vira registro: sessao ja em atendimento humano
      // nao soma outra tomada, e BACKFILL reconstroi estado passado, nao uma
      // tomada que aconteceu agora.
      if (!current.humanHandling && input.source !== "BACKFILL") {
        await tx.humanTakeover.create({
          data: {
            tenantId: input.tenantId,
            sessionId: updated.id,
            conversationId: updated.conversationId,
            source: input.source,
            actor: input.actor ?? null,
            takenAt: now,
          },
        });
      }
      return updated;
    });
    const contact = await this.requireContact(input.tenantId, session.contactId);
    return toSnapshot(session, contact);
  }

  async setContactAiPaused(input: {
    tenantId: string;
    contactId: string;
    paused: boolean;
    reason?: string;
    now?: Date;
  }): Promise<void> {
    const now = input.now ?? new Date();
    await this.prisma.contact.updateMany({
      where: { tenantId: input.tenantId, id: input.contactId },
      data: {
        aiPaused: input.paused,
        aiPausedAt: input.paused ? now : null,
        aiPausedReason: input.paused ? (input.reason ?? null) : null,
      },
    });
  }

  /**
   * Sugestao do agente gravada com proveniencia.
   *
   * Nunca toca `categoryOverride` (do contato ou da sessao) nem
   * `categorySource: MANUAL`: se existe decisao manual, a categoria vigente
   * continua sendo a da profissional e a sugestao fica registrada ao lado,
   * para o painel poder explicar a divergencia.
   */
  async recordCategorySuggestion(input: {
    tenantId: string;
    conversationId: string;
    classification: string | null | undefined;
    provenance: string;
    now?: Date;
  }): Promise<void> {
    const suggestion = categoryFromClassification(input.classification);
    if (!suggestion) return;
    const now = input.now ?? new Date();
    const session = await this.prisma.conversationSession.findFirst({
      where: {
        tenantId: input.tenantId,
        conversationId: input.conversationId,
        endedAt: null,
      },
      orderBy: { startedAt: "desc" },
    });
    if (!session) return;
    await this.writeEffectiveCategory(
      input.tenantId,
      session.id,
      {
        suggestion: {
          category: suggestion,
          provenance: input.provenance,
          at: now,
        },
      },
      { session },
    );
  }

  /**
   * Decisao manual da categoria.
   *
   * `scope` diz de quem e a decisao. Sem `scope` vale `CONTACT`, exatamente o
   * comportamento anterior ao Goal115:
   *
   * - `CONTACT` grava no contato (atravessa a troca de sessao) e **limpa** a
   *   decisao da sessao aberta, para "Mover para Comercial" depois de "So esta
   *   conversa" tirar a conversa de Pessoal. `category: null` limpa as duas.
   * - `CONVERSATION` grava so na sessao aberta e nao toca o contato.
   *   `category: null` limpa so a decisao da sessao.
   */
  async setCategoryOverride(input: {
    tenantId: string;
    conversationId: string;
    category: SessionCategory | null;
    scope?: CategoryScope;
    actor?: string | null;
    now?: Date;
  }): Promise<SessionSnapshot | null> {
    const now = input.now ?? new Date();
    const scope = input.scope ?? "CONTACT";
    const session = await this.currentSession(
      input.tenantId,
      input.conversationId,
    );
    if (!session) return null;
    if (scope === "CONTACT") {
      await this.prisma.contact.update({
        where: {
          tenantId_id: { tenantId: input.tenantId, id: session.contactId },
        },
        data: {
          categoryOverride: input.category,
          categoryOverrideAt: input.category ? now : null,
          categoryOverrideBy: input.category ? (input.actor ?? null) : null,
        },
      });
    }
    const updated = await this.writeEffectiveCategory(
      input.tenantId,
      session.id,
      {
        sessionOverride: scope === "CONVERSATION" ? input.category : null,
        decision: { at: now, actor: input.actor ?? null },
      },
    );
    return toSnapshot(updated.session, updated.contact);
  }

  /**
   * Contato ignorado: regra do contato, prevalece sobre a sessao e sobre
   * qualquer categoria. Marcar registra autor e origem; desmarcar preserva o
   * historico da marcacao anterior apenas no log da aplicacao, nunca apagando
   * mensagem.
   */
  async setIgnored(input: {
    tenantId: string;
    conversationId: string;
    ignored: boolean;
    actor?: string | null;
    source?: string;
    now?: Date;
  }): Promise<SessionSnapshot | null> {
    const now = input.now ?? new Date();
    const session = await this.currentSession(
      input.tenantId,
      input.conversationId,
    );
    if (!session) return null;
    const contact = await this.prisma.contact.update({
      where: { tenantId_id: { tenantId: input.tenantId, id: session.contactId } },
      data: {
        ignored: input.ignored,
        ignoredAt: input.ignored ? now : null,
        ignoredBy: input.ignored ? (input.actor ?? null) : null,
        ignoredSource: input.ignored ? (input.source ?? "panel") : null,
      },
    });
    return toSnapshot(session, contact);
  }

  /**
   * Contato ignorado por telefone, sem conversa nem sessao vigente
   * (Goal019/WU-07: etapa opcional do onboarding, entre conectar e testar).
   * `Contact.upsert` cria o contato quando ele ainda nao existe — a marcacao
   * e a mesma regra absoluta de `setIgnored`, so que a origem ("onboarding")
   * distingue quem marcou sem session/conversa aberta.
   *
   * "Remover" (`ignored: false`) e tudo ou nada (Goal141): a limpeza do
   * contato e a decisao das sessoes abertas acontecem numa transacao so. A
   * limpeza e condicional a `ignored: true`, entao quem estava ignorado e
   * decidido pela propria escrita: falha no meio desfaz tudo e o pedido
   * repetido ainda encontra o contato ignorado; dois pedidos simultaneos
   * gravam a decisao uma vez so.
   *
   * O telefone vale em todas as formas de `contactNumberForms`: quem ja escreveu
   * e marcado no proprio contato, e tirar da lista limpa a pessoa inteira.
   */
  async setIgnoredByPhone(input: {
    tenantId: string;
    channelId: string;
    /** Como foi digitado, ou o contato gravado. */
    phone: string;
    ignored: boolean;
    /** Nome de quem foi escolhido na lista do aparelho; nunca troca um que ja existe. */
    displayName?: string | null;
    actor?: string | null;
    source?: string;
    now?: Date;
  }): Promise<{
    contactId: string;
    externalContactId: string;
    ignored: boolean;
    ignoredAt: Date | null;
  }> {
    const now = input.now ?? new Date();
    const scope = { tenantId: input.tenantId, channelId: input.channelId };
    const digits = input.phone.replace(/\D/gu, "");
    const forms = contactNumberForms(input.phone);
    const rows = await this.prisma.contact.findMany({
      where: {
        ...scope,
        externalContactId: {
          in: [...new Set([digits, ...forms.whatsapp, ...forms.withoutCountryCode])],
        },
      },
      select: {
        externalContactId: true,
        displayName: true,
        ignored: true,
        _count: { select: { conversations: true } },
      },
    });
    const ignoredFields = {
      ignored: input.ignored,
      ignoredAt: input.ignored ? now : null,
      ignoredBy: input.ignored ? (input.actor ?? null) : null,
      ignoredSource: input.ignored ? (input.source ?? "onboarding") : null,
    };
    const upsertContact = (db: DbClient, externalContactId: string) => {
      const known = rows.find((row) => row.externalContactId === externalContactId);
      return db.contact.upsert({
        where: {
          tenantId_channelId_externalContactId: { ...scope, externalContactId },
        },
        update: {
          ...ignoredFields,
          ...(input.displayName && !known?.displayName
            ? { displayName: input.displayName }
            : {}),
        },
        create: {
          ...scope,
          externalContactId,
          displayName: input.displayName ?? null,
          ...ignoredFields,
        },
      });
    };

    if (input.ignored) {
      const [current] = rows
        .filter((row) => forms.whatsapp.includes(row.externalContactId))
        .sort((left, right) => right._count.conversations - left._count.conversations);
      const target = current?.externalContactId ?? forms.whatsapp[0] ?? digits;
      const contact = await upsertContact(this.prisma, target);
      // A mesma pessoa marcada antes em outra forma, sem conversa: fica uma linha.
      const repeated = rows
        .map((row) => row.externalContactId)
        .filter((id) => id !== target);
      if (repeated.length > 0) {
        await this.prisma.contact.deleteMany({
          where: {
            ...scope,
            externalContactId: { in: repeated },
            ignored: true,
            conversations: { none: {} },
          },
        });
      }
      return ignoredResult(contact);
    }

    const target =
      rows.find((row) => row.externalContactId === digits)?.externalContactId ??
      rows.find((row) => row.ignored)?.externalContactId ??
      forms.whatsapp[0] ??
      digits;
    const others = rows
      .filter((row) => row.ignored && row.externalContactId !== target)
      .map((row) => row.externalContactId);
    const contact = await this.prisma.$transaction(async (tx) => {
      const clear = async (externalContactId: string) => {
        const cleared = await tx.contact.updateMany({
          where: { ...scope, externalContactId, ignored: true },
          data: ignoredFields,
        });
        const current = await upsertContact(tx, externalContactId);
        if (cleared.count === 1) {
          await this.keepOpenSessionsOutOfAi(tx, {
            tenantId: input.tenantId,
            contact: current,
            actor: input.actor ?? null,
            now,
          });
        }
        return current;
      };
      for (const other of others) await clear(other);
      return clear(target);
    });
    return ignoredResult(contact);
  }

  /**
   * Quem foi marcado pelo telefone antes de escrever ganha a marca no contato
   * de verdade, na chegada da mensagem: o numero digitado pode estar sem o DDI
   * (gravado antes de 2026-12-25) ou com o nono digito que o WhatsApp nao tem.
   */
  private async inheritIgnoredNumber<
    T extends {
      id: string;
      tenantId: string;
      channelId: string;
      externalContactId: string;
      ignored: boolean;
    },
  >(contact: T): Promise<T> {
    if (contact.ignored) return contact;
    const forms = contactNumberForms(`+${contact.externalContactId}`);
    const others = [...forms.whatsapp, ...forms.withoutCountryCode].filter(
      (form) => form !== contact.externalContactId,
    );
    if (others.length === 0) return contact;
    const where = {
      tenantId: contact.tenantId,
      channelId: contact.channelId,
      externalContactId: { in: others },
      ignored: true,
      conversations: { none: {} },
    };
    const marked = await this.prisma.contact.findFirst({
      where,
      select: { ignoredAt: true, ignoredBy: true, ignoredSource: true },
    });
    if (!marked) return contact;
    const data = {
      ignored: true,
      ignoredAt: marked.ignoredAt,
      ignoredBy: marked.ignoredBy,
      ignoredSource: marked.ignoredSource,
    };
    await this.prisma.contact.updateMany({
      where: { tenantId: contact.tenantId, id: contact.id },
      data,
    });
    await this.prisma.contact.deleteMany({ where });
    return { ...contact, ...data };
  }

  /**
   * Contatos ignorados do canal (Goal139), do mais antigo ao mais novo.
   *
   * `ignoredAt` crescente com nulos por ultimo e `id` como desempate: a ordem
   * nao muda entre duas paginas. Tenant e canal sao parte do filtro — o canal
   * e o ativo, o mesmo em que "Remover" por telefone grava.
   */
  async listIgnoredContacts(input: {
    tenantId: string;
    channelId: string;
    limit: number;
    offset: number;
  }): Promise<{ items: IgnoredContactEntry[]; total: number }> {
    const where = {
      tenantId: input.tenantId,
      channelId: input.channelId,
      ignored: true,
    };
    const [rows, total] = await Promise.all([
      this.prisma.contact.findMany({
        where,
        orderBy: [
          { ignoredAt: { sort: "asc", nulls: "last" } },
          { id: "asc" },
        ],
        take: input.limit,
        skip: input.offset,
      }),
      this.prisma.contact.count({ where }),
    ]);
    return {
      items: rows.map((row) => ({
        contactId: row.id,
        externalContactId: row.externalContactId,
        displayName: row.displayName ?? null,
        ignoredAt: row.ignoredAt,
        origin: ignoredOriginFromSource(row.ignoredSource),
      })),
      total,
    };
  }

  /**
   * "Remover" por telefone nao devolve a conversa aberta a IA: cada sessao
   * aberta e nao expirada do contato fica `PERSONAL` so nesta conversa. A
   * sessao nova, depois da inatividade, nasce sem a decisao.
   *
   * Roda no cliente da transacao de "Remover" e escreve pela sessao achada
   * pelo contato: e o mesmo recalculo de `setCategoryOverride` com
   * `scope: "CONVERSATION"`, sem reler a sessao vigente pela conversa.
   */
  private async keepOpenSessionsOutOfAi(
    db: DbClient,
    input: {
      tenantId: string;
      contact: ContactRow;
      actor: string | null;
      now: Date;
    },
  ): Promise<void> {
    const open = await db.conversationSession.findMany({
      where: {
        tenantId: input.tenantId,
        contactId: input.contact.id,
        endedAt: null,
        expiresAt: { gte: input.now },
      },
    });
    for (const session of open) {
      await this.writeEffectiveCategory(
        input.tenantId,
        session.id,
        {
          sessionOverride: "PERSONAL",
          decision: { at: input.now, actor: input.actor },
        },
        { session, contact: input.contact },
        db,
      );
    }
  }

  /**
   * `Retomar IA`.
   *
   * Devolve a conversa a IA e marca `contextResetAt`: o proximo turno reavalia
   * o contexto atual em vez de continuar do ponto anterior. Tool pendente do
   * contexto antigo nao e retomada — o rascunho volta a pedir confirmacao.
   */
  async releaseToAi(input: {
    tenantId: string;
    conversationId: string;
    actor?: string | null;
    now?: Date;
  }): Promise<SessionSnapshot | null> {
    const now = input.now ?? new Date();
    const session = await this.currentSession(
      input.tenantId,
      input.conversationId,
    );
    if (!session) return null;
    const updated = await this.prisma.conversationSession.update({
      where: { tenantId_id: { tenantId: input.tenantId, id: session.id } },
      data: {
        humanHandling: false,
        humanHandlingSince: null,
        humanHandlingSource: null,
        humanHandlingBy: null,
        contextResetAt: now,
      },
    });
    await this.setContactAiPaused({
      tenantId: input.tenantId,
      contactId: session.contactId,
      paused: false,
      now,
    });
    await this.resetPendingContext(input.tenantId, input.conversationId);
    const contact = await this.requireContact(input.tenantId, session.contactId);
    return toSnapshot(updated, contact);
  }

  /** Sessao vigente da conversa, sem criar nada. */
  async currentSession(tenantId: string, conversationId: string) {
    return this.prisma.conversationSession.findFirst({
      where: { tenantId, conversationId, endedAt: null },
      orderBy: { startedAt: "desc" },
    });
  }

  /** Controle humano vivo numa sessao que ainda nao expirou. */
  async isHumanControlActive(input: {
    tenantId: string;
    conversationId: string;
    now?: Date;
  }): Promise<boolean> {
    const now = input.now ?? new Date();
    const session = await this.currentSession(
      input.tenantId,
      input.conversationId,
    );
    if (!session) return false;
    if (isSessionExpired({ expiresAt: session.expiresAt, now })) return false;
    return session.humanHandling;
  }

  /**
   * O espelho legado da conversa acompanha a sessao.
   *
   * `Conversation.humanHandoff` sobrevivia a troca de sessao: com o relogio
   * nulo ou no ano 9999, `isBotPaused` devolvia `true` antes mesmo de consultar
   * a sessao, e a conversa ficava em `paused_conversation` para sempre depois
   * de um atendimento humano. Ao abrir a sessao nova — que nasce sem
   * atendimento humano — o espelho volta a `ACTIVE`.
   *
   * O que atravessa a troca de sessao continua atravessando: `/bot off` e
   * `/ia_pause` sao pausa do contato (`aiPaused`) e contato ignorado e regra do
   * contato. Nesses casos o espelho fica como esta.
   *
   * Residuo do Goal005: o handoff `OPEN` que motivou aquele espelho tambem
   * precisa ser resolvido. Sem isto a conversa voltava para a IA com a fila de
   * atendimento humano ainda acusando pendencia para sempre.
   */
  private async syncLegacyPauseMirror(
    scope: SessionScope,
    contact: ContactRow,
  ): Promise<void> {
    if (contact.aiPaused || contact.ignored) return;
    const cleared = await this.prisma.conversation.updateMany({
      where: {
        tenantId: scope.tenantId,
        id: scope.conversationId,
        humanHandoff: true,
      },
      data: {
        humanHandoff: false,
        status: "ACTIVE",
        handoffPausedUntil: null,
      },
    });
    if (cleared.count === 0) return;
    await this.prisma.handoff.updateMany({
      where: {
        tenantId: scope.tenantId,
        conversationId: scope.conversationId,
        status: "OPEN",
      },
      data: { status: "RESOLVED", resolvedAt: new Date() },
    });
  }

  /**
   * Recalcula e grava a categoria vigente da sessao sem regravar dado velho.
   *
   * Toda escrita que recalcula a categoria passa por aqui: `resolveContext`,
   * `recordCategorySuggestion`, `setCategoryOverride` e o "Remover" por
   * telefone (`keepOpenSessionsOutOfAi`). A escrita e
   * condicional ao que foi lido — decisao da sessao, sugestao, categoria,
   * origem e `updatedAt` da linha —, entao uma categoria calculada antes de
   * uma decisao manual mais nova nao a apaga: a condicao falha, sessao e
   * contato sao relidos e o calculo recomeca sobre o estado novo.
   *
   * A decisao do contato mora em outra tabela. `setCategoryOverride` grava o
   * contato **antes** de recalcular a sessao, e esse recalculo muda a linha da
   * sessao: quem leu o contato antigo ou escreve antes dele (e e sobrescrito)
   * ou encontra a linha mudada e relê.
   *
   * `db` e o cliente da transacao quando a escrita faz parte de uma (o
   * "Remover" por telefone, Goal141); sem ele, `this.prisma`. Nunca abre
   * transacao propria.
   */
  private async writeEffectiveCategory(
    tenantId: string,
    sessionId: string,
    change: {
      /** Ausente preserva a decisao da sessao; `null` a limpa. */
      sessionOverride?: SessionCategory | null;
      suggestion?: { category: SessionCategory; provenance: string; at: Date };
      /** Autoria da decisao manual que motivou esta escrita. */
      decision?: { at: Date; actor: string | null };
    },
    firstRead: { session?: SessionRow; contact?: ContactRow } = {},
    db: DbClient = this.prisma,
  ): Promise<{ session: SessionRow; contact: ContactRow }> {
    let read = firstRead;
    for (let attempt = 0; attempt < CATEGORY_WRITE_ATTEMPTS; attempt += 1) {
      const session =
        read.session ??
        (await db.conversationSession.findUniqueOrThrow({
          where: { tenantId_id: { tenantId, id: sessionId } },
        }));
      const contact =
        read.contact ??
        (await this.requireContact(tenantId, session.contactId, db));
      read = {};

      const sessionOverride =
        change.sessionOverride !== undefined
          ? change.sessionOverride
          : (session.categoryOverride ?? null);
      const effective = resolveEffectiveCategory({
        sessionOverride,
        override: contact.categoryOverride,
        suggestion: change.suggestion?.category ?? session.suggestedCategory,
        registeredCustomer: Boolean(contact.customerId),
      });
      const unchanged =
        change.sessionOverride === undefined &&
        !change.suggestion &&
        !change.decision &&
        session.category === effective.category &&
        session.categorySource === effective.source;
      if (unchanged) return { session, contact };

      const data: Prisma.ConversationSessionUpdateManyMutationInput = {
        category: effective.category,
        categorySource: effective.source,
      };
      if (change.sessionOverride !== undefined) {
        data.categoryOverride = change.sessionOverride;
      }
      if (change.suggestion) {
        data.suggestedCategory = change.suggestion.category;
        data.suggestionProvenance = change.suggestion.provenance;
        data.suggestedAt = change.suggestion.at;
      }
      if (change.decision) {
        // Autoria de quem decide a categoria vigente: a decisao da sessao
        // agora tomada, a do contato que vale, ou ninguem.
        const manualStamp = sessionOverride
          ? change.decision
          : contact.categoryOverride
            ? {
                at: contact.categoryOverrideAt,
                actor: contact.categoryOverrideBy,
              }
            : null;
        data.categoryUpdatedAt = manualStamp?.at ?? null;
        data.categoryUpdatedBy = manualStamp?.actor ?? null;
      }

      const written = await db.conversationSession.updateMany({
        where: {
          tenantId,
          id: session.id,
          categoryOverride: session.categoryOverride ?? null,
          suggestedCategory: session.suggestedCategory,
          category: session.category,
          categorySource: session.categorySource,
          updatedAt: session.updatedAt,
        },
        data,
      });
      if (written.count === 1) {
        const fresh = await db.conversationSession.findUniqueOrThrow({
          where: { tenantId_id: { tenantId, id: session.id } },
        });
        return { session: fresh, contact };
      }
    }
    throw new Error(
      "Conversation session category kept changing while it was being written.",
    );
  }

  /**
   * Troca de sessao nao retoma tool pendente do contexto antigo.
   *
   * O rascunho volta a `waiting_info` para que a proxima resposta reconfirme o
   * que estava combinado, em vez de concluir sozinha um agendamento decidido
   * antes de o humano assumir.
   */
  private async resetPendingContext(
    tenantId: string,
    conversationId: string,
  ): Promise<void> {
    const conversation = await this.prisma.conversation.findFirst({
      where: { tenantId, id: conversationId },
      select: { id: true, state: true },
    });
    const state = conversation?.state;
    if (!isRecord(state)) return;

    const next: Record<string, unknown> = { ...state };
    if (isRecord(state.aiConversation)) {
      next.aiConversation = {
        ...state.aiConversation,
        aiEnabledForChat: true,
        stage: "GENERAL_CONVERSATION",
        lastProcessedMessageIds: [],
      };
    }
    if (
      isRecord(state.appointmentDraft) &&
      typeof state.appointmentDraft.status === "string" &&
      ["checking_availability", "waiting_confirmation"].includes(
        state.appointmentDraft.status,
      )
    ) {
      next.appointmentDraft = {
        ...state.appointmentDraft,
        status: "waiting_info",
      };
    }
    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { state: next as Prisma.InputJsonValue },
    });
  }

  private async requireContact(
    tenantId: string,
    contactId: string,
    db: DbClient = this.prisma,
  ) {
    const contact = await db.contact.findUnique({
      where: { tenantId_id: { tenantId, id: contactId } },
    });
    if (!contact) {
      throw new Error("Contact was not found for the conversation session.");
    }
    return contact;
  }
}

/**
 * Tentativas da escrita condicional da categoria. Cada falha rele sessao e
 * contato; contencao real entre decisoes da mesma conversa e rara, entao o
 * teto so existe para nao girar para sempre.
 */
const CATEGORY_WRITE_ATTEMPTS = 5;

type SessionRow = Awaited<
  ReturnType<PrismaClient["conversationSession"]["create"]>
>;
type ContactRow = Awaited<ReturnType<PrismaClient["contact"]["create"]>>;

/**
 * Cliente de banco das escritas que podem rodar dentro de uma transacao
 * (Goal141). O padrao continua sendo `this.prisma`.
 */
type DbClient = PrismaClient | Prisma.TransactionClient;

export function toSnapshot(
  session: SessionRow,
  contact: ContactRow,
): SessionSnapshot {
  return {
    contactId: contact.id,
    sessionId: session.id,
    externalContactId: contact.externalContactId,
    ignored: contact.ignored,
    aiPaused: contact.aiPaused,
    category: session.category,
    categorySource: session.categorySource,
    humanHandling: session.humanHandling,
    inboundVersion: session.inboundVersion,
    startedAt: session.startedAt.toISOString(),
    expiresAt: session.expiresAt.toISOString(),
    contextResetAt: session.contextResetAt?.toISOString() ?? null,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Violação de unicidade do PostgreSQL, inclusive a do índice parcial em SQL. */
function isUniqueViolation(error: unknown): boolean {
  if (!isRecord(error)) return false;
  if (error.code === "P2002" || error.code === "23505") return true;
  return isRecord(error.meta) && error.meta.code === "23505";
}
