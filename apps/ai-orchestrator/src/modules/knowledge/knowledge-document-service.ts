import { createHash, randomUUID } from "node:crypto";

import type { PrismaClient } from "../../generated/prisma/client.js";
import { AppError, InfrastructureError, toErrorMessage } from "../../lib/errors.js";
import type { KnowledgeChunkIndexer } from "./knowledge-chunk-indexer.js";
import type {
  KnowledgeChunkInput,
  KnowledgeDocumentStatus,
  KnowledgeDocumentType,
} from "./knowledge-vector-store.js";

/** Source fixa e reservada do campo livre "Outras informações importantes". */
export const OTHER_INFO_SOURCE = "business-info/other-important-information";
const OTHER_INFO_TITLE = "Outras informações importantes";

/**
 * Prefixo de source reservado da instrução privada por serviço (Goal078). A
 * source completa é `${SERVICE_INSTRUCTION_SOURCE_PREFIX}${serviceId}`, um
 * documento `GUIDANCE` por `(tenantId, serviceId)`.
 */
export const SERVICE_INSTRUCTION_SOURCE_PREFIX = "service-instruction/";
const SERVICE_INSTRUCTION_TITLE = "Instruções para a IA";
export const SERVICE_INSTRUCTION_MAX_LENGTH = 2000;

