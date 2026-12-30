import { DEFAULT_APPEARANCE } from "@avenly-ia/public-api-contract";
import cookie from "@fastify/cookie";
import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Área da cliente (D-247): rota pública. O código vai no corpo, a agenda diz de
 * quem é, e o BFF acrescenta o negócio. Sem PostgreSQL.
 */
const ROOT = "root-internal-secret-with-32-chars-min-247";
vi.stubEnv("INTERNAL_SERVICE_TOKEN", ROOT);

const owner = { suspendedAt: null as Date | null };
let allowed: boolean;
let phoneNumber: string | null;
let logo: { image: Uint8Array } | null;
let appearance: { cover: Uint8Array | null; design: unknown } | null;
const scopes: string[] = [];
const contactPhoto = vi.hoisted(() => vi.fn());
vi.mock("../src/modules/whatsapp/contact-photo.js", () => ({ contactPhoto }));
const sessions = new Map<string, object>();
vi.mock("../src/lib/db-scope.js", async (original) => ({
  ...(await original<object>()),
  withDbScope: (tenantId: string, work: () => unknown) => {
    scopes.push(tenantId);
    return work();
  },
}));
vi.mock("../src/lib/prisma.js", () => ({
  getPrisma: () => ({
    tenantFeature: { findUnique: async () => ({ enabled: allowed }) },
    tenantMember: {
      findFirst: async ({ where }: { where: { userId?: string } }) =>
        where.userId ? { tenantId: `tenant-of-${where.userId}` } : { user: owner },
    },
    userSession: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        sessions.get(where.id) ?? null,
    },
    businessProfile: {
      findUnique: async () => ({ businessName: "Studio Bella" }),
    },
    businessLogo: { findUnique: async () => logo },
    loyaltyAppearance: { findUnique: async () => appearance },
    whatsAppInstance: { findUnique: async () => ({ phoneNumber }) },
  }),
}));

const { registerV1CustomerAreaRoutes } =
  await import("../src/modules/customer-area/routes.js");
const { registerResponseContractCheck } =
  await import("../src/lib/response-contract.js");
const { enforceRouteAccess } = await import("../src/lib/route-access.js");
const { deriveInternalToken } =
  await import("../src/lib/internal-credentials.js");
const { AppError } = await import("../src/lib/errors.js");
const { signSession } = await import("../src/lib/auth.js");
const { env } = await import("../src/config/env.js");

const area = {
  tenantId: "tenant-ana",
  customerName: "Ana",
  cardColor: "#993556",
  cardEnabled: true,
  card: null,
  recap: null as object | null,
  referral: null as object | null,
  rewards: [],
  look: null as { color: string; theme: string } | null,
  upcoming: [
    { date: "2027-01-15", time: "17:30", services: ["Cílios"], person: null },
  ],
  history: [],
};

let app: FastifyInstance;
let upstream: { body: unknown; status: number };
let calls: Array<{ auth: string | null; body: unknown; url: string }>;

beforeEach(async () => {
  owner.suspendedAt = null;
  allowed = true;
  logo = null;
  appearance = null;
  phoneNumber = "5551999998888:12@s.whatsapp.net";
  scopes.length = 0;
  calls = [];
  upstream = { status: 200, body: { data: area, requestId: "up" } };
  vi.stubGlobal("fetch", async (url: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(url as RequestInfo, init);
    calls.push({
      auth: request.headers.get("authorization"),
      body: JSON.parse(await request.text()) as unknown,
      url: `${request.method} ${new URL(request.url).pathname}`,
    });
    return new Response(JSON.stringify(upstream.body), {
      headers: { "content-type": "application/json" },
      status: upstream.status,
    });
  });
  sessions.clear();
  app = Fastify();
  await app.register(cookie);
  enforceRouteAccess(app);
  registerResponseContractCheck(app);
  app.setErrorHandler((error, _request, reply) =>
    error instanceof AppError
      ? reply
          .code(error.statusCode)
          .send({ error: { code: error.code, message: error.message } })
      : reply.code(500).send({ error: { code: (error as Error).message } }),
  );
  await registerV1CustomerAreaRoutes(app);
});
afterEach(async () => {
  await app.close();
  vi.unstubAllGlobals();
});

