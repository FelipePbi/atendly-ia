import { cache } from "react";

import type { ReferralInvitePage } from "@/data";
import { BffHttpClient, routeSchema } from "@/data/http/BffHttpClient";

/**
 * O convite lido no servidor do app (D-262), só para a prévia que o WhatsApp
 * mostra: ele busca o endereço sem abrir a página. São os mesmos dados que a
 * página já mostra a quem tem o link. Sem resposta, a prévia é a genérica.
 */
export const INVITE_CODE = /^[A-Z2-9]{10}$/u;
const TIMEOUT_MS = 4_000;

export const readInvite = cache(
  async (
    code: string,
    /** Repassado ao BFF, que limita as tentativas por endereço. */
    forwardedFor: string | null,
  ): Promise<ReferralInvitePage | null> => {
    const origin =
      process.env.BFF_BASE_URL?.trim() ||
      process.env.NEXT_PUBLIC_BFF_URL?.trim() ||
      "http://localhost:3002";
    if (!INVITE_CODE.test(code)) return null;
    try {
      return await new BffHttpClient({
        baseUrl: origin,
        getCsrfToken: () => undefined,
      }).request({
        body: { token: code },
        headers: forwardedFor ? { "x-forwarded-for": forwardedFor } : {},
        method: "POST",
        path: "/v1/referral-invite",
        schema: routeSchema<ReferralInvitePage>("POST", "/v1/referral-invite"),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      return null;
    }
  },
);
