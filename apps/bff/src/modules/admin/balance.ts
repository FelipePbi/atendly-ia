import type { AdminBalance } from "@avenly-ia/public-api-contract";

import { getPrisma } from "../../lib/prisma.js";
import type { PlatformSources } from "./sources.js";

const DAY_MS = 24 * 3_600_000;
const LOW_USD = 1;
const LOW_DAYS = 5;

/**
 * Saldo estimado da OpenAI (D-245). A API dela não informa saldo, então vale a
 * última leitura digitada menos o consumo medido desde então. Gasto feito por
 * fora da plataforma, com a mesma chave, só entra na leitura seguinte.
 */
export async function aiBalance(
  sources: Pick<PlatformSources, "aiCostSince">,
  now = new Date(),
): Promise<AdminBalance> {
  const reading = await getPrisma().aiBalanceReading.findFirst({
    orderBy: { readAt: "desc" },
  });
  if (!reading) return estimateBalance(null, null, null);
  const [spent, week] = await Promise.all([
    sources.aiCostSince(reading.readAt).catch(() => null),
    sources
      .aiCostSince(new Date(now.getTime() - 7 * DAY_MS))
      .catch(() => null),
  ]);
  return estimateBalance(
    {
      amountUsd: Number(reading.amountUsd),
      readAt: reading.readAt.toISOString(),
      createdBy: reading.createdBy,
    },
    spent,
    week,
  );
}

export function estimateBalance(
  reading: AdminBalance["reading"],
  spentSinceUsd: number | null,
  lastWeekUsd: number | null,
): AdminBalance {
  const estimatedUsd =
    reading && spentSinceUsd !== null
      ? Math.max(0, reading.amountUsd - spentSinceUsd)
      : null;
  const dailyAverageUsd = lastWeekUsd === null ? null : lastWeekUsd / 7;
  const daysLeft =
    estimatedUsd !== null && dailyAverageUsd
      ? estimatedUsd / dailyAverageUsd
      : null;
  return {
    reading,
    spentSinceUsd: reading ? spentSinceUsd : null,
    estimatedUsd,
    dailyAverageUsd,
    daysLeft,
    low:
      estimatedUsd !== null &&
      (estimatedUsd < LOW_USD || (daysLeft !== null && daysLeft < LOW_DAYS)),
  };
}
