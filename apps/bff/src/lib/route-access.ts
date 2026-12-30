import type { FastifyInstance, RouteOptions } from "fastify";

import { requireAdmin } from "../modules/admin/session.js";
import { requireAuth } from "./auth.js";
import { requireTenantContext } from "./tenant-context.js";

/**
 * Quem alcança cada rota (D-246).
 *
 * - `PUBLIC`: sem sessão. Só o que está em `PUBLIC_ROUTES`.
 * - `SESSION`: sessão válida, sem dado de negócio.
 * - `TENANT`: sessão válida e o negócio dela; todo o app da profissional.
 * - `ADMIN`: administrador da plataforma, com cookie e origem próprios.
 */
export type RouteAccess = "ADMIN" | "PUBLIC" | "SESSION" | "TENANT";

export const PUBLIC_ROUTES: ReadonlySet<string> = new Set([
  "GET /health",
  "GET /health/dependencies",
  "POST /v1/auth/register",
  "POST /v1/auth/login",
  // Revoga a sessão apresentada, se houver; sem sessão só limpa o cookie.
  "POST /v1/auth/logout",
  "POST /v1/auth/forgot-password",
  "POST /v1/auth/reset-password",
  "POST /v1/admin/auth/login",
  "POST /v1/admin/auth/request-access",
  "POST /v1/admin/auth/set-password",
  // Quem prova o acesso é o código do link pessoal, no corpo (D-247).
  "POST /v1/customer-area",
  // Modelo e cor da própria página, com o mesmo link (D-265).
  "PUT /v1/customer-area/look",
  // A foto dela, vista e trocada com o mesmo link (D-263).
  "POST /v1/customer-area/photo",
  "PUT /v1/customer-area/photo",
  // Só anota o acesso à mesma página; não devolve nada (D-260).
  "POST /v1/customer-area/visit",
  // Mostra só a oferta do negócio, nunca de quem é o convite (D-249).
  "POST /v1/referral-invite",
]);

declare module "fastify" {
  interface FastifyInstance {
    /** `MÉTODO /caminho` de cada rota registrada e quem a alcança. */
    routeAccess: ReadonlyMap<string, RouteAccess>;
  }
}

/**
 * Recusa subir com rota sem guarda que não tenha sido declarada pública: uma
 * rota nova não nasce aberta por esquecimento. Precisa vir antes das rotas.
 */
export function enforceRouteAccess(app: FastifyInstance): void {
  const table = new Map<string, RouteAccess>();
  app.decorate("routeAccess", table);
  app.addHook("onRoute", (route) => {
    for (const method of [route.method].flat()) {
      // Preflight do CORS: responde só cabeçalhos.
      if (method === "OPTIONS") continue;
      const key = `${method === "HEAD" ? "GET" : method} ${route.url}`;
      const access =
        guardOf(route) ?? (PUBLIC_ROUTES.has(key) ? "PUBLIC" : null);
      if (!access) {
        throw new Error(
          `Route ${key} has no access guard and is not declared public.`,
        );
      }
      table.set(key, access);
    }
  });
}

function guardOf(route: RouteOptions): RouteAccess | null {
  const guards = new Set<unknown>([route.preHandler].flat());
  if (guards.has(requireAdmin)) return "ADMIN";
  if (guards.has(requireTenantContext)) return "TENANT";
  if (guards.has(requireAuth)) return "SESSION";
  return null;
}
