import { customerAreaInputSchema } from "@avenly-ia/public-api-contract";
import type { FastifyInstance } from "fastify";

import { SchedulingClient } from "../../clients/scheduling/index.js";
import { withDbScope } from "../../lib/db-scope.js";
import { AppError } from "../../lib/errors.js";
import { dataResponse } from "../../lib/http.js";
import { phoneFromWhatsappJid } from "../../lib/phone.js";
import { getPrisma } from "../../lib/prisma.js";
import { loyaltyEnabledFor } from "../loyalty/access.js";

/** Um link inválido não diz se não existe, foi trocado ou perdeu a validade. */
function linkNotFound(): AppError {
  return new AppError("NOT_FOUND", "This link does not open any page.", 404);
}

/**
 * Área da cliente (D-247): a única rota pública com dado de cliente. Quem abre
 * é o código do link pessoal, no corpo — nunca na URL, que iria para o registro
 * do servidor. Só leitura; a sessão de quem chama, se houver, é ignorada.
 */
export async function registerV1CustomerAreaRoutes(
  app: FastifyInstance,
): Promise<void> {
  const scheduling = new SchedulingClient();

  app.post(
    "/v1/customer-area",
    { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (request) => {
      const body = customerAreaInputSchema.safeParse(request.body);
      if (!body.success) throw linkNotFound();
      const area = await scheduling.customerArea(body.data.token, request.id);
      if (!area) throw linkNotFound();
      const { tenantId, ...shown } = area;
      const business = await withDbScope(tenantId, () => businessOf(tenantId));
      if (!business) throw linkNotFound();
      return dataResponse(request, { ...business, ...shown });
    },
  );
}

/** Nome e número do negócio; `null` se a conta não pode mostrar a área. */
async function businessOf(tenantId: string) {
  const prisma = getPrisma();
  const [owner, profile, instance] = await Promise.all([
    prisma.tenantMember.findFirst({
      where: { tenantId, role: "OWNER" },
      select: { user: { select: { email: true, suspendedAt: true } } },
    }),
    prisma.businessProfile.findUnique({
      where: { tenantId },
      select: { businessName: true },
    }),
    prisma.whatsAppInstance.findUnique({
      where: { tenantId },
      select: { phoneNumber: true },
    }),
  ]);
  if (
    !owner ||
    owner.user.suspendedAt ||
    !loyaltyEnabledFor(owner.user.email)
  ) {
    return null;
  }
  return {
    businessName: profile?.businessName ?? "",
    whatsappNumber: instance?.phoneNumber
      ? phoneFromWhatsappJid(instance.phoneNumber) || null
      : null,
  };
}