const open = (payload: unknown = { token: "codigo" }) =>
  app.inject({
    method: "POST",
    url: "/v1/customer-area",
    payload: payload as object,
  });

describe("área da cliente", () => {
  it("abre sem sessão, com a credencial que só lê esta página", async () => {
    expect(app.routeAccess.get("POST /v1/customer-area")).toBe("PUBLIC");
    const response = await open();
    expect(response.statusCode).toBe(200);
    const { look, tenantId, ...shown } = area;
    expect(look).toBeNull();
    // O número do negócio aparece; o id do negócio não.
    expect(response.json<{ data: unknown }>().data).toEqual({
      ...shown,
      appearance: { ...DEFAULT_APPEARANCE, art: null, cover: null, invitePhoto: null },
      businessLogo: null,
      businessName: "Studio Bella",
      businessPage: DEFAULT_APPEARANCE.page,
      whatsappNumber: "5551999998888",
    });
    expect(calls).toEqual([
      {
        auth: `Bearer ${deriveInternalToken(ROOT, "bff", "scheduling-service", "customer-area")}`,
        body: { token: "codigo" },
        url: "POST /internal/customer-area",
      },
    ]);
    expect(scopes).toEqual([tenantId]);
  });

  // O convite é outro link: quem o recebe não pode chegar à área dela (D-249).
  it("mostra a indicação com o link do convite, e o convite só mostra a oferta", async () => {
    const referral = {
      friendOffer: "Desconto de R$ 20",
      referrerOffer: "Um mimo",
      came: 2,
      shareCode: "ANA4821",
    };
    upstream.body = {
      data: { ...area, referral: { ...referral, code: "K7M2P9QX4T" } },
      requestId: "up",
    };
    expect((await open()).json()).toMatchObject({
      data: {
        referral: {
          ...referral,
          inviteUrl: expect.stringMatching(/\/i\/K7M2P9QX4T$/u) as string,
        },
      },
    });

    upstream.body = {
      data: {
        tenantId: "tenant-ana",
        offer: "Desconto de R$ 20",
        referrer: "Maria",
        shareCode: "MARIA4821",
        look: null,
      },
      requestId: "up",
    };
    expect(app.routeAccess.get("POST /v1/referral-invite")).toBe("PUBLIC");
    const invite = () =>
      app.inject({
        method: "POST",
        url: "/v1/referral-invite",
        payload: { token: "K7M2P9QX4T" },
      });
    expect((await invite()).json<{ data: unknown }>().data).toEqual({
      businessLogo: null,
      businessName: "Studio Bella",
      whatsappNumber: "5551999998888",
      offer: "Desconto de R$ 20",
      page: DEFAULT_APPEARANCE.page,
      picture: null,
      shareCode: "MARIA4821",
      showName: true,
    });
    expect(calls.at(-1)).toMatchObject({
      auth: `Bearer ${deriveInternalToken(ROOT, "bff", "scheduling-service", "customer-area")}`,
      url: "POST /internal/customer-area/invite",
    });
    allowed = false;
    expect((await invite()).statusCode).toBe(404);
  });

  // A logo vai dentro da resposta: não existe endereço de imagem para adivinhar.
  it("a logo do negócio vai junto, na área e no convite", async () => {
    logo = { image: Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]) };
    const businessLogo = "data:image/jpeg;base64,/9j/2Q==";
    expect((await open()).json()).toMatchObject({ data: { businessLogo } });
    upstream.body = {
      data: { tenantId: "tenant-ana", offer: "Um mimo", shareCode: null, look: null },
      requestId: "up",
    };
    const invite = await app.inject({
      method: "POST",
      url: "/v1/referral-invite",
      payload: { token: "K7M2P9QX4T" },
    });
    expect(invite.json()).toMatchObject({ data: { businessLogo } });
  });

  // Modelo que saiu do contrato não pode derrubar a página da cliente (D-254).
  it("mostra o visual escolhido, e volta ao padrão se ele não existe mais", async () => {
    const design = {
      card: { ...DEFAULT_APPEARANCE.card, title: "Clube Bella" },
      page: { color: "#8a2540", theme: "nocturne" },
    };
    appearance = { cover: Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]), design };
    expect((await open()).json()).toMatchObject({
      data: { appearance: { ...design, cover: "data:image/jpeg;base64,/9j/2Q==" } },
    });
    appearance = {
      cover: null,
      design: { ...design, page: { color: "#8a2540", theme: "extinto" } },
    };
    expect((await open()).json()).toMatchObject({
      data: { appearance: { ...DEFAULT_APPEARANCE, art: null, cover: null, invitePhoto: null } },
    });
  });

  it("sem número conhecido, a página ainda abre", async () => {
    phoneNumber = null;
    expect((await open()).json()).toMatchObject({
      data: { whatsappNumber: null },
    });
  });

  // Resposta diferente contaria a quem tenta códigos o que existe do outro lado.
  it("código inválido, conta sem a função e conta suspensa respondem igual", async () => {
    const bodies: string[] = [];
    const record = async (payload?: unknown) => {
      const response = await open(payload);
      expect(response.statusCode).toBe(404);
      bodies.push(response.body);
    };
    await record({});
    await record({ token: "x".repeat(200) });
    allowed = false;
    await record();
    allowed = true;
    owner.suspendedAt = new Date();
    await record();
    upstream = {
      status: 404,
      body: { error: { code: "CUSTOMER_AREA_NOT_FOUND", message: "x" } },
    };
    await record();
    expect(new Set(bodies).size).toBe(1);
  });

  it("agenda fora do ar não vira link inválido", async () => {
    upstream = { status: 500, body: { error: { code: "X", message: "x" } } };
    expect((await open()).statusCode).toBe(502);
  });
});

