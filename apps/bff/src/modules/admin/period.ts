import type { AdminPeriod } from "@avenly-ia/public-api-contract";
import { z } from "zod";

import { AppError } from "../../lib/errors.js";

/**
 * Período dos filtros da área administrativa, no fuso da Avenly. O Brasil não
 * tem horário de verão desde 2019, então a diferença para o UTC é fixa; se ele
 * voltar, é aqui que muda.
 */
export const PLATFORM_TIME_ZONE = "America/Sao_Paulo";
const OFFSET_MS = -3 * 3_600_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const MAX_CUSTOM_DAYS = 731;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
export const periodQuerySchema = z.object({
  range: z.enum(["1d", "7d", "30d", "365d", "custom"]).default("7d"),
  from: day.optional(),
  to: day.optional(),
});
export type PeriodQuery = z.infer<typeof periodQuerySchema>;

export interface Period {
  range: AdminPeriod["range"];
  bucket: AdminPeriod["bucket"];
  from: Date;
  to: Date;
}

export function resolvePeriod(query: PeriodQuery, now = new Date()): Period {
  const today = localMidnight(localDate(now));
  switch (query.range) {
    case "1d": {
      const thisHour = Math.floor(now.getTime() / HOUR_MS) * HOUR_MS;
      return {
        range: "1d",
        bucket: "hour",
        from: new Date(thisHour - 23 * HOUR_MS),
        to: now,
      };
    }
    case "7d":
    case "30d":
      return {
        range: query.range,
        bucket: "day",
        from: new Date(
          today.getTime() - (query.range === "7d" ? 6 : 29) * DAY_MS,
        ),
        to: now,
      };
    case "365d": {
      // Doze meses inteiros no gráfico, com o atual no fim.
      const local = new Date(now.getTime() + OFFSET_MS);
      return {
        range: "365d",
        bucket: "month",
        from: new Date(
          Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - 11, 1) -
            OFFSET_MS,
        ),
        to: now,
      };
    }
    case "custom":
      return customPeriod(query, now);
  }
}

function customPeriod(query: PeriodQuery, now: Date): Period {
  const from = query.from ? localMidnight(query.from) : null;
  const lastDay = query.to ? localMidnight(query.to) : null;
  if (
    !from ||
    !lastDay ||
    Number.isNaN(from.getTime()) ||
    Number.isNaN(lastDay.getTime()) ||
    from > lastDay ||
    from > now ||
    lastDay.getTime() - from.getTime() > MAX_CUSTOM_DAYS * DAY_MS
  ) {
    throw new AppError("VALIDATION_ERROR", "Invalid custom period.", 400);
  }
  const to = new Date(Math.min(lastDay.getTime() + DAY_MS, now.getTime()));
  const days = (lastDay.getTime() - from.getTime()) / DAY_MS + 1;
  return {
    range: "custom",
    bucket: days <= 2 ? "hour" : days <= 92 ? "day" : "month",
    from,
    to,
  };
}

/** O período de mesma duração logo antes, para comparar. */
export function previousPeriod(period: Period): Period {
  const length = period.to.getTime() - period.from.getTime();
  return {
    ...period,
    from: new Date(period.from.getTime() - length),
    to: period.from,
  };
}

/** Todos os pontos do gráfico, também os sem movimento. */
export function periodBuckets(period: Period): string[] {
  const keys: string[] = [];
  if (period.bucket === "month") {
    const last = bucketKey(new Date(period.to.getTime() - 1), "month");
    const cursor = new Date(period.from.getTime() + OFFSET_MS);
    cursor.setUTCDate(1);
    for (let key = ""; key < last; cursor.setUTCMonth(cursor.getUTCMonth() + 1)) {
      key = cursor.toISOString().slice(0, 7);
      keys.push(key);
    }
    return keys;
  }
  const step = period.bucket === "hour" ? HOUR_MS : DAY_MS;
  for (let at = period.from.getTime(); at < period.to.getTime(); at += step) {
    keys.push(bucketKey(new Date(at), period.bucket));
  }
  return keys;
}

/** A mesma chave que os serviços devolvem por SQL. */
export function bucketKey(at: Date, bucket: Period["bucket"]): string {
  const local = new Date(at.getTime() + OFFSET_MS).toISOString();
  if (bucket === "month") return local.slice(0, 7);
  if (bucket === "day") return local.slice(0, 10);
  return `${local.slice(0, 13)}:00`;
}

export function periodDto(period: Period): AdminPeriod {
  return {
    range: period.range,
    bucket: period.bucket,
    from: period.from.toISOString(),
    to: period.to.toISOString(),
  };
}

function localDate(at: Date): string {
  return new Date(at.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

function localMidnight(date: string): Date {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) - OFFSET_MS);
}
