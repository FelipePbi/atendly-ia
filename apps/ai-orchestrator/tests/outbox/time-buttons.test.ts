/**
 * Horários em botões de toque (D-284), validados no WhatsApp real em
 * 2027-01-01: o toque voltou como `buttonsResponseMessage`.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { mapEvolutionInbound } from "../../src/modules/channel/adapters/evolution/EvolutionInboundMapper.js";
import { EvolutionProvider } from "../../src/modules/channel/adapters/evolution/EvolutionProvider.js";
import { dispatchMessage } from "../../src/modules/outbox/message-dispatch.js";
import { timeButtonsFor } from "../../src/modules/outbox/time-buttons.js";

const slots = ["09:00", "14:00", "16:30", "18:00"].map((startTime) => ({
  date: "2027-01-05",
  startTime,
}));
const labels = (text: string) =>
  timeButtonsFor(text, slots).map((button) => button.label);

describe("timeButtonsFor", () => {
  it("dois ou três horários livres de um dia viram botões", () => {
    expect(
      timeButtonsFor("Na terça (05/01) tenho às 9h, 14h ou 16h30.", slots),
    ).toEqual([
      { id: "horario:2027-01-05:09:00", label: "9h" },
      { id: "horario:2027-01-05:14:00", label: "14h" },
      { id: "horario:2027-01-05:16:30", label: "16h30" },
    ]);
  });
  it("a hora que não está livre fica fora", () => {
    expect(
      labels("Às 16h não tenho na terça (05/01), mas tenho às 14h ou 16h30."),
    ).toEqual(["14h", "16h30"]);
  });
  it.each([
    ["um horário só", "Na terça (05/01) tenho às 9h."],
    ["quatro horários", "Na terça (05/01) tenho às 9h, 14h, 16h30 ou 18h."],
    ["dois dias", "Tenho terça (05/01) às 9h ou quarta (06/01) às 14h."],
    ["sem data", "Tenho às 9h ou 14h. Qual fica melhor?"],
    ["dia que não foi consultado", "Na quinta (07/01) tenho às 9h ou 14h."],
    ["sem oferta", "Quer manter o de terça (05/01)?"],
  ])("%s: só texto", (_caso, text) => expect(labels(text)).toEqual([]));
});

describe("o toque", () => {
  const inbound = (message: Record<string, unknown>, type = "text") =>
    mapEvolutionInbound({
      event: "Message",
      instanceId: "instance-1",
      data: {
        Info: {
          ID: "3A01",
          Chat: "5555999990000@s.whatsapp.net",
          Sender: "5555999990000@s.whatsapp.net",
          IsFromMe: false,
          IsGroup: false,
          Type: type,
        },
        Message: message,
      },
    });

  it("vira texto com o dia, mesmo de mensagem antiga", () => {
    expect(
      inbound({
        buttonsResponseMessage: {
          Response: { SelectedDisplayText: "14h" },
          selectedButtonID: "horario:2027-01-05:14:00",
        },
      }),
    ).toMatchObject({ kind: "text", text: "terça (05/01) às 14h" });
  });
  it("no formato novo também, e de tipo que a IA não conhece", () => {
    expect(
      inbound(
        {
          interactiveResponseMessage: {
            InteractiveResponseMessage: {
              NativeFlowResponseMessage: {
                paramsJSON: '{"id":"horario:2027-01-05:16:30"}',
              },
            },
          },
        },
        "interactive",
      ),
    ).toMatchObject({ kind: "text", text: "terça (05/01) às 16h30" });
  });
  it("botão de outra origem usa o rótulo", () => {
    expect(
      inbound({
        buttonsResponseMessage: {
          Response: { SelectedDisplayText: "Sim" },
          selectedButtonID: "x",
        },
      }),
    ).toMatchObject({ kind: "text", text: "Sim" });
  });
});

describe("envio", () => {
  const buttons = [
    { id: "a", label: "9h" },
    { id: "b", label: "14h" },
  ];
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("os botões vão só na última parte", async () => {
    const sendText = vi
      .fn()
      .mockResolvedValue({ provider: "evolution-go", raw: {} });
    await dispatchMessage(
      { sendText },
      { to: "55", text: "Oi!\n\nTenho às 9h ou 14h.", buttons },
      { sleep: async () => undefined },
    );
    expect(sendText.mock.calls.map(([input]) => input.buttons)).toEqual([
      undefined,
      buttons,
    ]);
  });

  async function send(responses: Response[]) {
    vi.stubEnv("EVOLUTION_BASE_URL", "http://evolution.test");
    vi.resetModules();
    const fetched = vi.fn();
    for (const response of responses) fetched.mockResolvedValueOnce(response);
    vi.stubGlobal("fetch", fetched);
    const { EvolutionProvider: Provider } = (await import(
      "../../src/modules/channel/adapters/evolution/EvolutionProvider.js"
    )) as { EvolutionProvider: typeof EvolutionProvider };
    const result = new Provider(undefined, "token", "instance-1")
      .sendText({ to: "55", text: "Tenho às 9h ou 14h.", correlationId: "ai-1", buttons })
      .then(
        () => "enviada",
        () => "falhou",
      );
    return {
      result: await result,
      calls: fetched.mock.calls.map(([url, init]) => ({
        path: new URL(String(url)).pathname,
        body: JSON.parse(String((init as RequestInit).body)) as unknown,
      })),
    };
  }
  const ok = () => new Response("{}", { status: 200 });
  const failure = (error: string) =>
    new Response(JSON.stringify({ error }), { status: 500 });

  it("manda o texto inteiro com os botões e o mesmo id", async () => {
    const { calls } = await send([ok()]);
    expect(calls).toEqual([
      {
        path: "/send/button",
        body: {
          number: "55",
          description: "Tenho às 9h ou 14h.",
          id: "ai-1",
          buttons: [
            { type: "reply", displayText: "9h", id: "a" },
            { type: "reply", displayText: "14h", id: "b" },
          ],
        },
      },
    ]);
  });
  it("WhatsApp recusou os botões: o texto vai sozinho", async () => {
    const { calls, result } = await send([
      failure("server returned error 405"),
      ok(),
    ]);
    expect(result).toBe("enviada");
    expect(calls.map((call) => call.path)).toEqual([
      "/send/button",
      "/send/text",
    ]);
  });
  it("falha sem certeza não repete, para não mandar duas vezes", async () => {
    const { calls, result } = await send([failure("context deadline exceeded")]);
    expect(result).toBe("falhou");
    expect(calls).toHaveLength(1);
  });
});
