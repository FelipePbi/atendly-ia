import { env } from "../config/env.js";
import { AppError } from "../lib/errors.js";

export interface EmailMessage {
  to: string[];
  subject: string;
  html: string;
  text: string;
  /** O Resend descarta a repetição de uma mesma requisição. */
  idempotencyKey: string;
}

/** Só há e-mail com chave e remetente do Resend. */
export function isEmailConfigured(): boolean {
  return Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);
}

export async function sendEmail({
  idempotencyKey,
  ...content
}: EmailMessage): Promise<void> {
  if (!isEmailConfigured()) {
    throw new AppError(
      "CONFIGURATION_ERROR",
      "Email delivery is not configured.",
      500,
    );
  }
  let response: Response;
  try {
    response = await fetch(env.RESEND_API_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${env.RESEND_API_KEY}`,
        "idempotency-key": idempotencyKey,
      },
      body: JSON.stringify({ from: env.EMAIL_FROM, ...content }),
      signal: AbortSignal.timeout(env.INTERNAL_HTTP_TIMEOUT_MS),
    });
  } catch {
    throw new AppError("UPSTREAM_ERROR", "Email delivery failed.", 502);
  }
  if (!response.ok) {
    await response.text();
    throw new AppError("UPSTREAM_ERROR", "Email delivery failed.", 502);
  }
}
