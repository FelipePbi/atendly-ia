import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: withAllTenants(
      process.env.DIRECT_DATABASE_URL?.trim() ||
      process.env.DATABASE_URL ||
      "postgresql://user:password@localhost:5432/avenly_bff",
    ),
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
