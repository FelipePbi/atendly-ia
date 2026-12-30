import { headers } from "next/headers";

import { inviteImage } from "@/features/referral/inviteImage";
import { readInvite } from "@/features/referral/invitePreview";

/** A imagem da prévia do convite. Código que não abre nada dá a genérica. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ code: string }> },
): Promise<Response> {
  const { code } = await params;
  const invite = await readInvite(
    code,
    (await headers()).get("x-forwarded-for"),
  );
  const { body, type } = await inviteImage(invite);
  return new Response(body, {
    headers: {
      // Trocar o visual ou a oferta aparece no próximo envio.
      "cache-control": "public, max-age=300",
      "content-type": type,
    },
  });
}
