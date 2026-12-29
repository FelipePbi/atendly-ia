import {
  FEATURE_KEYS,
  type FeatureKey,
  featureKeySchema,
} from "@avenly-ia/public-api-contract";
import type { FastifyRequest } from "fastify";

import { AppError } from "../../lib/errors.js";
import { getPrisma } from "../../lib/prisma.js";
import { currentTenantContext } from "../../lib/tenant-context.js";
import { materialize } from "../notifications/index.js";

/**
 * Funções liberadas por conta, pela área administrativa (D-248). Sem linha, a
 * função está desligada: conta nova e função nova nascem sem ela.
 */

export interface FeatureState {
  feature: FeatureKey;
  enabled: boolean;
  changedAt: Date | null;
  changedBy: string | null;
}

export async function featureEnabled(
  tenantId: string,
  feature: FeatureKey,
): Promise<boolean> {
  const row = await getPrisma().tenantFeature.findUnique({
    where: { tenantId_feature: { tenantId, feature } },
    select: { enabled: true },
  });
  return row?.enabled === true;
}

/** Todas as funções conhecidas, com a situação desta conta. */
export async function featureStates(tenantId: string): Promise<FeatureState[]> {
  const rows = await getPrisma().tenantFeature.findMany({
    where: { tenantId },
  });
  return FEATURE_KEYS.map((feature) => {
    const row = rows.find((item) => item.feature === feature);
    return {
      feature,
      enabled: row?.enabled === true,
      changedAt: row?.changedAt ?? null,
      changedBy: row?.changedBy ?? null,
    };
  });
}

/** Quem tem o quê, por negócio. Só para a área administrativa. */
export async function enabledByTenant(): Promise<Map<string, FeatureKey[]>> {
  const rows = await getPrisma().tenantFeature.findMany({
    where: { enabled: true },
    select: { tenantId: true, feature: true },
  });
  const found = new Map<string, FeatureKey[]>();
  for (const row of rows) {
    const feature = featureKeySchema.safeParse(row.feature);
    if (!feature.success) continue;
    found.set(row.tenantId, [...(found.get(row.tenantId) ?? []), feature.data]);
  }
  return found;
}

/**
 * Liga ou desliga uma função de uma conta. Quem mais precisa saber
 * (`project`) é avisado antes: se não responder, nada muda aqui, e a tela não
 * diz que mudou. A profissional recebe o aviso na mesma transação. Repetir o
 * que já vale não faz nada.
 */
export async function setFeature(input: {
  tenantId: string;
  userId: string;
  feature: FeatureKey;
  enabled: boolean;
  adminEmail: string;
  project: (tenantId: string, enabled: boolean) => Promise<void>;
}): Promise<"changed" | "unchanged"> {
  const { tenantId, feature, enabled } = input;
  if ((await featureEnabled(tenantId, feature)) === enabled) return "unchanged";
  await input.project(tenantId, enabled);
  await getPrisma().$transaction(async (transaction) => {
    const changedAt = new Date();
    const data = { enabled, changedAt, changedBy: input.adminEmail };
    await transaction.tenantFeature.upsert({
      where: { tenantId_feature: { tenantId, feature } },
      create: { tenantId, feature, ...data },
      update: data,
    });
    const action = await transaction.platformAdminAction.create({
      data: {
        adminEmail: input.adminEmail,
        action: enabled ? "feature.enabled" : "feature.disabled",
        targetUserId: input.userId,
        detail: feature,
      },
    });
    await materialize(transaction, tenantId, [
      {
        kind: enabled ? "FEATURE_ENABLED" : "FEATURE_DISABLED",
        dedupeKey: `FEATURE:change:${action.id}`,
        subjectId: null,
        occurredAt: changedAt,
        payload: { feature },
      },
    ]);
  });
  return "changed";
}

/**
 * Guarda de rota: sem a função, a rota não existe. A recusa não conta que há
 * algo ali. Vem depois de `requireTenantContext`.
 */
export function requireFeature(feature: FeatureKey) {
  return async (request: FastifyRequest): Promise<void> => {
    const { tenantId } = currentTenantContext(request);
    if (!(await featureEnabled(tenantId, feature))) {
      throw new AppError("NOT_FOUND", "Route not found.", 404);
    }
  };
}
