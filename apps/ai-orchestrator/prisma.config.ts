import "dotenv/config";

import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: withAllTenants(
      process.env.DATABASE_URL ??
      "postgresql://user:password@localhost:5432/avenly_ai_orchestrator",
    ),
    // Banco de sombra usado apenas por `prisma migrate diff --from-migrations`,
    // para conferir que schema e migrations não divergiram. Sem a variável, o
    // comando falha explicitamente em vez de escolher um banco por conta.
    shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL,
  },
});

/**
 * As tabelas de negocio negam tudo sem `app.tenant_id` (RLS, D-246). A migracao
 * trata de todos os negocios: sem isto, um backfill futuro nao acharia linha
 * nenhuma e terminaria "com sucesso".
 */
function withAllTenants(url: string): string {
  return url + (url.includes("?") ? "&" : "?") + "options=-c%20app.tenant_id%3D*";
}
