import type { PrismaClient } from "../../generated/prisma/client.js";
import { ALL_TENANTS, withDbScope } from "../../shared/db-scope.js";
import { AppError } from "../../shared/errors/app-error.js";
import { databaseNow } from "../calendar/write-policy.js";
import { AREA_CODE_PATTERN, customerAreaHash } from "./customer-area-code.js";
import { accountAccess, cardHolderId } from "./loyalty-ledger.js";

/**
 * Acessos à área da cliente (D-260): quando ela abriu, até onde rolou e o que
 * tocou. Guarda só isso — nada de IP, aparelho ou localização.
 */

/** Partes da página, na ordem em que aparecem. */
export const AREA_PARTS = [
  "CARD",
  "UPCOMING",
  "REFERRAL",
  "HISTORY",
  "END",
] as const;
export const AREA_ACTIONS = [
  "RECAP",
  "STORY",
  "OWN_PHOTO",
  "SHARE",
  "BOOK",
  "CHANGE",
  "CANCEL",
  "COPY_CODE",
  "INVITE",
  "LEAVE",
] as const;
export type AreaPart = (typeof AREA_PARTS)[number];
export type AreaAction = (typeof AREA_ACTIONS)[number];

/** Voltar dentro deste intervalo, ou recarregar, é o mesmo acesso. */
const SAME_VISIT_MS = 30 * 60_000;
const RETENTION_MS = 365 * 86_400_000;
const RECENT_DAYS = 30;
const RECENT_CUSTOMERS_LIMIT = 200;
const CUSTOMER_VISITS_LIMIT = 10;

export interface AreaVisitItem {
  openedAt: string;
  parts: AreaPart[];
  actions: AreaAction[];
}

interface VisitRow {
  openedAt: Date;
  parts: string[];
  actions: string[];
}

/** Na ordem da página, e sem repetir. */
function visitItem(row: VisitRow): AreaVisitItem {
  return {
    openedAt: row.openedAt.toISOString(),
    parts: AREA_PARTS.filter((part) => row.parts.includes(part)),
    actions: AREA_ACTIONS.filter((action) => row.actions.includes(action)),
  };
}

const union = (before: string[], now: string[]) => [
  ...new Set([...before, ...now]),
];

/**
 * Anota o que a página contou. Repetir o mesmo pedido não muda nada, então a
 * página pode mandar de novo sem medo. Código que não abre página, e a própria
 * profissional olhando (`viewerTenantId`), não contam; quem chama não fica
 * sabendo de nenhum dos dois casos.
 */
export async function recordAreaVisit(
  prisma: PrismaClient,
  input: {
    token: string;
    parts: AreaPart[];
    actions: AreaAction[];
    /** Negócio de quem está com sessão aberta no navegador, se houver. */
    viewerTenantId: string | null;
  },
): Promise<void> {
  if (!AREA_CODE_PATTERN.test(input.token)) return;
  const tokenHash = customerAreaHash(input.token);
  const link = await withDbScope(ALL_TENANTS, async () =>
    prisma.customerAreaLink.findUnique({
      where: { tokenHash },
      select: { tenantId: true, customerId: true },
    }),
  );
  if (!link || link.tenantId === input.viewerTenantId) return;
  const { tenantId, customerId } = link;
  await withDbScope(tenantId, () =>
    prisma.$transaction(async (transaction) => {
      // Uma de cada vez por cliente: dois avisos juntos não abrem dois acessos.
      const locked = await transaction.$queryRaw<unknown[]>`
        SELECT 1 FROM "CustomerAreaLink"
        WHERE "tenantId" = ${tenantId} AND "tokenHash" = ${tokenHash}
        FOR UPDATE`;
      if (locked.length === 0) return;
      const [customer, access, holderId, now] = [
        await transaction.customer.findFirst({
          where: { tenantId, id: customerId },
          select: { loyaltyOptOutAt: true },
        }),
        await accountAccess(transaction, tenantId),
        await cardHolderId(transaction, tenantId, customerId),
        await databaseNow(transaction),
      ];
      if (
        !customer ||
        customer.loyaltyOptOutAt ||
        holderId !== customerId ||
        (!access.card && !access.referral)
      ) {
        return;
      }
      const current = await transaction.customerAreaVisit.findFirst({
        where: {
          tenantId,
          customerId,
          lastSeenAt: { gte: new Date(now.getTime() - SAME_VISIT_MS) },
        },
        orderBy: { openedAt: "desc" },
      });
      if (current) {
        await transaction.customerAreaVisit.update({
          where: { id: current.id },
          data: {
            lastSeenAt: now,
            parts: union(current.parts, input.parts),
            actions: union(current.actions, input.actions),
          },
        });
        return;
      }
      await transaction.customerAreaVisit.create({
        data: {
          tenantId,
          customerId,
          openedAt: now,
          lastSeenAt: now,
          parts: union([], input.parts),
          actions: union([], input.actions),
        },
      });
    }),
  );
}

/** Os acessos de uma cliente; de dependente, os da responsável. */
export async function customerAreaVisits(
  prisma: PrismaClient,
  tenantId: string,
  customerId: string,
): Promise<{ total: number; visits: AreaVisitItem[] }> {
  const customer = await prisma.customer.findFirst({
    where: { tenantId, id: customerId },
    select: { id: true },
  });
  if (!customer) {
    throw new AppError("CUSTOMER_NOT_FOUND", "Customer was not found.", 404);
  }
  const where = {
    tenantId,
    customerId: await cardHolderId(prisma, tenantId, customerId),
  };
  const [total, visits] = await Promise.all([
    prisma.customerAreaVisit.count({ where }),
    prisma.customerAreaVisit.findMany({
      where,
      orderBy: { openedAt: "desc" },
      take: CUSTOMER_VISITS_LIMIT,
    }),
  ]);
  return { total, visits: visits.map(visitItem) };
}

/** Quem abriu a página nos últimos dias, do acesso mais novo ao mais antigo. */
export async function recentAreaVisits(prisma: PrismaClient, tenantId: string) {
  const now = await databaseNow(prisma);
  const where = {
    tenantId,
    openedAt: { gte: new Date(now.getTime() - RECENT_DAYS * 86_400_000) },
  };
  const groups = await prisma.customerAreaVisit.groupBy({
    by: ["customerId"],
    where,
    _count: { _all: true },
    _max: { openedAt: true },
    orderBy: { _max: { openedAt: "desc" } },
  });
  const shown = groups.slice(0, RECENT_CUSTOMERS_LIMIT);
  const last = await prisma.customerAreaVisit.findMany({
    where: { ...where, customerId: { in: shown.map((row) => row.customerId) } },
    orderBy: [{ customerId: "asc" }, { openedAt: "desc" }],
    distinct: ["customerId"],
    include: { customer: { select: { name: true } } },
  });
  const byCustomer = new Map(last.map((row) => [row.customerId, row]));
  return {
    days: RECENT_DAYS,
    total: groups.length,
    customers: shown.flatMap((group) => {
      const row = byCustomer.get(group.customerId);
      return row
        ? [
            {
              customerId: group.customerId,
              customerName: row.customer.name,
              visits: group._count._all,
              last: visitItem(row),
            },
          ]
        : [];
    }),
  };
}

/** Acesso com mais de um ano sai, como a política de privacidade promete. */
export async function forgetOldAreaVisits(prisma: PrismaClient): Promise<void> {
  const now = await databaseNow(prisma);
  await prisma.customerAreaVisit.deleteMany({
    where: { lastSeenAt: { lt: new Date(now.getTime() - RETENTION_MS) } },
  });
}
