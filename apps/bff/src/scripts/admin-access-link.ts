import { disconnectPrisma } from "../lib/prisma.js";
import { createAccessLink } from "../modules/admin/session.js";

/**
 * Link de acesso à área administrativa sem e-mail (D-245): para o primeiro
 * acesso local ou quando o Resend estiver fora. Só vale para quem está em
 * ADMIN_EMAILS.
 *
 *   npm run admin:access-link -- pessoa@exemplo.com
 *   node dist/scripts/admin-access-link.js pessoa@exemplo.com   (no container)
 */
const email = process.argv[2]?.trim().toLowerCase();
const link = email ? await createAccessLink(email) : null;
await disconnectPrisma();
if (link) {
  console.log(link);
} else {
  console.error("Informe um e-mail que esteja em ADMIN_EMAILS.");
  process.exitCode = 1;
}
