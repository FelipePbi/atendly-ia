import type { AdminAction } from "@avenly-ia/public-api-contract";

import { getPrisma } from "../../lib/prisma.js";

/** Registro do que os administradores fizeram, do mais novo ao mais antigo. */
export async function listActions(query: {
  targetUserId?: string;
  from?: Date;
  to?: Date;
  limit: number;
}): Promise<AdminAction[]> {
  const prisma = getPrisma();
  const rows = await prisma.platformAdminAction.findMany({
    where: {
      targetUserId: query.targetUserId,
      createdAt: { gte: query.from, lt: query.to },
    },
    orderBy: { createdAt: "desc" },
    take: query.limit,
  });
  const targets = await prisma.user.findMany({
    where: { id: { in: rows.flatMap((row) => row.targetUserId ?? []) } },
    select: {
      id: true,
      email: true,
      tenantMemberships: {
        take: 1,
        select: {
          tenant: {
            select: { businessProfile: { select: { businessName: true } } },
          },
        },
      },
    },
  });
  const names = new Map(
    targets.map((user) => [
      user.id,
      user.tenantMemberships[0]?.tenant.businessProfile?.businessName ||
        user.email,
    ]),
  );
  return rows.map((row) => ({
    id: row.id,
    adminEmail: row.adminEmail,
    action: row.action,
    targetUserId: row.targetUserId,
    targetName: names.get(row.targetUserId ?? "") ?? null,
    detail: row.detail,
    createdAt: row.createdAt.toISOString(),
  }));
}
