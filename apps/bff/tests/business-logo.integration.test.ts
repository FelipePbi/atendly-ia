import { DEFAULT_APPEARANCE } from "@avenly-ia/public-api-contract";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { buildApp } from "../src/app.js";
import { getPrisma } from "../src/lib/prisma.js";
import { jpegSize } from "../src/modules/loyalty/business-logo.js";
import {
  assertDisposableTarget,
  browserMutation,
  browserRead,
  cleanupBusinesses,
  registerBusiness,
  RUN_INTEGRATION,
  type SessionHandle,
} from "./helpers/integration.js";

/**
 * Logo do negócio (D-252, 2026-12-30): a imagem abre no celular de quem não tem
 * conta, então o BFF confere o arquivo, e não só o nome do tipo.
 */
function jpeg(width: number, height: number, padding = 0): Buffer {
  const size = Buffer.alloc(4);
  size.writeUInt16BE(height, 0);
  size.writeUInt16BE(width, 2);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    // Um bloco qualquer antes do quadro, como em toda foto de celular.
    Buffer.from([0xff, 0xe0, 0x00, 0x04, 0x00, 0x00]),
    Buffer.from([0xff, 0xc0, 0x00, 0x0b, 0x08]),
    size,
    Buffer.from([0x01, 0x01, 0x11, 0x00]),
    Buffer.alloc(padding),
    Buffer.from([0xff, 0xd9]),
  ]);
}
const dataUrl = (bytes: Buffer, type = "image/jpeg") =>
  `data:${type};base64,${bytes.toString("base64")}`;

describe("arquivo de imagem", () => {
  it("lê o tamanho sem abrir a imagem", () => {
    expect(jpegSize(jpeg(320, 180))).toEqual({ height: 180, width: 320 });
  });

  it.each([
    ["vazio", Buffer.alloc(0)],
    ["outro arquivo com o nome trocado", Buffer.from("<svg onload=alert(1)>")],
    ["cortado no meio", jpeg(320, 180).subarray(0, 14)],
    ["sem quadro", Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x02, 0xff, 0xd9])],
    ["bloco que aponta para fora", Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xff, 0, 0, 0, 0, 0, 0xff, 0xd9])],
    ["tamanho zero", jpeg(0, 0)],
  ])("recusa: %s", (_label, bytes) => {
    expect(jpegSize(bytes)).toBeNull();
  });
});