/** Acessos à página (D-260, 2026-12-30). */
describe("aviso de acesso", () => {
  const visit = (payload: object, cookies?: Record<string, string>) =>
    app.inject({
      method: "POST",
      url: "/v1/customer-area/visit",
      payload,
      cookies,
    });
  const body = { token: "codigo", parts: ["CARD"], actions: ["BOOK"] };
  beforeEach(() => {
    upstream.body = { data: { received: true }, requestId: "up" };
  });

  it("é público, usa a credencial da página e não responde nada dela", async () => {
    expect(app.routeAccess.get("POST /v1/customer-area/visit")).toBe("PUBLIC");
    const response = await visit(body);
    expect(response.statusCode).toBe(200);
    expect(response.json<{ data: unknown }>().data).toEqual({ received: true });
    expect(calls).toEqual([
      {
        auth: `Bearer ${deriveInternalToken(ROOT, "bff", "scheduling-service", "customer-area")}`,
        body: { ...body, viewerTenantId: null },
        url: "POST /internal/customer-area/visit",
      },
    ]);
  });

  // "Ver a página", no perfil, abre o link no navegador da profissional: sem
  // isto, a olhada dela apareceria como acesso da cliente.
  it("diz à agenda quem está olhando, só com sessão que ainda vale", async () => {
    const live = {
      id: "s1",
      userId: "u1",
      csrfTokenHash: "",
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null as Date | null,
      user: { email: "pro@exemplo.com", suspendedAt: null },
    };
    const token = await signSession({ id: "u1", email: "pro@exemplo.com" }, "s1");
    const viewer = async (value: string) => {
      const response = await visit(body, { [env.SESSION_COOKIE_NAME]: value });
      expect(response.statusCode).toBe(200);
      return (calls.at(-1)!.body as { viewerTenantId: unknown }).viewerTenantId;
    };
    sessions.set("s1", live);
    expect(await viewer(token)).toBe("tenant-of-u1");
    sessions.set("s1", { ...live, revokedAt: new Date() });
    expect(await viewer(token)).toBeNull();
    expect(await viewer("lixo")).toBeNull();
  });

  it("não aceita negócio vindo de fora, nem parte desconhecida", async () => {
    for (const extra of [
      { viewerTenantId: "tenant-ana" },
      { parts: ["SENHA"] },
      { actions: ["PAGAR"] },
      { token: undefined },
    ]) {
      expect((await visit({ ...body, ...extra })).statusCode).toBe(400);
    }
    expect(calls).toEqual([]);
  });
});

