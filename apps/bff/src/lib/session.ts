import { createHash, createHmac, timingSafeEqual } from "node:crypto";

import { env } from "../config/env.js";
import { adminEmails } from "./admin-emails.js";
import { getPrisma } from "./prisma.js";
import { SUPPORT_SESSION_MINUTES } from "./support-access.js";

/**
 * Estado de sessão revogável no servidor.
 *
 * O JWT continua sendo o portador (cookie ou Bearer), mas passa a carregar
 * apenas `sid`. Toda autorização consulta esta tabela: sessão inexistente,
 * expirada ou revogada não autoriza operação, independentemente de o JWT ainda
 * estar dentro da validade criptográfica.
 */
export type SessionRevocationReason =
  | "LOGOUT"
  | "LOGOUT_ALL_DEVICES"
  | "PASSWORD_CHANGED"
  | "PASSWORD_RESET"
  | "ACCOUNT_SUSPENDED"
  | "ADMIN_SIGN_OUT";

export interface IssuedSession {
  sessionId: string;
  csrfToken: string;
  expiresAt: Date;
}

export interface ActiveSession {
  id: string;
  userId: string;
  email: string;
  csrfTokenHash: string;
  expiresAt: Date;
  /** Quem da administração abriu a sessão (D-259); nulo na da própria pessoa. */
  supportAdminEmail: string | null;
}

const CSRF_LABEL = "avenly:csrf:";
const LEGACY_CSRF_LABEL = "atendly:csrf:";

export function sessionTtlSeconds(): number {
  return env.SESSION_TTL_HOURS * 60 * 60;
}

export function hashCsrfToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Token de CSRF derivado da identidade da sessão.
 *
 * Derivar em vez de sortear não enfraquece a prova — continua sendo um valor
 * imprevisível sem o segredo do servidor, e o par conferido continua sendo o
 * hash guardado naquela sessão. O que a derivação acrescenta é poder devolver o
 * mesmo token de novo: o navegador que recarrega a página, ou uma segunda aba,
 * recupera o token pela resposta do BFF em vez de depender de ler um cookie que
 * em produção mora em outro host e é ilegível pelo script do frontend.
 */
export function deriveCsrfToken(sessionId: string): string {
  return createHmac("sha256", env.JWT_SECRET)
    .update(`${CSRF_LABEL}${sessionId}`)
    .digest("base64url");
}

/**
 * Sessão aberta antes da troca do rótulo tem gravado o hash do token do rótulo
 * antigo. O token que ela recebe de volta é o do rótulo cujo hash é o gravado:
 * o novo se bater, senão o antigo se bater. Nada é reescrito na sessão.
 */
export function sessionCsrfTokenFor(session: {
  id: string;
  csrfTokenHash: string;
}): string {
  const current = deriveCsrfToken(session.id);
  if (csrfTokenMatches(current, session.csrfTokenHash)) return current;

  const legacy = deriveLegacyCsrfToken(session.id);
  if (csrfTokenMatches(legacy, session.csrfTokenHash)) return legacy;

  return current;
}

function deriveLegacyCsrfToken(sessionId: string): string {
  return createHmac("sha256", env.JWT_SECRET)
    .update(`${LEGACY_CSRF_LABEL}${sessionId}`)
    .digest("base64url");
}

export function csrfTokenMatches(provided: string, expectedHash: string): boolean {
  const left = Buffer.from(hashCsrfToken(provided));
  const right = Buffer.from(expectedHash);
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function createUserSession(
  userId: string,
  supportAdminEmail: string | null = null,
): Promise<IssuedSession> {
  const seconds = supportAdminEmail
    ? SUPPORT_SESSION_MINUTES * 60
    : sessionTtlSeconds();
  const expiresAt = new Date(Date.now() + seconds * 1_000);
  const session = await getPrisma().userSession.create({
    data: { userId, csrfTokenHash: "", expiresAt, supportAdminEmail },
    select: { id: true },
  });
  const csrfToken = deriveCsrfToken(session.id);
  await getPrisma().userSession.update({
    where: { id: session.id },
    data: { csrfTokenHash: hashCsrfToken(csrfToken) },
  });

  return { sessionId: session.id, csrfToken, expiresAt };
}

export async function loadActiveSession(
  sessionId: string,
): Promise<ActiveSession | null> {
  const session = await getPrisma().userSession.findUnique({
    where: { id: sessionId },
    select: {
      id: true,
      userId: true,
      csrfTokenHash: true,
      expiresAt: true,
      revokedAt: true,
      supportAdminEmail: true,
      user: { select: { email: true, suspendedAt: true } },
    },
  });

  if (!session) return null;
  if (session.revokedAt || session.user.suspendedAt) return null;
  if (session.expiresAt.getTime() <= Date.now()) return null;
  // Quem saiu da administração perde na hora também as contas que abriu.
  if (
    session.supportAdminEmail &&
    !adminEmails().includes(session.supportAdminEmail)
  ) {
    return null;
  }

  return {
    id: session.id,
    userId: session.userId,
    email: session.user.email,
    csrfTokenHash: session.csrfTokenHash,
    expiresAt: session.expiresAt,
    supportAdminEmail: session.supportAdminEmail,
  };
}

/** Revoga uma sessão. Idempotente: revogar de novo não reativa nem falha. */
export async function revokeSession(
  sessionId: string,
  reason: SessionRevocationReason,
): Promise<void> {
  await getPrisma().userSession.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: new Date(), revokedReason: reason },
  });
}

/**
 * Revoga todas as sessões vivas do usuário. Usado por troca e reset de senha,
 * de modo que cookie e Bearer emitidos antes deixam de valer.
 */
export async function revokeAllUserSessions(
  userId: string,
  reason: SessionRevocationReason,
): Promise<number> {
  const result = await getPrisma().userSession.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date(), revokedReason: reason },
  });
  return result.count;
}

const ACTIVITY_INTERVAL_MS = 5 * 60_000;
const lastTouches = new Map<string, number>();

/**
 * Registra que a pessoa usou o app (D-245), no máximo uma vez a cada cinco
 * minutos por sessão. Nunca atrasa nem derruba a requisição: quem chama não
 * espera, e a falha é descartada. Suporte não é uso da pessoa (D-259).
 */
export async function touchSession(
  session: Pick<ActiveSession, "id" | "userId" | "supportAdminEmail">,
  now = new Date(),
): Promise<void> {
  if (session.supportAdminEmail) return;
  if (now.getTime() - (lastTouches.get(session.id) ?? 0) < ACTIVITY_INTERVAL_MS)
    return;
  // Sessão encerrada nunca volta: esvaziar custa só uma gravação a mais.
  if (lastTouches.size > 10_000) lastTouches.clear();
  lastTouches.set(session.id, now.getTime());
  const hour = new Date(now);
  hour.setUTCMinutes(0, 0, 0);
  try {
    await getPrisma().userSession.updateMany({
      where: { id: session.id, revokedAt: null },
      data: { lastUsedAt: now },
    });
    await getPrisma().userActivityHour.createMany({
      data: [{ userId: session.userId, hour }],
      skipDuplicates: true,
    });
  } catch {
    lastTouches.delete(session.id);
  }
}
