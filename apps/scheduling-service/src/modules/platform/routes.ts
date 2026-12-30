import type { FastifyInstance } from "fastify";
import { z } from "zod";

import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import { getPrisma } from "../../infrastructure/database/prisma.js";
import { requirePlatformAuth } from "../../shared/auth/internal-auth.js";
import { registerRequestDbScope, withDbScope } from "../../shared/db-scope.js";
import { AppError } from "../../shared/errors/app-error.js";
import { loyaltyMeasurement } from "../loyalty/loyalty-measurement.js";

const usageQuerySchema = z.object({
  from: z.iso.datetime(),
  to: z.iso.datetime(),
  bucket: z.enum(["hour", "day", "month"]),
  timeZone: z.string().regex(/^[A-Za-z_]+(\/[A-Za-z_]+)*$/u),
  tenantId: z.string().trim().min(1).max(128).optional(),
});

const loyaltyAccessSchema = z
  .object({
    tenantId: z.string().min(1).max(128),
    feature: z.enum(["LOYALTY", "RECAP", "REFERRAL"]),
    enabled: z.boolean(),
  })
  .strict();

const ACCESS_COLUMN = {
  LOYALTY: "enabled",
  RECAP: "recapEnabled",
  REFERRAL: "referralEnabled",
} as const;

const measurementQuerySchema = z.object({
  tenantId: z.string().trim().min(1).max(128),
});

const BUCKET_FORMAT = {
  hour: 'YYYY-MM-DD"T"HH24:00',
  day: "YYYY-MM-DD",
  month: "YYYY-MM",
} as const;

interface BookingCounts {
  bookedByAi: number;
  bookedByOwner: number;
}
interface ServedCounts {
  completed: number;
  customersServed: number;
}

// Importado nao conta como marcado aqui: veio pronto de outro sistema.
const BOOKING_COUNTS = Prisma.sql`
  (count(*) FILTER (WHERE "source" = 'AI'))::int AS "bookedByAi",
  (count(*) FILTER (WHERE "source" = 'USER'))::int AS "bookedByOwner"`;
const SERVED_COUNTS = Prisma.sql`
  count(*)::int AS "completed",
  count(DISTINCT "customerId")::int AS "customersServed"`;

/**
 * Leitura da area administrativa (D-245): contagens de todos os negocios, sem
 * nome, telefone nem valor cobrado. So com a credencial `platform` do BFF.
 */
