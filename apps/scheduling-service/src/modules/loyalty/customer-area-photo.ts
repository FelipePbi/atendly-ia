import type { PrismaClient } from "../../generated/prisma/client.js";
import { ALL_TENANTS, withDbScope } from "../../shared/db-scope.js";
import { AREA_CODE_PATTERN, customerAreaHash } from "./customer-area-code.js";
import { accountAccess, cardHolderId } from "./loyalty-ledger.js";

/**
 * A foto da cliente na página dela (D-263). Aqui fica só a que ela escolheu, ou
 * a decisão de não mostrar nenhuma. Quem prova que é ela é o link pessoal, como
 * no resto da página; `null` é o mesmo para qualquer link que não abre.
 */
export type AreaPhotoChoice =
  | { kind: "HIDDEN" }
  | { image: string; kind: "OWN" }
  /** Nada escolhido: vale a do WhatsApp. */
  | { kind: "WHATSAPP" };

export interface AreaPhoto {
  choice: AreaPhotoChoice;
  /** Só para o BFF achar a foto; nunca chega à página. */
  phone: string | null;
  tenantId: string;
}

/** De quem é o link, se ele ainda abre a página. */
export async function openAreaLink(
  prisma: PrismaClient,
  code: string,
): Promise<{ customerId: string; phone: string | null; tenantId: string } | null> {
  if (!AREA_CODE_PATTERN.test(code)) return null;
  const link = await withDbScope(ALL_TENANTS, async () =>
    prisma.customerAreaLink.findUnique({
      where: { tokenHash: customerAreaHash(code) },
      select: { customerId: true, tenantId: true },
    }),
  );
  if (!link) return null;
  const { customerId, tenantId } = link;
  return withDbScope(tenantId, async () => {
    const [customer, access, holderId] = await Promise.all([
      prisma.customer.findFirst({
        where: { tenantId, id: customerId },
        select: { loyaltyOptOutAt: true, phone: true },
      }),
      accountAccess(prisma, tenantId),
      cardHolderId(prisma, tenantId, customerId),
    ]);
    return customer &&
      !customer.loyaltyOptOutAt &&
      holderId === customerId &&
      (access.card || access.referral)
      ? { customerId, phone: customer.phone, tenantId }
      : null;
  });
}

export async function readAreaPhoto(
  prisma: PrismaClient,
  code: string,
): Promise<AreaPhoto | null> {
  const open = await openAreaLink(prisma, code);
  if (!open) return null;
  const { customerId, phone, tenantId } = open;
  return withDbScope(tenantId, async () => {
    const saved = await prisma.customerAreaPhoto.findUnique({
      where: { tenantId_customerId: { customerId, tenantId } },
    });
    const choice: AreaPhotoChoice = saved?.image
      ? { image: Buffer.from(saved.image).toString("base64"), kind: "OWN" }
      : { kind: saved?.hidden ? "HIDDEN" : "WHATSAPP" };
    return { choice, phone, tenantId };
  });
}

/** `WHATSAPP` apaga a escolha: a foto dela sai do banco na hora. */
export async function chooseAreaPhoto(
  prisma: PrismaClient,
  code: string,
  choice: AreaPhotoChoice,
): Promise<AreaPhoto | null> {
  const open = await openAreaLink(prisma, code);
  if (!open) return null;
  const { customerId, phone, tenantId } = open;
  return withDbScope(tenantId, async () => {
    if (choice.kind === "WHATSAPP") {
      await prisma.customerAreaPhoto.deleteMany({
        where: { customerId, tenantId },
      });
    } else {
      const data = {
        hidden: choice.kind === "HIDDEN",
        image:
          choice.kind === "OWN" ? Buffer.from(choice.image, "base64") : null,
      };
      await prisma.customerAreaPhoto.upsert({
        where: { tenantId_customerId: { customerId, tenantId } },
        create: { ...data, customerId, tenantId },
        update: data,
      });
    }
    return { choice, phone, tenantId };
  });
}