export interface KnowledgeDocumentRecord {
  id: string;
  tenantId: string;
  type: KnowledgeDocumentType;
  serviceId: string | null;
  title: string;
  source: string;
  version: string;
  checksum: string;
  status: KnowledgeDocumentStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateKnowledgeDocumentInput {
  tenantId: string;
  type: KnowledgeDocumentType;
  serviceId?: string | null;
  title: string;
  /** Identidade estável do documento. Gerada quando omitida. */
  source?: string;
  chunks: KnowledgeChunkInput[];
}

export interface EditKnowledgeDocumentInput {
  tenantId: string;
  id: string;
  title?: string;
  serviceId?: string | null;
  chunks: KnowledgeChunkInput[];
}

export interface ListKnowledgeDocumentsInput {
  tenantId: string;
  type?: KnowledgeDocumentType;
  serviceId?: string | null;
  status?: KnowledgeDocumentStatus;
}

export interface SaveOtherInfoInput {
  tenantId: string;
  content: string;
}

export interface SaveServiceInstructionInput {
  tenantId: string;
  serviceId: string;
  content: string;
}

/**
 * Falha ao chamar o provider de embedding durante criação/edição. Nada foi
 * escrito no banco quando este erro é lançado: a chamada acontece antes de
 * qualquer transação.
 */
export class KnowledgeIndexUnavailableError extends InfrastructureError {
  constructor(cause: unknown) {
    super("Knowledge index is unavailable.", {
      code: "KNOWLEDGE_INDEX_UNAVAILABLE",
      details: { cause: toErrorMessage(cause) },
    });
  }
}

/**
 * Texto vigente de "Outras informações importantes". O turno da IA lê sempre,
 * sem busca por semelhança: "aceita pix?" ficava abaixo do corte e a IA dizia
 * que não tinha a informação que a profissional escreveu (2026-12-25).
 */
export async function readOtherInfo(
  prisma: Pick<PrismaClient, "knowledgeDocument" | "knowledgeChunk">,
  tenantId: string,
): Promise<string> {
  const document = await prisma.knowledgeDocument.findFirst({
    where: {
      tenantId,
      type: "BUSINESS_INFO",
      source: OTHER_INFO_SOURCE,
      status: "ACTIVE",
    },
  });
  if (!document) return "";
  const chunk = await prisma.knowledgeChunk.findFirst({
    where: { tenantId, documentId: document.id },
    orderBy: { createdAt: "asc" },
  });
  return chunk?.content ?? "";
}

/**
 * Ciclo de vida do documento de conhecimento: criar, listar, obter, editar e
 * desativar. Cada edição cria uma versão nova e inativa a anterior na mesma
 * transação; nenhuma linha é apagada (retenção é do Goal022). O embedding é
 * calculado antes da transação — se o provider falhar, nada muda no banco.
 *
 * A persistência dos chunks com embedding é delegada a `KnowledgeChunkIndexer`
 * de propósito: este serviço nunca lê nem escreve a coluna vetorial
 * diretamente, então o ciclo de vida do documento pode ser provado com um
 * dublê, sem exigir a extensão `pgvector`.
 */
export class KnowledgeDocumentService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly chunkIndexer: KnowledgeChunkIndexer,
  ) {}

  async list(
    input: ListKnowledgeDocumentsInput,
  ): Promise<KnowledgeDocumentRecord[]> {
    const documents = await this.prisma.knowledgeDocument.findMany({
      where: {
        tenantId: input.tenantId,
        ...(input.type ? { type: input.type } : {}),
        ...(input.serviceId !== undefined ? { serviceId: input.serviceId } : {}),
        status: input.status ?? "ACTIVE",
      },
      orderBy: { updatedAt: "desc" },
    });
    // A instrução privada por serviço (Goal078) nunca aparece nas rotas
    // genéricas, mesmo filtrando por este `serviceId`.
    return documents
      .filter((document) => !isServiceInstructionSource(document.source))
      .map(toRecord);
  }

  async get(tenantId: string, id: string): Promise<KnowledgeDocumentRecord> {
    const document = await this.requireDocument(tenantId, id);
    if (isServiceInstructionSource(document.source)) {
      throw serviceInstructionReservedError();
    }
    return toRecord(document);
  }

  /** Texto vigente de um documento, para a tela abrir a edição preenchida. */
  async getContent(tenantId: string, id: string): Promise<string> {
    const chunks = await this.prisma.knowledgeChunk.findMany({
      where: { tenantId, documentId: id },
      orderBy: { createdAt: "asc" },
      select: { content: true },
    });
    return chunks.map((chunk) => chunk.content).join("\n\n");
  }

  async create(
    input: CreateKnowledgeDocumentInput,
  ): Promise<KnowledgeDocumentRecord> {
    if (input.type === "BUSINESS_INFO") {
      throw businessInfoReservedError();
    }
    const tenantId = requireText(input.tenantId, "tenantId");
    const title = requireText(input.title, "title");
    const chunks = normalizeChunks(input.chunks);
    const source = input.source?.trim() || generateSource(input.type);
    if (isServiceInstructionSource(source)) {
      throw serviceInstructionReservedError();
    }
    const serviceId = input.serviceId?.trim() || null;

    const collision = await this.prisma.knowledgeDocument.findFirst({
      where: { tenantId, type: input.type, source, status: "ACTIVE" },
    });
    if (collision) {
      throw new AppError(
        "An active knowledge document already exists for this source.",
        { statusCode: 409, code: "KNOWLEDGE_DOCUMENT_SOURCE_CONFLICT" },
      );
    }

    const version = String(
      (await this.prisma.knowledgeDocument.count({
        where: { tenantId, type: input.type, source },
      })) + 1,
    );

    const created = await this.createVersion({
      tenantId,
      type: input.type,
      serviceId,
      title,
      source,
      version,
      chunks,
    });
    return toRecord(created);
  }

  async edit(
    input: EditKnowledgeDocumentInput,
  ): Promise<KnowledgeDocumentRecord> {
    const tenantId = requireText(input.tenantId, "tenantId");
    const current = await this.requireDocument(tenantId, input.id);
    if (isServiceInstructionSource(current.source)) {
      throw serviceInstructionReservedError();
    }
    if (current.status !== "ACTIVE") {
      throw new AppError(
        "Only the active version of a knowledge document can be edited.",
        { statusCode: 409, code: "KNOWLEDGE_DOCUMENT_NOT_ACTIVE" },
      );
    }
    if (current.type === "BUSINESS_INFO") {
      throw businessInfoReservedError();
    }

    const title = input.title !== undefined ? requireText(input.title, "title") : current.title;
    const serviceId =
      input.serviceId !== undefined ? input.serviceId?.trim() || null : current.serviceId;
    const chunks = normalizeChunks(input.chunks);

    return toRecord(
      await this.replaceVersion({
        current,
        title,
        serviceId,
        chunks,
      }),
    );
  }

  async deactivate(
    tenantId: string,
    id: string,
  ): Promise<KnowledgeDocumentRecord> {
    const current = await this.requireDocument(tenantId, id);
    if (isServiceInstructionSource(current.source)) {
      throw serviceInstructionReservedError();
    }
    if (current.status === "INACTIVE") return toRecord(current);
    const updated = await this.prisma.knowledgeDocument.update({
      where: { tenantId_id: { tenantId, id } },
      data: { status: "INACTIVE" },
    });
    return toRecord(updated);
  }

  /**
   * Texto vazio apaga: inativa a versão vigente e não cria outra, como a
   * instrução por serviço. Sem isso a profissional limpava o campo e a IA
   * seguia respondendo com o texto antigo (revisão de 2026-12-25).
   */
  async saveOtherInfo(
    input: SaveOtherInfoInput,
  ): Promise<KnowledgeDocumentRecord | null> {
    const tenantId = requireText(input.tenantId, "tenantId");
    const content = input.content.trim();
    const current = await this.prisma.knowledgeDocument.findFirst({
      where: {
        tenantId,
        type: "BUSINESS_INFO",
        source: OTHER_INFO_SOURCE,
        status: "ACTIVE",
      },
    });

    if (!content) {
      return current ? this.deactivate(tenantId, current.id) : null;
    }
    const chunks = normalizeChunks([{ content }]);

    if (!current) {
      const version = String(
        (await this.prisma.knowledgeDocument.count({
          where: { tenantId, type: "BUSINESS_INFO", source: OTHER_INFO_SOURCE },
        })) + 1,
      );
      return toRecord(
        await this.createVersion({
          tenantId,
          type: "BUSINESS_INFO",
          serviceId: null,
          title: OTHER_INFO_TITLE,
          source: OTHER_INFO_SOURCE,
          version,
          chunks,
        }),
      );
    }

    return toRecord(
      await this.replaceVersion({
        current,
        title: current.title,
        serviceId: current.serviceId,
        chunks,
      }),
    );
  }

  /**
   * Texto do documento BUSINESS_INFO ativo de source fixa, ou vazio quando o
   * tenant nunca salvou nada. `saveOtherInfo` grava o texto inteiro como um
   * unico chunk, entao o primeiro chunk do documento ja e o texto completo.
   */
  async getOtherInfo(tenantId: string): Promise<string> {
    return readOtherInfo(this.prisma, requireText(tenantId, "tenantId"));
  }

  /**
   * Grava, substitui ou remove a instrução privada de um serviço (Goal078).
   * Texto vazio remove: inativa a versão ativa, se houver, e não cria outra.
   * Texto igual ao vigente não gera versão nova. Acima de
   * `SERVICE_INSTRUCTION_MAX_LENGTH` caracteres recusa com 400, antes de
   * tocar o banco.
   */
  async saveServiceInstruction(
    input: SaveServiceInstructionInput,
  ): Promise<KnowledgeDocumentRecord | null> {
    const tenantId = requireText(input.tenantId, "tenantId");
    const serviceId = requireText(input.serviceId, "serviceId");
    const content = input.content.trim();
    if (content.length > SERVICE_INSTRUCTION_MAX_LENGTH) {
      throw new AppError(
        `content must be at most ${SERVICE_INSTRUCTION_MAX_LENGTH} characters.`,
        { statusCode: 400, code: "VALIDATION_ERROR" },
      );
    }
    const source = serviceInstructionSource(serviceId);
    const current = await this.prisma.knowledgeDocument.findFirst({
      where: { tenantId, type: "GUIDANCE", source, status: "ACTIVE" },
    });

    if (!content) {
      if (current) {
        await this.prisma.knowledgeDocument.update({
          where: { tenantId_id: { tenantId, id: current.id } },
          data: { status: "INACTIVE" },
        });
      }
      return null;
    }

    const chunks = normalizeChunks([{ content }]);

    if (!current) {
      const version = String(
        (await this.prisma.knowledgeDocument.count({
          where: { tenantId, type: "GUIDANCE", source },
        })) + 1,
      );
      return toRecord(
        await this.createVersion({
          tenantId,
          type: "GUIDANCE",
          serviceId,
          title: SERVICE_INSTRUCTION_TITLE,
          source,
          version,
          chunks,
        }),
      );
    }

    return toRecord(
      await this.replaceVersion({
        current,
        title: current.title,
        serviceId,
        chunks,
      }),
    );
  }

  /** Texto da instrução ativa de um serviço, ou vazio quando não há uma. */
  async getServiceInstruction(
    tenantId: string,
    serviceId: string,
  ): Promise<string> {
    const tenant = requireText(tenantId, "tenantId");
    const service = requireText(serviceId, "serviceId");
    const document = await this.prisma.knowledgeDocument.findFirst({
      where: {
        tenantId: tenant,
        type: "GUIDANCE",
        source: serviceInstructionSource(service),
        status: "ACTIVE",
      },
    });
    if (!document) return "";
    const chunk = await this.prisma.knowledgeChunk.findFirst({
      where: { tenantId: tenant, documentId: document.id },
      orderBy: { createdAt: "asc" },
    });
    return chunk?.content ?? "";
  }

  /**
   * Leitura em lote para o prompt: só as instruções ativas do tenant para os
   * `serviceId` pedidos, na ordem da lista recebida. Sem consulta ao banco
   * quando a lista é vazia.
   */
  async getServiceInstructions(
    tenantId: string,
    serviceIds: readonly string[],
  ): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    if (serviceIds.length === 0) return result;
    const tenant = requireText(tenantId, "tenantId");
    const sources = serviceIds.map(serviceInstructionSource);
    const documents = await this.prisma.knowledgeDocument.findMany({
      where: {
        tenantId: tenant,
        type: "GUIDANCE",
        source: { in: sources },
        status: "ACTIVE",
      },
    });
    if (documents.length === 0) return result;
    const documentIds = documents.map((document) => document.id);
    const chunks = await this.prisma.knowledgeChunk.findMany({
      where: { tenantId: tenant, documentId: { in: documentIds } },
      orderBy: { createdAt: "asc" },
    });
    const contentByDocumentId = new Map<string, string>();
    for (const chunk of chunks) {
      if (!contentByDocumentId.has(chunk.documentId)) {
        contentByDocumentId.set(chunk.documentId, chunk.content);
      }
    }
    for (const serviceId of serviceIds) {
      const document = documents.find(
        (candidate) => candidate.source === serviceInstructionSource(serviceId),
      );
      const content = document && contentByDocumentId.get(document.id);
      if (content) result.set(serviceId, content);
    }
    return result;
  }

  private async requireDocument(tenantId: string, id: string) {
    const document = await this.prisma.knowledgeDocument.findFirst({
      where: { tenantId, id },
    });
    if (!document) {
      throw new AppError("Knowledge document not found.", {
        statusCode: 404,
        code: "KNOWLEDGE_DOCUMENT_NOT_FOUND",
      });
    }
    return document;
  }

  /** Cria a primeira versão de um `source` novo: sem versão anterior a inativar. */
  private async createVersion(input: {
    tenantId: string;
    type: KnowledgeDocumentType;
    serviceId: string | null;
    title: string;
    source: string;
    version: string;
    chunks: Array<{ content: string; metadata: Record<string, unknown> }>;
  }) {
    const checksum = computeChecksum({
      type: input.type,
      title: input.title,
      serviceId: input.serviceId,
      source: input.source,
      chunks: input.chunks,
    });
    const embeddings = await this.embedOrThrow(input);

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.knowledgeDocument.create({
        data: {
          id: randomUUID(),
          tenantId: input.tenantId,
          type: input.type,
          serviceId: input.serviceId,
          title: input.title,
          source: input.source,
          version: input.version,
          checksum,
          status: "ACTIVE",
        },
      });
      await this.chunkIndexer.writeChunks(tx, {
        tenantId: input.tenantId,
        documentId: created.id,
        chunks: withEmbeddings(input.chunks, embeddings),
      });
      return created;
    });
  }

  /**
   * Substitui a versão vigente: se o conteúdo não mudou (mesmo checksum), não
   * gera versão nova e não chama o provider de embedding. Caso contrário,
   * calcula o embedding antes de abrir a transação e, dentro dela, inativa a
   * versão vigente e insere a nova com os chunks.
   */
  private async replaceVersion(input: {
    current: {
      id: string;
      tenantId: string;
      type: KnowledgeDocumentType;
      source: string;
      checksum: string;
    };
    title: string;
    serviceId: string | null;
    chunks: Array<{ content: string; metadata: Record<string, unknown> }>;
  }) {
    const { current } = input;
    const checksum = computeChecksum({
      type: current.type,
      title: input.title,
      serviceId: input.serviceId,
      source: current.source,
      chunks: input.chunks,
    });
    if (checksum === current.checksum) {
      return this.requireDocument(current.tenantId, current.id);
    }

    const embeddings = await this.embedOrThrow({
      tenantId: current.tenantId,
      type: current.type,
      title: input.title,
      chunks: input.chunks,
    });
    const version = String(
      await this.prisma.knowledgeDocument.count({
        where: { tenantId: current.tenantId, type: current.type, source: current.source },
      }).then((count) => count + 1),
    );

    return this.prisma.$transaction(async (tx) => {
      const deactivated = await tx.knowledgeDocument.updateMany({
        where: { tenantId: current.tenantId, id: current.id, status: "ACTIVE" },
        data: { status: "INACTIVE" },
      });
      if (deactivated.count === 0) {
        throw new AppError(
          "Only the active version of a knowledge document can be edited.",
          { statusCode: 409, code: "KNOWLEDGE_DOCUMENT_NOT_ACTIVE" },
        );
      }
      const created = await tx.knowledgeDocument.create({
        data: {
          id: randomUUID(),
          tenantId: current.tenantId,
          type: current.type,
          serviceId: input.serviceId,
          title: input.title,
          source: current.source,
          version,
          checksum,
          status: "ACTIVE",
        },
      });
      await this.chunkIndexer.writeChunks(tx, {
        tenantId: current.tenantId,
        documentId: created.id,
        chunks: withEmbeddings(input.chunks, embeddings),
      });
      return created;
    });
  }

  private async embedOrThrow(input: {
    tenantId: string;
    type: KnowledgeDocumentType;
    title: string;
    chunks: Array<{ content: string }>;
  }): Promise<number[][]> {
    try {
      return await this.chunkIndexer.embedChunks(
        input.chunks.map((chunk) => textToEmbed(input, chunk.content)),
        input.tenantId,
      );
    } catch (error) {
      throw new KnowledgeIndexUnavailableError(error);
    }
  }
}