/** A foto dela no topo da página (D-263, 2026-12-30). */
describe("foto da cliente", () => {
  const JPEG = Buffer.from("ffd8ffc0000b080064006401011100ffd9", "hex");
  const photo = `data:image/jpeg;base64,${JPEG.toString("base64")}`;
  const on = { ...DEFAULT_APPEARANCE, heroPhoto: "customer" };
  const internal = (choice: object) => ({
    status: 200,
    body: { data: { choice, phone: "5551988887777", tenantId: "tenant-ana" }, requestId: "up" },
  });
  const ask = (method: "POST" | "PUT", payload: object) =>
    app.inject({ method, url: "/v1/customer-area/photo", payload });
  beforeEach(() => {
    contactPhoto.mockReset();
    appearance = { cover: null, design: on };
    upstream = internal({ kind: "WHATSAPP" });
  });

  it("traz a do WhatsApp em tamanho inteiro, sem devolver o telefone", async () => {
    contactPhoto.mockResolvedValue({ body: JPEG, contentType: "image/jpeg" });
    expect(app.routeAccess.get("POST /v1/customer-area/photo")).toBe("PUBLIC");
    expect(app.routeAccess.get("PUT /v1/customer-area/photo")).toBe("PUBLIC");
    const response = await ask("POST", { token: "codigo" });
    expect(response.json<{ data: unknown }>().data).toEqual({ photo, source: "WHATSAPP" });
    expect(response.body).not.toContain("88887777");
    expect(contactPhoto.mock.calls[0].slice(1)).toEqual([
      { role: "OWNER", tenantId: "tenant-ana", userId: "customer-area" },
      "5551988887777",
      "full",
    ]);
  });

  it("sem foto no WhatsApp, ou arquivo que não é imagem comum, é nula", async () => {
    for (const found of [null, { body: Buffer.from("<svg/>"), contentType: "image/svg+xml" }]) {
      contactPhoto.mockResolvedValue(found);
      expect((await ask("POST", { token: "codigo" })).json()).toMatchObject({
        data: { photo: null, source: "WHATSAPP" },
      });
    }
  });

  it("a que ela pôs e a escolha de esconder não consultam o WhatsApp", async () => {
    upstream = internal({ image: JPEG.toString("base64"), kind: "OWN" });
    expect(
      (await ask("PUT", { token: "codigo", choice: { kind: "OWN", photo } })).json(),
    ).toMatchObject({ data: { photo, source: "OWN" } });
    expect(calls.at(-1)).toMatchObject({
      body: { choice: { image: JPEG.toString("base64"), kind: "OWN" }, token: "codigo" },
      url: "POST /internal/customer-area/photo/choice",
    });
    upstream = internal({ kind: "HIDDEN" });
    expect((await ask("POST", { token: "codigo" })).json()).toMatchObject({
      data: { photo: null, source: "HIDDEN" },
    });
    expect(contactPhoto).not.toHaveBeenCalled();
  });

  // Quem tem o link antigo não pode pôr foto numa página que não a mostra.
  it("com a foto do negócio escolhida, ou conta sem a função, não lê nem grava", async () => {
    const closed = async () => {
      for (const response of [
        await ask("POST", { token: "codigo" }),
        await ask("PUT", { token: "codigo", choice: { kind: "HIDDEN" } }),
      ])
        expect(response.statusCode).toBe(404);
    };
    appearance = { cover: null, design: DEFAULT_APPEARANCE };
    await closed();
    appearance = { cover: null, design: on };
    allowed = false;
    await closed();
    expect(calls.some(({ url }) => url.endsWith("/choice"))).toBe(false);
  });

  it("recusa arquivo que não é JPEG inteiro antes de falar com a agenda", async () => {
    for (const wrong of [
      "https://exemplo.invalid/a.jpg",
      "data:image/svg+xml;base64,PHN2Zz4=",
      `data:image/jpeg;base64,${JPEG.subarray(0, 8).toString("base64")}`,
    ])
      expect(
        (await ask("PUT", { token: "codigo", choice: { kind: "OWN", photo: wrong } })).statusCode,
      ).toBe(400);
    expect(calls).toEqual([]);
  });
});

