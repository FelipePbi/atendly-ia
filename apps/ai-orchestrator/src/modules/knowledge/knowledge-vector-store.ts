export const KNOWLEDGE_DOCUMENT_TYPES = [
  "FAQ",
  "GUIDANCE",
  "CARE",
  "PROCEDURE",
  "BUSINESS_INFO",
  "TEXT_POLICY",
] as const;

export type KnowledgeDocumentType = (typeof KNOWLEDGE_DOCUMENT_TYPES)[number];
export type KnowledgeDocumentStatus = "ACTIVE" | "INACTIVE";

export interface KnowledgeChunkInput {
  content: string;
  metadata?: Record<string, unknown>;
}

export interface KnowledgeIndexDocumentInput {
  tenantId: string;
  type: KnowledgeDocumentType;
  title: string;
  source: string;
  version: string;
  status?: KnowledgeDocumentStatus;
  chunks: KnowledgeChunkInput[];
}

export interface KnowledgeIndexResult {
  documentId: string;
  checksum: string;
  chunkCount: number;
}

export interface KnowledgeSearchInput {
  tenantId: string;
  query: string;
  limit: number;
  /**
   * Servico em foco da conversa (rascunho, acao pendente ou serviceIds ja
   * resolvidos), nunca texto livre inferido pelo modelo. Documento sem
   * servico continua geral. Com servico em foco, documento de outro servico
   * nao entra; sem foco, entram todos, marcados com `outOfFocus` (decisao do
   * dono de 2026-12-26: "quanto dura o alongamento?" antes de escolher ficava
   * sem resposta).
   */
  focusServiceIds?: string[];
}

export interface KnowledgeSearchResult {
  documentId: string;
  chunkId: string;
  type: KnowledgeDocumentType;
  serviceId: string | null;
  /** Vale so para `serviceId`, que a cliente ainda nao escolheu. */
  outOfFocus?: boolean;
  title: string;
  source: string;
  version: string;
  content: string;
  metadata: unknown;
  score: number;
}

export interface KnowledgeVectorStore {
  indexDocument(
    input: KnowledgeIndexDocumentInput,
  ): Promise<KnowledgeIndexResult>;
  search(input: KnowledgeSearchInput): Promise<KnowledgeSearchResult[]>;
}

export function isOperationalKnowledgeQuery(query: string): boolean {
  const normalized = normalizeText(query);
  // Politica cadastrada fala de cancelar, atraso no horario e valor de multa: a
  // palavra sozinha barrava a busca e a IA dizia que nao sabia (revisao de
  // 2026-12-25). Agenda e preco atuais continuam vindo so do Scheduling.
  if (
    /\b(politicas?|regras?|taxas?|multas?|atras\w*|tolerancia|sinal|reembolso|estorno)\b/u.test(
      normalized,
    )
  ) {
    return false;
  }
  return (
    /(preco|valor|quanto custa|servico ativo|servicos ativos)/u.test(
      normalized,
    ) ||
    /(agenda|agendamento|appointment|horario|disponib|slot|marcar|remarcar|reagendar|cancelar)/u.test(
      normalized,
    ) ||
    /(status do whatsapp|whatsapp conectado|status da integracao|integracao conectada)/u.test(
      normalized,
    )
  );
}

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}
