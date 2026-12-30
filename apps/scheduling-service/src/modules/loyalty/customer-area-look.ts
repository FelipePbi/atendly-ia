import type { PrismaClient } from "../../generated/prisma/client.js";
import { withDbScope } from "../../shared/db-scope.js";
import { openAreaLink } from "./customer-area-photo.js";

/**
 * O visual que a cliente escolheu para a própria página (D-265). Vai junto no
 * convite que ela manda. Aqui só se guarda: quais modelos existem é assunto do
 * contrato público, e um que saia de lá volta ao da profissional.
 */
export interface AreaLook {
  color: string;
  theme: string;
}

export function lookOf(
  link: { lookColor: string | null; lookTheme: string | null } | null,
): AreaLook | null {
  return link?.lookColor && link.lookTheme
    ? { color: link.lookColor, theme: link.lookTheme }
    : null;
}

/** `null` em `look` volta ao da profissional. */
export async function chooseAreaLook(
  prisma: PrismaClient,
  code: string,
  look: AreaLook | null,
): Promise<{ look: AreaLook | null; tenantId: string } | null> {
  const open = await openAreaLink(prisma, code);
  if (!open) return null;
  const { customerId, tenantId } = open;
  return withDbScope(tenantId, async () => {
    await prisma.customerAreaLink.updateMany({
      where: { customerId, tenantId },
      data: { lookColor: look?.color ?? null, lookTheme: look?.theme ?? null },
    });
    return { look, tenantId };
  });
}
