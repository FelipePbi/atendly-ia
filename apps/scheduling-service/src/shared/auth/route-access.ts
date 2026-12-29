import type { FastifyInstance } from "fastify";

import {
  requireCustomerAreaAuth,
  requireInternalAuth,
  requirePlatformAuth,
} from "./internal-auth.js";

const GUARDS = [
  requireCustomerAreaAuth,
  requireInternalAuth,
  requirePlatformAuth,
];
const PUBLIC_ROUTES: ReadonlySet<string> = new Set(["/health"]);

/**
 * Recusa subir com rota sem credencial interna que não esteja na lista pública:
 * rota nova não nasce aberta por esquecimento (D-246). Precisa vir antes das
 * rotas.
 */
export function enforceInternalRoutes(app: FastifyInstance): void {
  app.addHook("onRoute", (route) => {
    const guards = new Set<unknown>([route.preHandler].flat());
    if (GUARDS.some((guard) => guards.has(guard))) return;
    if (!PUBLIC_ROUTES.has(route.url)) {
      throw new Error(`Route ${route.url} has no internal credential guard.`);
    }
  });
}
