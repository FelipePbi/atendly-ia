import type { FastifyRequest } from "fastify";
import { z } from "zod";

import { openDbScope, setDbScope } from "../db-scope.js";
import { AppError } from "../errors/app-error.js";
import {
  identifyInternalClient,
  internalAuthConfigured,
  type InternalClient,
  SERVICE_AUDIENCE,
} from "./internal-credentials.js";

const internalHeadersSchema = z.object({
  "x-tenant-id": z.string().trim().min(1).max(128),
  "x-user-id": z.string().trim().min(1).max(128),
  "x-request-id": z.string().trim().min(1).max(128),
  "x-booking-grant": z.string().trim().min(1).max(128).optional(),
});

export interface InternalRequestContext {
  tenantId: string;
  userId: string;
  requestId: string;
  caller: InternalClient["callerId"];
  /** Horario liberado pela profissional, apresentado pela IA (D-237). */
  bookingGrantId?: string;
}

/** Quem chamou, pela credencial, e so no uso que a rota aceita. */
function authenticate(
  request: FastifyRequest,
  use: InternalClient["use"],
): InternalClient {
  if (!internalAuthConfigured()) {
    throw new AppError(
      "CONFIGURATION_ERROR",
      "Internal authentication is not configured.",
      500,
    );
  }

  const authorization = request.headers.authorization;
  const providedToken = authorization?.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length).trim()
    : "";

  // Identidade vem da credencial; a audiência declarada é apenas conferida
  // contra este serviço e nunca substitui a verificação.
  const client = identifyInternalClient(providedToken);
  if (client?.use !== use) {
    throw new AppError("UNAUTHORIZED", "Invalid internal credentials.", 401);
  }

  const audience = request.headers["x-service-audience"];
  const declaredAudience = Array.isArray(audience) ? audience[0] : audience;
  if (declaredAudience && declaredAudience.trim() !== SERVICE_AUDIENCE) {
    throw new AppError("FORBIDDEN", "Invalid internal audience.", 403);
  }
  return client;
}

/** Rota da area administrativa: sem negocio no contexto, so leitura (D-245). */
export async function requirePlatformAuth(
  request: FastifyRequest,
): Promise<void> {
  authenticate(request, "platform");
  openDbScope();
}

/**
 * Leitura da area da cliente (D-247). Nao abre o banco: o negocio vem do
 * codigo, e so quem o resolve define o contexto.
 */
export async function requireCustomerAreaAuth(
  request: FastifyRequest,
): Promise<void> {
  authenticate(request, "customer-area");
}

export async function requireInternalAuth(
  request: FastifyRequest,
): Promise<void> {
  const client = authenticate(request, "command");

  const parsedHeaders = internalHeadersSchema.safeParse(request.headers);
  if (!parsedHeaders.success) {
    throw new AppError(
      "INVALID_INTERNAL_CONTEXT",
      "Tenant, user and request context headers are required.",
      400,
      z.flattenError(parsedHeaders.error).fieldErrors,
    );
  }

  setDbScope(parsedHeaders.data["x-tenant-id"]);
  request.internalContext = {
    tenantId: parsedHeaders.data["x-tenant-id"],
    userId: parsedHeaders.data["x-user-id"],
    requestId: parsedHeaders.data["x-request-id"],
    caller: client.callerId,
    bookingGrantId: parsedHeaders.data["x-booking-grant"],
  };
}

export function currentInternalContext(
  request: FastifyRequest,
): InternalRequestContext {
  if (!request.internalContext) {
    throw new AppError(
      "INVALID_INTERNAL_CONTEXT",
      "Internal request context is required.",
      400,
    );
  }

  return request.internalContext;
}

/**
 * Origem derivada do chamador autenticado (Goal009, residuo do Goal008): o
 * BFF fala em nome de uma pessoa (`USER`), a IA fala em nome dela mesma
 * (`AI`). Nunca lida do corpo — um `source` divergente no corpo e ignorado,
 * porque a credencial ja prova quem esta chamando.
 */
export function callerSource(
  caller: InternalRequestContext["caller"],
): "AI" | "USER" {
  return caller === "ai-orchestrator" ? "AI" : "USER";
}

/**
 * So o BFF (pessoa humana) pode criar excecao, bloqueio, compromisso ou
 * serie deles: a IA nunca decide indisponibilidade, override ou grade do
 * negocio (Goal009). Chamado pelas rotas que a IA nao pode alcançar mesmo
 * tendo credencial interna valida.
 */
export function requireHumanCaller(
  context: InternalRequestContext,
): void {
  if (context.caller === "ai-orchestrator") {
    throw new AppError(
      "AI_CALLER_NOT_ALLOWED",
      "The AI cannot create or manage exceptions, blocks, personal commitments or their series.",
      403,
    );
  }
}

/** Rota da conversa com a cliente (D-247): só a IA, no negócio do contexto. */
export function requireAiCaller(context: InternalRequestContext): void {
  if (context.caller !== "ai-orchestrator") {
    throw new AppError(
      "AI_CALLER_REQUIRED",
      "Only the AI can use the conversation routes.",
      403,
    );
  }
}

/**
 * Só quem entrega ao cliente reivindica e liquida intenção de envio
 * (Goal021). É o inverso de {@link requireHumanCaller}: a varredura é do
 * entregador — hoje a IA —, e ela é a única rota interna que atravessa
 * negócios, porque a fila de envio vence por `dueAt` e não por tenant. O BFF
 * fala em nome de uma pessoa de um negócio só e não tem o que fazer aqui.
 */
export function requireDeliveryCaller(
  context: InternalRequestContext,
): void {
  if (context.caller !== "ai-orchestrator") {
    throw new AppError(
      "DELIVERY_CALLER_REQUIRED",
      "Only the delivery caller can claim or settle notification intents.",
      403,
    );
  }
  openDbScope();
}
