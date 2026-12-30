import { env } from "../config/env.js";

/** Quem administra a plataforma (D-245). Lido a cada uso: sair da lista vale na hora. */
export function adminEmails(): string[] {
  return env.ADMIN_EMAILS.split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}
