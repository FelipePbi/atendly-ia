import type { FastifyReply } from "fastify";

/**
 * Arquivo que chegou pelo WhatsApp (D-246). O tipo é o que **quem mandou**
 * declarou: um `text/html` aberto na aba rodaria script com a sessão da
 * profissional. Só sai com o próprio tipo o que o navegador não executa; o
 * resto vira download genérico.
 */
const INLINE_TYPES: ReadonlySet<string> = new Set([
  "application/pdf",
  "audio/aac",
  "audio/amr",
  "audio/mp4",
  "audio/mpeg",
  "audio/ogg",
  "audio/wav",
  "audio/webm",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/webp",
  "video/3gpp",
  "video/mp4",
  "video/quicktime",
  "video/webm",
]);

export function sendUntrustedFile(
  reply: FastifyReply,
  file: { body: Buffer; contentType: string; fileName?: string | null },
) {
  const type = file.contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  const inline =
    INLINE_TYPES.has(type) && /^[\w./+;= ",-]+$/u.test(file.contentType);
  // Aspas, barras e controles fecham o cabeçalho ou mudam o caminho gravado.
  const name =
    file.fileName
      ?.replace(/[\p{Cc}"\\/;]/gu, "_")
      .slice(0, 200)
      .trim() || (inline ? "" : "arquivo");
  const ascii = name.replace(/[^\x20-\x7e]/gu, "_");
  return reply
    .header(
      "content-type",
      inline ? file.contentType : "application/octet-stream",
    )
    .header(
      "content-disposition",
      [
        inline ? "inline" : "attachment",
        ...(name
          ? [
              `filename="${ascii}"`,
              `filename*=UTF-8''${encodeURIComponent(name)}`,
            ]
          : []),
      ].join("; "),
    )
    .send(file.body);
}