/**
 * O que entra no vetor: a pergunta (título) junto da resposta. Só com a
 * resposta, "vocês aceitam cartão?" era comparada com "Sim, todas as
 * bandeiras" e ficava abaixo do corte (revisão de 2026-12-25). O trecho
 * gravado e devolvido à IA continua sendo só a resposta. "Outras informações"
 * tem título fixo, que não diz nada sobre o texto.
 */
function textToEmbed(
  document: { type: KnowledgeDocumentType; title: string },
  content: string,
): string {
  return document.type === "BUSINESS_INFO"
    ? content
    : `${document.title}\n${content}`;
}

function businessInfoReservedError(): AppError {
  return new AppError(
    "BUSINESS_INFO documents are managed through the other-info endpoint.",
    { statusCode: 409, code: "KNOWLEDGE_BUSINESS_INFO_RESERVED" },
  );
}

function serviceInstructionSource(serviceId: string): string {
  return `${SERVICE_INSTRUCTION_SOURCE_PREFIX}${serviceId}`;
}

function isServiceInstructionSource(source: string): boolean {
  return source.startsWith(SERVICE_INSTRUCTION_SOURCE_PREFIX);
}

function serviceInstructionReservedError(): AppError {
  return new AppError(
    "This source is managed through the service-instruction endpoint.",
    { statusCode: 409, code: "KNOWLEDGE_SOURCE_RESERVED" },
  );
}