/** O visual que a cliente escolhe (D-265, 2026-12-30). */
describe("visual da cliente", () => {
  const mine = { color: "#c2506e", theme: "garden" };
  // A mesma resposta serve às duas perguntas: de quem é o link, e o que gravou.
  const saved = (look: unknown) => ({
    data: { choice: { kind: "WHATSAPP" }, look, phone: null, tenantId: "tenant-ana" },
    requestId: "up",
  });
  const choose = (look: unknown) =>
    app.inject({
      method: "PUT",
      url: "/v1/customer-area/look",
      payload: { look, token: "codigo" } as object,
    });

  it("vence o da profissional na página e no convite, e guarda o original", async () => {
    upstream.body = { data: { ...area, look: mine }, requestId: "up" };
    expect((await open()).json()).toMatchObject({
      data: { appearance: { page: mine }, businessPage: DEFAULT_APPEARANCE.page },
    });
    upstream.body = {
      data: { look: mine, offer: "Um mimo", shareCode: null, tenantId: "tenant-ana" },
      requestId: "up",
    };
    const invite = await app.inject({
      method: "POST",
      url: "/v1/referral-invite",
      payload: { token: "K7M2P9QX4T" },
    });
    expect(invite.json()).toMatchObject({ data: { page: mine } });
  });

  it("modelo que não existe mais volta ao da profissional, sem derrubar a página", async () => {
    upstream.body = {
      data: { ...area, look: { color: "#c2506e", theme: "extinto" } },
      requestId: "up",
    };
    expect((await open()).json()).toMatchObject({
      data: { appearance: { page: DEFAULT_APPEARANCE.page } },
    });
  });

  it("grava, volta ao original e recusa o que não é modelo nem cor", async () => {
    upstream.body = saved(mine);
    expect((await choose(mine)).json()).toMatchObject({ data: { page: mine } });
    expect(calls).toMatchObject([
      { url: "POST /internal/customer-area/photo" },
      { body: { look: mine, token: "codigo" }, url: "POST /internal/customer-area/look" },
    ]);
    upstream.body = saved(null);
    expect((await choose(null)).json()).toMatchObject({
      data: { page: DEFAULT_APPEARANCE.page },
    });
    calls.length = 0;
    for (const wrong of [
      { color: "url(https://x.invalid)", theme: "garden" },
      { color: "#c2506e", theme: "outro" },
      { ...mine, cover: "x" },
      undefined,
    ])
      expect((await choose(wrong)).statusCode).toBe(400);
    expect(calls).toEqual([]);
  });

  // D-270 (2026-12-30): a profissional quer o mesmo visual para todas.
  it("travado: vale o da profissional na página e no presente, e nada é gravado", async () => {
    appearance = { cover: null, design: { ...DEFAULT_APPEARANCE, customerLook: false } };
    upstream.body = { data: { ...area, look: mine }, requestId: "up" };
    expect((await open()).json()).toMatchObject({
      data: { appearance: { customerLook: false, page: DEFAULT_APPEARANCE.page } },
    });
    upstream.body = {
      data: { look: mine, offer: "Um mimo", shareCode: null, tenantId: "tenant-ana" },
      requestId: "up",
    };
    const invite = await app.inject({
      method: "POST",
      url: "/v1/referral-invite",
      payload: { token: "K7M2P9QX4T" },
    });
    expect(invite.json()).toMatchObject({ data: { page: DEFAULT_APPEARANCE.page } });
    // Página que já estava aberta quando ela travou.
    calls.length = 0;
    upstream.body = saved(mine);
    expect((await choose(mine)).statusCode).toBe(409);
    expect(calls.map((call) => call.url)).toEqual(["POST /internal/customer-area/photo"]);
  });

  it("visual salvo antes da opção existir continua liberado", async () => {
    const { customerLook: _new, ...older } = DEFAULT_APPEARANCE;
    appearance = { cover: null, design: older };
    upstream.body = { data: { ...area, look: mine }, requestId: "up" };
    expect((await open()).json()).toMatchObject({
      data: { appearance: { customerLook: true, page: mine } },
    });
  });

  it("link que não abre, ou conta sem a função, responde como os outros", async () => {
    upstream = { status: 404, body: { error: { code: "CUSTOMER_AREA_NOT_FOUND", message: "x" } } };
    expect((await choose(mine)).statusCode).toBe(404);
    upstream = {
      status: 200,
      body: saved(mine),
    };
    allowed = false;
    expect((await choose(mine)).statusCode).toBe(404);
  });
});
