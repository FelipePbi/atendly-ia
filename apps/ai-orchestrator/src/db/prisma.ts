import { PrismaPg } from "@prisma/adapter-pg";

import { env } from "../config/env.js";
import { PrismaClient } from "../generated/prisma/client.js";
import { createScopedPool, isolatePrismaBatches } from "../lib/db-scope.js";

export const prisma = isolatePrismaBatches(
  new PrismaClient({
    adapter: new PrismaPg(createScopedPool(env.DATABASE_URL), {
      disposeExternalPool: true,
    }),
  }),
);