function generateSource(type: KnowledgeDocumentType): string {
  return `${type.toLowerCase()}/${randomUUID()}`;
}

function normalizeChunks(
  chunks: KnowledgeChunkInput[],
): Array<{ content: string; metadata: Record<string, unknown> }> {
  if (chunks.length === 0) {
    throw new AppError("Knowledge document requires at least one chunk.", {
      statusCode: 400,
      code: "VALIDATION_ERROR",
    });
  }
  return chunks.map((chunk) => ({
    content: requireText(chunk.content, "chunk.content"),
    metadata: chunk.metadata ?? {},
  }));
}

function withEmbeddings(
  chunks: Array<{ content: string; metadata: Record<string, unknown> }>,
  embeddings: number[][],
): Array<{ content: string; metadata: Record<string, unknown>; embedding: number[] }> {
  return chunks.map((chunk, index) => ({
    ...chunk,
    embedding: embeddings[index] ?? [],
  }));
}

function computeChecksum(input: {
  type: KnowledgeDocumentType;
  title: string;
  serviceId: string | null;
  source: string;
  chunks: Array<{ content: string; metadata: Record<string, unknown> }>;
}): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        type: input.type,
        title: input.title,
        serviceId: input.serviceId,
        source: input.source,
        chunks: input.chunks,
        // Marca o vetor com a pergunta dentro (`textToEmbed`): salvar de novo,
        // mesmo sem mudar nada, refaz o vetor de quem é anterior.
        ...(input.type === "BUSINESS_INFO" ? {} : { embeds: "title+content" }),
      }),
    )
    .digest("hex");
}

function requireText(value: string, field: string): string {
  const normalized = value.trim();
  if (!normalized) {
    throw new AppError(`${field} is required.`, {
      statusCode: 400,
      code: "VALIDATION_ERROR",
    });
  }
  return normalized;
}

function toRecord(document: {
  id: string;
  tenantId: string;
  type: KnowledgeDocumentType;
  serviceId: string | null;
  title: string;
  source: string;
  version: string;
  checksum: string;
  status: KnowledgeDocumentStatus;
  createdAt: Date;
  updatedAt: Date;
}): KnowledgeDocumentRecord {
  return { ...document };
}
