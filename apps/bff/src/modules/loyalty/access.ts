import type { FastifyRequest } from "fastify";

import { env } from "../../config/env.js";
import { currentUser } from "../../lib/auth.js";
import { AppError } from "../../lib/errors.js";

/**
 * Quem enxerga a Fidelidade durante o teste (D-247). Abrir para todas é pôr
 * `*` na variável; tirar a trava do código é o passo seguinte.
 */
export function loyaltyEnabledFor(email: string): boolean {
  const allowed = env.LOYALTY_ACCOUNT_EMAILS.toLowerCase()
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return allowed.includes("*") || allowed.includes(email.trim().toLowerCase());
}

/** Fora do teste a rota não existe: a recusa não conta que há algo ali. */
export async function requireLoyaltyAccess(
  request: FastifyRequest,
): Promise<void> {
  if (!loyaltyEnabledFor(currentUser(request).email)) {
    throw new AppError("NOT_FOUND", "Route not found.", 404);
  }
}
