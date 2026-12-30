/**
 * Prévia do convite no WhatsApp (D-262, 2026-12-30): o nome do negócio e a
 * oferta na imagem e no texto. Antes, todo convite chegava com o mesmo cartão
 * genérico "Você recebeu um convite · Avenly".
 */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { ReferralInvitePage } from "@/data";
import { inviteImage } from "@/features/referral/inviteImage";
import { readInvite } from "@/features/referral/invitePreview";

/** Um ponto colorido: basta para provar que a imagem dela entra. */
const DOT =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";
const incoming = new Map<string, string>();
vi.mock("next/headers", () => ({
  headers: async () => ({ get: (name: string) => incoming.get(name) ?? null }),
}));
const { generateMetadata, generateViewport } = await import("@/app/i/[code]/page");

const invite = (extra: Partial<ReferralInvitePage> = {}): ReferralInvitePage => ({
  businessLogo: null,
  businessName: "Camili Krauser Beauty",
  offer: "Aplicação 5D grátis",
  page: { color: "#c07a86", theme: "garden" },
  picture: null,
  shareCode: "FELIPE1684",
  showName: true,
  whatsappNumber: "5551999998888",
  ...extra,
});
const calls: Array<{ body: unknown; forwarded: string | null; url: string }> = [];
let answer: () => Response;

beforeEach(() => {
  incoming.clear();
  calls.length = 0;
  answer = () => Response.json({ data: invite(), requestId: "r" });
  vi.stubEnv("BFF_BASE_URL", "http://bff:3002");
  vi.stubGlobal("fetch", async (url: URL, init: RequestInit) => {
    calls.push({
      body: JSON.parse(init.body as string),
      forwarded: new Headers(init.headers).get("x-forwarded-for"),
      url: String(url),
    });
    return answer();
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const metadata = (code: string) =>
  generateMetadata({ params: Promise.resolve({ code }) });

describe("texto da prévia", () => {
  test("leva o negócio e a oferta, e aponta para a imagem no endereço público", async () => {
    incoming.set("x-forwarded-host", "app.avenly.com.br");
    incoming.set("x-forwarded-proto", "https");
    incoming.set("x-forwarded-for", "203.0.113.9");
    const data = await metadata("K7M2P9QX4A");
    expect(data.openGraph).toMatchObject({
      description: "Aplicação 5D grátis na sua primeira visita. Toque para abrir.",
      images: [{ height: 630, url: "/i/K7M2P9QX4A/previa.jpg", width: 1200 }],
      siteName: "Camili Krauser Beauty",
      title: "Você ganhou um presente · Camili Krauser Beauty",
    });
    expect(String(data.metadataBase)).toBe("https://app.avenly.com.br/");
    // Continua fora do Google, e não conta a ninguém de onde a visita veio.
    expect(data).toMatchObject({ referrer: "no-referrer", robots: { index: false } });
    // O limite de tentativas do BFF é de quem pergunta, e não do nosso servidor.
    expect(calls).toEqual([
      {
        body: { token: "K7M2P9QX4A" },
        forwarded: "203.0.113.9",
        url: "http://bff:3002/v1/referral-invite",
      },
    ]);
  });

  test("a borda do navegador já vem na cor do convite", async () => {
    const viewport = (code: string) =>
      generateViewport({ params: Promise.resolve({ code }) });
    expect((await viewport("K7M2P9QX4F")).themeColor).toMatch(/^#[0-9a-f]{6}$/u);
    answer = () => new Response("{}", { status: 404 });
    expect(await viewport("K7M2P9QX4G")).toEqual({});
  });

  test("nome oculto no convite também não sai na prévia", async () => {
    answer = () => Response.json({ data: invite({ showName: false }) });
    const data = await metadata("K7M2P9QX4E");
    expect(JSON.stringify(data)).not.toContain("Camili");
  });

  test("código inválido, sumido ou BFF fora do ar dão a prévia genérica", async () => {
    expect((await metadata("../../etc")).title).toEqual({
      absolute: "Você ganhou um presente",
    });
    expect(calls).toEqual([]);
    answer = () => new Response("{}", { status: 404 });
    expect((await metadata("K7M2P9QX4B")).description).toBe(
      "Um benefício na sua primeira visita.",
    );
    answer = () => {
      throw new Error("fora do ar");
    };
    expect(await readInvite("K7M2P9QX4C", null)).toBeNull();
    answer = () => Response.json({ data: { offer: 1 } });
    expect(await readInvite("K7M2P9QX4D", null)).toBeNull();
  });
});

describe("imagem da prévia", () => {
  const long = "Espaço de Beleza e Estética Avançada Maria das Graças";
  test.each([
    ["atelier", invite({ page: { color: "#1c5a50", theme: "atelier" } })],
    ["nocturne", invite({ page: { color: "#8a5bb0", theme: "nocturne" } })],
    ["garden", invite()],
    ["vivid", invite({ page: { color: "#2f5fae", theme: "vivid" } })],
    [
      "longa",
      invite({
        businessName: long,
        offer: "Alongamento de cílios fio a fio com manutenção grátis",
      }),
    ],
    [
      "oculta",
      invite({
        picture: { fit: "contain", image: DOT },
        showName: false,
      }),
    ],
    ["generica", null],
  ])("%s sai em JPEG leve, no tamanho que o WhatsApp mostra grande", async (name, value) => {
    const { body, type } = await inviteImage(value);
    const bytes = Buffer.from(body);
    if (process.env.PREVIA_DIR) {
      const { writeFileSync } = await import("node:fs");
      writeFileSync(`${process.env.PREVIA_DIR}/previa-${name}.jpg`, bytes);
    }
    expect(type).toBe("image/jpeg");
    expect(bytes.readUInt16BE(0)).toBe(0xffd8);
    // Acima de 300 KB o WhatsApp costuma descartar a imagem.
    expect(bytes.length).toBeLessThan(300 * 1024);
    expect(bytes.length).toBeGreaterThan(10 * 1024);
  });
});