export async function registerPlatformRoutes(
  app: FastifyInstance,
  prisma: PrismaClient = getPrisma(),
): Promise<void> {
  registerRequestDbScope(app);
  const platformOnly = { preHandler: requirePlatformAuth };

  // A unica escrita da area administrativa aqui (D-248): a liberacao do cartao,
  // da indicacao e da retrospectiva, que lembrete, IA e Retorno consultam. Uma funcao por vez:
  // mudar uma nunca leva junto uma copia velha da outra.
  app.put(
    "/internal/platform/loyalty-access",
    platformOnly,
    async (request) => {
      const parsed = loyaltyAccessSchema.safeParse(request.body);
      if (!parsed.success) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Request validation failed.",
          400,
          z.flattenError(parsed.error).fieldErrors,
        );
      }
      const { enabled, feature, tenantId } = parsed.data;
      const data = {
        [ACCESS_COLUMN[feature]]: enabled,
        changedAt: new Date(),
      };
      await prisma.loyaltyAccess.upsert({
        where: { tenantId },
        create: { tenantId, enabled: false, referralEnabled: false, ...data },
        update: data,
      });
      return { ok: true };
    },
  );

  // Medicao do teste da Fidelidade (D-250): so contagens e medias, sem nome.
  app.get(
    "/internal/platform/loyalty-measurement",
    platformOnly,
    async (request) => {
      const parsed = measurementQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        throw new AppError("VALIDATION_ERROR", "Request validation failed.", 400);
      }
      const { tenantId } = parsed.data;
      return {
        data: await withDbScope(tenantId, () =>
          loyaltyMeasurement(prisma, tenantId),
        ),
      };
    },
  );

  app.get("/internal/platform/usage", platformOnly, async (request) => {
    const parsed = usageQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Request validation failed.",
        400,
        z.flattenError(parsed.error).fieldErrors,
      );
    }
    const query = parsed.data;
    const from = new Date(query.from);
    const to = new Date(query.to);
    const tenant = query.tenantId
      ? Prisma.sql`AND "tenantId" = ${query.tenantId}`
      : Prisma.empty;
    const created = Prisma.sql`"createdAt" >= ${from} AND "createdAt" < ${to} ${tenant}`;
    const served = Prisma.sql`"status" = 'COMPLETED' AND "startAt" >= ${from} AND "startAt" < ${to} ${tenant}`;
    const bucket = (column: string) =>
      Prisma.sql`to_char(date_trunc(${query.bucket}, (${Prisma.raw(`"${column}"`)} AT TIME ZONE 'UTC') AT TIME ZONE ${query.timeZone}), ${BUCKET_FORMAT[query.bucket]})`;

    const [
      bookings,
      servedTotals,
      newCustomers,
      reminders,
      bookingSeries,
      servedSeries,
      bookingTenants,
      servedTenants,
      customerTenants,
    ] = await Promise.all([
      prisma.$queryRaw<
        BookingCounts[]
      >`SELECT ${BOOKING_COUNTS} FROM "Appointment" WHERE ${created}`,
      prisma.$queryRaw<
        ServedCounts[]
      >`SELECT ${SERVED_COUNTS} FROM "Appointment" WHERE ${served}`,
      prisma.$queryRaw<
        Array<{ count: number }>
      >`SELECT count(*)::int AS "count" FROM "Customer" WHERE ${created}`,
      prisma.$queryRaw<Array<{ count: number }>>`
        SELECT count(*)::int AS "count" FROM "AppointmentNotificationIntent"
        WHERE "state" = 'SENT' AND "sentAt" >= ${from} AND "sentAt" < ${to} ${tenant}`,
      prisma.$queryRaw<Array<BookingCounts & { bucket: string }>>`
        SELECT ${bucket("createdAt")} AS "bucket", ${BOOKING_COUNTS}
        FROM "Appointment" WHERE ${created} GROUP BY 1 ORDER BY 1`,
      prisma.$queryRaw<Array<ServedCounts & { bucket: string }>>`
        SELECT ${bucket("startAt")} AS "bucket", ${SERVED_COUNTS}
        FROM "Appointment" WHERE ${served} GROUP BY 1 ORDER BY 1`,
      prisma.$queryRaw<Array<BookingCounts & { tenantId: string }>>`
        SELECT "tenantId", ${BOOKING_COUNTS} FROM "Appointment"
        WHERE ${created} GROUP BY 1`,
      prisma.$queryRaw<Array<ServedCounts & { tenantId: string }>>`
        SELECT "tenantId", ${SERVED_COUNTS} FROM "Appointment"
        WHERE ${served} GROUP BY 1`,
      prisma.$queryRaw<Array<{ tenantId: string; customers: number }>>`
        SELECT "tenantId", count(*)::int AS "customers" FROM "Customer"
        WHERE true ${tenant} GROUP BY 1`,
    ]);

    return {
      data: {
        totals: {
          ...(bookings[0] ?? { bookedByAi: 0, bookedByOwner: 0 }),
          ...(servedTotals[0] ?? { completed: 0, customersServed: 0 }),
          newCustomers: newCustomers[0]?.count ?? 0,
          remindersSent: reminders[0]?.count ?? 0,
        },
        bookingSeries,
        servedSeries,
        bookingTenants,
        servedTenants,
        customerTenants,
      },
      requestId: request.id,
    };
  });

  /** Negocios que ja tiveram ao menos um horario marcado pela IA. */
  app.get("/internal/platform/ai-booked-tenants", platformOnly, async (request) => {
    const rows = await prisma.appointment.findMany({
      where: { source: "AI" },
      distinct: ["tenantId"],
      select: { tenantId: true },
    });
    return {
      data: { tenantIds: rows.map((row) => row.tenantId) },
      requestId: request.id,
    };
  });

  app.get("/internal/platform/health", platformOnly, async (request) => {
    const startedAt = Date.now();
    const [database] = await prisma.$queryRaw<
      Array<{ sizeBytes: number; connections: number }>
    >`
      SELECT pg_database_size(current_database())::float8 AS "sizeBytes",
        (SELECT count(*)::int FROM pg_stat_activity WHERE datname = current_database()) AS "connections"`;
    const latencyMs = Date.now() - startedAt;
    const now = Date.now();
    const dayAgo = new Date(now - 24 * 60 * 60_000);
    const [late, failed, next] = await Promise.all([
      // Vencido ha dez minutos e ainda na fila: a entrega parou.
      prisma.appointmentNotificationIntent.count({
        where: {
          state: { in: ["PENDING", "CLAIMED"] },
          dueAt: { lt: new Date(now - 10 * 60_000) },
        },
      }),
      prisma.appointmentNotificationIntent.count({
        where: { state: "FAILED", settledAt: { gte: dayAgo } },
      }),
      prisma.appointmentNotificationIntent.count({
        where: {
          state: "PENDING",
          dueAt: { gte: new Date(now), lt: new Date(now + 24 * 60 * 60_000) },
        },
      }),
    ]);
    const memory = process.memoryUsage();
    return {
      data: {
        process: {
          uptimeSeconds: Math.round(process.uptime()),
          memoryBytes: memory.rss,
          nodeVersion: process.version,
          startedAt: new Date(now - process.uptime() * 1_000).toISOString(),
        },
        database: {
          latencyMs,
          sizeBytes: database?.sizeBytes ?? 0,
          connections: database?.connections ?? 0,
        },
        reminders: { late, failed24h: failed, next24h: next },
      },
      requestId: request.id,
    };
  });
}
