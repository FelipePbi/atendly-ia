import { PrismaPg } from "@prisma/adapter-pg";

import { env } from "../../config/env.js";
import { PrismaClient } from "../../generated/prisma/client.js";
import {
  createScopedPool,
  isolatePrismaBatches,
} from "../../shared/db-scope.js";
import { AppError } from "../../shared/errors/app-error.js";

let prisma: PrismaClient | undefined;

export function getPrisma(): PrismaClient {
  if (!env.DATABASE_URL) {
    throw new AppError(
      "CONFIGURATION_ERROR",
      "DATABASE_URL is not configured.",
      500,
    );
  }

  if (prisma) return prisma;
  prisma = new PrismaClient({
    adapter: new PrismaPg(createScopedPool(env.DATABASE_URL), {
      disposeExternalPool: true,
    }),
    log: env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });
  return isolatePrismaBatches(prisma);
}

export async function checkDatabaseConnection(): Promise<void> {
  await getPrisma().$queryRaw`SELECT 1`;
}

export async function disconnectPrisma(): Promise<void> {
  await prisma?.$disconnect();
  prisma = undefined;
}
