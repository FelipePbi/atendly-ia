import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import type { FastifyReply, FastifyRequest } from "fastify";

import { env } from "../config/env.js";
import { AppError } from "./errors.js";
import { getPrisma } from "./prisma.js";

/**
 * Limite de tentativas por conta (D-246), além do limite por IP: um ataque
 * distribuído contra uma conta troca de IP a cada tentativa.
 *
 * A contagem é gravada **antes** de conferir a senha, numa instrução só, para
 * que tentativas simultâneas não passem todas pela mesma porta. Vale também
 * para e-mail que não existe: a recusa não conta quem tem conta.
 *
 * O bloqueio é curto, cresce até quinze minutos e nunca é definitivo.
 */
export type ThrottleKind = "admin-login" | "login" | "password-change";

const FREE_ATTEMPTS = 10;
const MAX_BLOCK_MINUTES = 15;
const FORGET_AFTER_MINUTES = 60;

export async function countAttempt(
  request: FastifyRequest,
  kind: ThrottleKind,
  subject: string,
): Promise<{ succeeded: () => Promise<void> }> {
  const key = throttleKey(kind, subject);
  const [counted] = await getPrisma().$queryRaw<{ attempts: number }[]>`
    INSERT INTO "AuthThrottle" AS t ("key", "kind", "attempts", "expiresAt")
    VALUES (${key}, ${kind}, 1, now() + make_interval(mins => ${FORGET_AFTER_MINUTES}::int))
    ON CONFLICT ("key") DO UPDATE SET
      "attempts" = CASE WHEN t."expiresAt" <= now() THEN 1 ELSE t."attempts" + 1 END,
      "blockedUntil" = CASE
        WHEN t."expiresAt" <= now() OR t."attempts" + 1 < ${FREE_ATTEMPTS}::int THEN NULL
        ELSE now() + make_interval(mins => LEAST(
          ${MAX_BLOCK_MINUTES}::int,
          power(2, LEAST(t."attempts" + 1 - ${FREE_ATTEMPTS}::int, 10))::int
        ))
      END,
      "expiresAt" = now() + make_interval(mins => ${FORGET_AFTER_MINUTES}::int)
    WHERE t."blockedUntil" IS NULL OR t."blockedUntil" <= now()
    RETURNING t."attempts"`;
  if (!counted) {
    request.log.warn({ event: "auth.throttled", kind }, "Attempts throttled");
    throw new AppError(
      "RATE_LIMITED",
      "Muitas tentativas. Aguarde alguns minutos e tente novamente.",
      429,
    );
  }
  return { succeeded: () => clearAttempts(kind, subject) };
}

export async function clearAttempts(
  kind: ThrottleKind,
  subject: string,
): Promise<void> {
  await getPrisma().authThrottle.deleteMany({
    where: { key: throttleKey(kind, subject) },
  });
}

/**
 * Cota de envio por conta: falso quando o e-mail já recebeu o que podia na
 * hora. Quem chama responde o mesmo nos dois casos.
 */
export async function withinSendQuota(
  kind: "admin-access" | "forgot-password",
  subject: string,
  max = 3,
): Promise<boolean> {
  const rows = await getPrisma().$queryRaw<{ attempts: number }[]>`
    INSERT INTO "AuthThrottle" AS t ("key", "kind", "attempts", "expiresAt")
    VALUES (${throttleKey(kind, subject)}, ${kind}, 1, now() + interval '1 hour')
    ON CONFLICT ("key") DO UPDATE SET
      "attempts" = CASE WHEN t."expiresAt" <= now() THEN 1 ELSE t."attempts" + 1 END,
      "expiresAt" = CASE WHEN t."expiresAt" <= now() THEN now() + interval '1 hour' ELSE t."expiresAt" END
    WHERE t."expiresAt" <= now() OR t."attempts" < ${max}::int
    RETURNING t."attempts"`;
  return rows.length > 0;
}

/** Contas com bloqueio na última hora: o vigia avisa quando são muitas. */
export async function recentlyBlockedAccounts(): Promise<number> {
  const [row] = await getPrisma().$queryRaw<{ total: number }[]>`
    SELECT count(*)::int AS "total" FROM "AuthThrottle"
    WHERE "blockedUntil" >= now() - interval '1 hour'`;
  return row?.total ?? 0;
}

export async function forgetExpiredAttempts(): Promise<void> {
  await getPrisma()
    .$executeRaw`DELETE FROM "AuthThrottle" WHERE "expiresAt" < now()`;
}

/** O e-mail não fica legível na tabela. */
function throttleKey(kind: string, subject: string): string {
  return createHmac("sha256", env.JWT_SECRET)
    .update(`avenly:throttle:${kind}:${subject}`)
    .digest("base64url");
}

/**
 * Aparelho que já entrou nesta conta. Conta as próprias tentativas: quem erra a
 * senha de outra pessoa de propósito bloqueia a si, nunca a dona da conta.
 * O cookie não autentica nada, só escolhe a contagem.
 */
export const DEVICE_COOKIE_NAME = "avenly_device";
const DEVICE_TTL_SECONDS = 180 * 24 * 60 * 60;

export function knownDevice(
  request: FastifyRequest,
  userId: string,
): string | null {
  const [id, signature] = (request.cookies[DEVICE_COOKIE_NAME] ?? "").split(
    ".",
  );
  if (!id || !signature) return null;
  return safeEqual(signature, deviceSignature(userId, id)) ? id : null;
}

export function rememberDevice(
  request: FastifyRequest,
  reply: FastifyReply,
  userId: string,
): void {
  if (knownDevice(request, userId)) return;
  const id = randomBytes(16).toString("base64url");
  reply.setCookie(DEVICE_COOKIE_NAME, `${id}.${deviceSignature(userId, id)}`, {
    httpOnly: true,
    secure: env.COOKIE_SECURE || env.COOKIE_SAME_SITE === "none",
    sameSite: env.COOKIE_SAME_SITE,
    path: "/",
    maxAge: DEVICE_TTL_SECONDS,
  });
}

function deviceSignature(userId: string, id: string): string {
  return createHmac("sha256", env.JWT_SECRET)
    .update(`avenly:device:${userId}:${id}`)
    .digest("base64url");
}

export function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}
