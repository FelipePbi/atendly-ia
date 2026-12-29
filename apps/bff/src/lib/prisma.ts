import { PrismaPg } from "@prisma/adapter-pg";

import { env } from "../config/env.js";
import { PrismaClient } from "../generated/prisma/client.js";
import { createScopedPool, isolatePrismaBatches } from "./db-scope.js";
import { AppError } from "./errors.js";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

export function getPrisma(): PrismaClient {
  if (!env.DATABASE_URL) {
    throw new AppError(
      "CONFIGURATION_ERROR",
      "DATABASE_URL is not configured.",
      500,
    );
  }

  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = new PrismaClient({
      adapter: new PrismaPg(createScopedPool(env.DATABASE_URL), {
        disposeExternalPool: true,
      }),
      log: env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
    });
    isolatePrismaBatches(globalForPrisma.prisma);
  }

  return globalForPrisma.prisma;
}

export async function disconnectPrisma(): Promise<void> {
  await globalForPrisma.prisma?.$disconnect();
}