describe.skipIf(!RUN_INTEGRATION)("logo do negócio, com banco", () => {
  let app: FastifyInstance;
  let ana: SessionHandle;
  let bia: SessionHandle;

  const allow = (tenantId: string, feature: string, enabled = true) =>
    getPrisma().tenantFeature.upsert({
      where: { tenantId_feature: { tenantId, feature } },
      create: { tenantId, feature, enabled, changedAt: new Date(), changedBy: "t" },
      update: { enabled },
    });
  const read = async (session: SessionHandle) => {
    const response = await app.inject({
      url: "/v1/loyalty/logo",
      headers: browserRead(session),
    });
    return response.statusCode === 200
      ? response.json<{ data: { logo: string | null } }>().data.logo
      : response.statusCode;
  };
  const write = async (
    session: SessionHandle,
    method: "DELETE" | "PUT",
    payload?: object,
  ) =>
    (
      await app.inject({
        method,
        url: "/v1/loyalty/logo",
        headers: browserMutation(session),
        ...(payload ? { payload } : {}),
      })
    ).statusCode;

  beforeAll(async () => {
    app = await buildApp();
    await assertDisposableTarget();
    ana = await registerBusiness(app, "logo-ana");
    bia = await registerBusiness(app, "logo-bia");
    // Basta uma das duas funções: quem só tem a indicação também tem página.
    await allow(ana.tenantId, "REFERRAL");
    await allow(bia.tenantId, "LOYALTY");
  });
  afterAll(async () => {
    if (!app) return;
    await cleanupBusinesses([ana, bia]);
    await app.close();
  });

  it("guarda, troca e tira, sem encostar no outro negócio", async () => {
    expect(await read(ana)).toBeNull();
    const first = dataUrl(jpeg(320, 180, 7));
    const second = dataUrl(jpeg(200, 200, 8));
    expect(await write(ana, "PUT", { logo: first })).toBe(200);
    expect(await read(ana)).toBe(first);
    expect(await read(bia)).toBeNull();
    expect(await write(bia, "PUT", { logo: second })).toBe(200);
    expect(await read(ana)).toBe(first);
    expect(await write(ana, "PUT", { logo: second })).toBe(200);
    expect(await read(ana)).toBe(second);
    expect(await write(ana, "DELETE")).toBe(200);
    // Tirar de novo, num toque duplo, não é erro.
    expect(await write(ana, "DELETE")).toBe(200);
    expect(await read(ana)).toBeNull();
    expect(await read(bia)).toBe(second);
  });

  it("toque duplo no envio não falha", async () => {
    const logo = dataUrl(jpeg(320, 320));
    expect(
      await Promise.all([1, 2, 3, 4].map(() => write(ana, "PUT", { logo }))),
    ).toEqual([200, 200, 200, 200]);
  });

  it.each([
    ["outro tipo", { logo: dataUrl(jpeg(320, 180), "image/svg+xml") }],
    ["endereço de fora", { logo: "https://example.invalid/logo.jpg" }],
    ["texto que se diz JPEG", { logo: dataUrl(Buffer.from("<script>1</script>")) }],
    ["grande demais em lado", { logo: dataUrl(jpeg(20_000, 20_000)) }],
    ["grande demais em bytes", { logo: dataUrl(jpeg(320, 320, 110 * 1024)) }],
    ["marcação depois da imagem", { logo: `${dataUrl(jpeg(320, 180))}" onerror="x` }],
    ["sem logo", {}],
    ["outro negócio no corpo", { logo: dataUrl(jpeg(320, 180)), tenantId: "x" }],
  ])("recusa e mantém a que estava: %s", async (_label, payload) => {
    const before = await read(ana);
    expect(await write(ana, "PUT", payload)).toBe(400);
    expect(await read(ana)).toBe(before);
  });

  it("sem sessão, ou com as funções desligadas, a rota não responde", async () => {
    expect((await app.inject({ url: "/v1/loyalty/logo" })).statusCode).toBe(401);
    await allow(ana.tenantId, "REFERRAL", false);
    expect(await read(ana)).toBe(404);
    expect(await write(ana, "DELETE")).toBe(404);
    // Religar traz a mesma logo de volta.
    await allow(ana.tenantId, "REFERRAL");
    expect(await read(ana)).toContain("data:image/jpeg");
  });

  it("visual e capa: cada negócio o seu, e um não apaga o outro (D-254)", async () => {
    const appearance = async (session: SessionHandle) =>
      (
        await app.inject({
          url: "/v1/loyalty/appearance",
          headers: browserRead(session),
        })
      ).json<{ data: { cover: string | null; page: { theme: string } } }>().data;
    const send = async (method: "DELETE" | "PUT", url: string, payload?: object) =>
      (
        await app.inject({
          method,
          url,
          headers: browserMutation(ana),
          ...(payload ? { payload } : {}),
        })
      ).statusCode;
    expect(await appearance(ana)).toEqual({ ...DEFAULT_APPEARANCE, art: null, cover: null, invitePhoto: null });
    const cover = dataUrl(jpeg(1200, 800));
    // A capa pode vir antes de qualquer escolha de visual.
    expect(await send("PUT", "/v1/loyalty/cover", { cover })).toBe(200);
    const design = {
      ...DEFAULT_APPEARANCE,
      page: { color: "#8a2540", theme: "vivid" },
    };
    expect(await send("PUT", "/v1/loyalty/appearance", design)).toBe(200);
    expect(await appearance(ana)).toEqual({ ...design, art: null, cover, invitePhoto: null });
    expect((await appearance(bia)).page).toEqual(DEFAULT_APPEARANCE.page);
    for (const wrong of [
      { ...design, page: { color: "vermelho", theme: "vivid" } },
      { ...design, page: { color: "#8a2540", theme: "outro" } },
      { ...design, card: { ...design.card, title: " " } },
      { ...design, card: { ...design.card, base: "url(https://x.invalid)" } },
      { ...design, tenantId: bia.tenantId },
    ])
      expect(await send("PUT", "/v1/loyalty/appearance", wrong)).toBe(400);
    expect(
      await send("PUT", "/v1/loyalty/cover", { cover: dataUrl(jpeg(5000, 5000)) }),
    ).toBe(400);
    expect(await send("DELETE", "/v1/loyalty/cover")).toBe(200);
    expect(await appearance(ana)).toEqual({ ...design, art: null, cover: null, invitePhoto: null });
  });

  // D-261, 2026-12-30: imagem dela no cartão, tamanhos e o que ele mostra.
  // D-273 (2026-12-30): recortada, a logo ganhava uma caixa branca.
  it("logo em PNG volta em PNG, com o fundo transparente", async () => {
    const png = Buffer.concat([
      Buffer.from("89504e470d0a1a0a0000000d49484452", "hex"),
      Buffer.from([0, 0, 1, 64, 0, 0, 0, 180]),
      Buffer.alloc(24),
      Buffer.from("0000000049454e44ae426082", "hex"),
    ]);
    const logo = dataUrl(png, "image/png");
    expect(await write(ana, "PUT", { logo })).toBe(200);
    expect(await read(ana)).toBe(logo);
    // PNG no nome e JPEG por dentro, ou o contrário, não entra.
    for (const wrong of [dataUrl(png), dataUrl(jpeg(320, 180), "image/png")])
      expect(await write(ana, "PUT", { logo: wrong })).toBe(400);
  });

  it("imagem do cartão: PNG de verdade, de um negócio só, e visual antigo ainda abre", async () => {
    const card = async (session: SessionHandle) =>
      (
        await app.inject({
          url: "/v1/loyalty/appearance",
          headers: browserRead(session),
        })
      ).json<{ data: { art: string | null; card: Record<string, unknown> } }>().data;
    const send = async (method: "DELETE" | "PUT", url: string, payload?: object) =>
      (
        await app.inject({
          method,
          url,
          headers: browserMutation(ana),
          ...(payload ? { payload } : {}),
        })
      ).statusCode;
    const png = (width: number, height: number, end = "0000000049454e44ae426082") => {
      const head = Buffer.alloc(33);
      Buffer.from("89504e470d0a1a0a0000000d49484452", "hex").copy(head);
      head.writeUInt32BE(width, 16);
      head.writeUInt32BE(height, 20);
      return `data:image/png;base64,${Buffer.concat([head, Buffer.from(end, "hex")]).toString("base64")}`;
    };
    const art = png(600, 400);
    expect(await send("PUT", "/v1/loyalty/art", { art })).toBe(200);
    expect((await card(ana)).art).toBe(art);
    expect((await card(bia)).art).toBeNull();
    for (const wrong of [
      png(5000, 10),
      png(0, 10),
      // Cortado no meio do envio.
      png(600, 400, "00000000"),
      `data:image/png;base64,${Buffer.from("<svg onload=alert(1)>".repeat(4)).toString("base64")}`,
      "data:image/svg+xml;base64,PHN2Zz4=",
      "https://exemplo.invalid/a.png",
    ])
      expect(await send("PUT", "/v1/loyalty/art", { art: wrong })).toBe(400);
    expect((await card(ana)).art).toBe(art);

    // Visual salvo antes desta versão não tem os campos novos: vale o normal.
    const {
      artAlign: _a,
      artTint: _b,
      showCount: _c,
      showName: _d,
      showReward: _e,
      sizes: _f,
      textAlign: _g,
      ...old
    } = DEFAULT_APPEARANCE.card;
    await getPrisma().loyaltyAppearance.update({
      where: { tenantId: ana.tenantId },
      data: {
        design: { card: { ...old, title: "Clube Antigo" }, page: DEFAULT_APPEARANCE.page },
      },
    });
    expect((await card(ana)).card).toEqual({
      ...DEFAULT_APPEARANCE.card,
      title: "Clube Antigo",
    });
    for (const sizes of [{ art: 500 }, { title: 20 }, { outro: 100 }])
      expect(
        await send("PUT", "/v1/loyalty/appearance", {
          ...DEFAULT_APPEARANCE,
          card: { ...DEFAULT_APPEARANCE.card, sizes },
        }),
      ).toBe(400);
    expect(await send("DELETE", "/v1/loyalty/art")).toBe(200);
    expect((await card(ana)).art).toBeNull();
  });

  it("some junto com o negócio", async () => {
    const { tenantId } = bia;
    await getPrisma().tenant.delete({ where: { id: tenantId } });
    expect(await getPrisma().businessLogo.count({ where: { tenantId } })).toBe(0);
  });
});
