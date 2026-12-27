import { describe, expect, it } from "vitest";
import { mapEvolutionInbound } from "../../src/modules/channel/adapters/evolution/EvolutionInboundMapper.js";

describe("EvolutionInboundMapper", () => {
  it("normalizes a text message into the internal channel contract", () => {
    const message = mapEvolutionInbound({
      event: "Message",
      instanceId: "instance-1",
      data: {
        Info: {
          Chat: "5511999999999@s.whatsapp.net",
          Sender: "5511999999999@s.whatsapp.net",
          IsFromMe: false,
          IsGroup: false,
          ID: "3EB0C05FF2D3A0068B2A2D",
          Type: "text",
          PushName: "Maria",
          Timestamp: "2026-05-24T12:00:00-03:00",
          MediaType: "",
        },
        Message: {
          conversation: "quanto custa manicure?",
        },
      },
    });

    expect(message).toMatchObject({
      provider: "evolution-go",
      instanceId: "instance-1",
      messageId: "3EB0C05FF2D3A0068B2A2D",
      chatId: "5511999999999@s.whatsapp.net",
      customerPhone: "5511999999999",
      customerName: "Maria",
      fromMe: false,
      isGroup: false,
      kind: "text",
      text: "quanto custa manicure?",
      timestamp: "2026-05-24T12:00:00-03:00",
    });
  });

  // Produção, 27/12/2026: um canal seguido pelo celular da profissional virou uma
  // "conversa" com um número de 18 dígitos, que recebia figurinhas o dia todo e
  // não existia no WhatsApp dela.
  it.each([
    ["canal", "120363000000001134@newsletter", "media", null],
    ["status", "status@broadcast", "media", null],
    ["lista de transmissão", "1700000000@broadcast", "text", null],
    ["reação a mensagem antiga", "5511999999999@s.whatsapp.net", "reaction", null],
    ["pessoa", "5511999999999@s.whatsapp.net", "text", "5511999999999"],
    ["pessoa por LID", "123456789012345@lid", "text", "123456789012345"],
  ])("só pessoa vira conversa: %s", (_name, chat, type, phone) => {
    const message = mapEvolutionInbound({
      event: "Message",
      instanceId: "instance-1",
      data: {
        Info: { Chat: chat, Sender: chat, ID: "ABC", Type: type },
        Message: { conversation: "oi" },
      },
    });
    expect(message?.customerPhone ?? null).toBe(phone);
  });

  it.each([
    ["audio", "audio"],
    ["image", "image"],
    ["document", "document"],
    ["video", "video"],
    ["sticker", "sticker"],
    // Validacao em producao de 2026-10-18: mensagem de voz chega como `ptt`.
    ["ptt", "audio"],
    ["gif", "video"],
  ] as const)("classifies media type %s as %s", (mediaType, kind) => {
    const message = mapEvolutionInbound({
      event: "Message",
      instanceId: "instance-1",
      data: {
        Info: {
          Chat: "5511999999999@s.whatsapp.net",
          Sender: "5511999999999@s.whatsapp.net",
          IsFromMe: false,
          IsGroup: false,
          ID: `message-${mediaType}`,
          Type: "media",
          MediaType: mediaType,
        },
        Message: {},
      },
    });

    expect(message?.kind).toBe(kind);
  });

  it("classifies an unknown media type by the media proto it carries", () => {
    const message = mapEvolutionInbound({
      event: "Message",
      instanceId: "instance-1",
      data: {
        Info: {
          Chat: "5511999999999@s.whatsapp.net",
          Sender: "5511999999999@s.whatsapp.net",
          IsFromMe: false,
          IsGroup: false,
          ID: "message-voice-1",
          Type: "media",
          MediaType: "voice-note-from-a-future-version",
        },
        Message: {
          audioMessage: { PTT: true, mimetype: "audio/ogg; codecs=opus", seconds: 4 },
        },
      },
    });

    expect(message?.kind).toBe("audio");
    expect(message?.media).toMatchObject({
      mimetype: "audio/ogg; codecs=opus",
      durationSeconds: 4,
    });
  });

  it("extracts media metadata from the proto sub-object and the merged Go fields", () => {
    const message = mapEvolutionInbound({
      event: "Message",
      instanceId: "instance-1",
      data: {
        Info: {
          Chat: "5511999999999@s.whatsapp.net",
          Sender: "5511999999999@s.whatsapp.net",
          IsFromMe: false,
          IsGroup: false,
          ID: "message-audio-1",
          Type: "media",
          MediaType: "audio",
        },
        Message: {
          audioMessage: {
            mimetype: "audio/ogg; codecs=opus",
            fileSHA256: "aGVsbG8=",
            fileLength: 12_345,
            seconds: 7,
          },
          base64: "d2hhdHNhcHAtYXVkaW8=",
        },
      },
    });

    expect(message?.media).toEqual({
      mimetype: "audio/ogg; codecs=opus",
      fileName: undefined,
      sizeBytes: 12_345,
      durationSeconds: 7,
      sha256: "aGVsbG8=",
      hasBase64: true,
      hasMediaUrl: false,
      mediaUrl: undefined,
      tooLarge: false,
    });
  });

  it("marks a WhatsApp GIF, which travels as a video message", () => {
    const message = mapEvolutionInbound({
      event: "Message",
      instanceId: "instance-1",
      data: {
        Info: {
          Chat: "5511999999999@s.whatsapp.net",
          Sender: "5511999999999@s.whatsapp.net",
          IsFromMe: false,
          IsGroup: false,
          ID: "message-gif-1",
          Type: "media",
          MediaType: "video",
        },
        Message: {
          videoMessage: {
            mimetype: "video/mp4",
            fileLength: 240_000,
            seconds: 3,
            gifPlayback: true,
          },
          base64: "d2hhdHNhcHAtZ2lm",
        },
      },
    });

    // O kind continua `video`: o arquivo e um video e e assim que ele e
    // persistido. A marca e o que o grafo usa para nao responder nem renovar
    // a sessao (Goal013).
    expect(message?.kind).toBe("video");
    expect(message?.media?.gifPlayback).toBe(true);
  });

  it("does not mark a plain video as a GIF", () => {
    const message = mapEvolutionInbound({
      event: "Message",
      instanceId: "instance-1",
      data: {
        Info: {
          Chat: "5511999999999@s.whatsapp.net",
          Sender: "5511999999999@s.whatsapp.net",
          IsFromMe: false,
          IsGroup: false,
          ID: "message-video-1",
          Type: "media",
          MediaType: "video",
        },
        Message: {
          videoMessage: { mimetype: "video/mp4", fileLength: 5_000_000 },
        },
      },
    });

    expect(message?.media?.gifPlayback).toBeUndefined();
  });

  it("maps a too-large document as an attachment without inline bytes", () => {
    const message = mapEvolutionInbound({
      event: "Message",
      instanceId: "instance-1",
      data: {
        Info: {
          Chat: "5511999999999@s.whatsapp.net",
          Sender: "5511999999999@s.whatsapp.net",
          IsFromMe: false,
          IsGroup: false,
          ID: "message-document-1",
          Type: "media",
          MediaType: "document",
        },
        Message: {
          documentMessage: {
            mimetype: "application/pdf",
            fileName: "contrato.pdf",
          },
          mimetype: "application/pdf",
          fileName: "message-document-1.pdf",
          mediaSize: 40_000_000,
          mediaTooLarge: true,
        },
      },
    });

    expect(message?.media).toMatchObject({
      mimetype: "application/pdf",
      fileName: "contrato.pdf",
      sizeBytes: 40_000_000,
      hasBase64: false,
      tooLarge: true,
    });
  });

  it("uses chat id as the customer phone for fromMe events", () => {
    const message = mapEvolutionInbound({
      event: "SendMessage",
      instanceId: "instance-1",
      data: {
        Info: {
          Chat: "5511888888888@s.whatsapp.net",
          Sender: "5511777777777@s.whatsapp.net",
          IsFromMe: true,
          IsGroup: false,
          ID: "sent-1",
          Type: "text",
        },
        Message: {
          conversation: "mensagem manual",
        },
      },
    });

    expect(message?.customerPhone).toBe("5511888888888");
    expect(message?.fromMe).toBe(true);
  });

  it("returns null for invalid or irrelevant payloads", () => {
    expect(mapEvolutionInbound({})).toBeNull();
    expect(mapEvolutionInbound({ event: "QRCode" })).toBeNull();
    expect(mapEvolutionInbound(null)).toBeNull();
  });
});

describe("EvolutionInboundMapper: LID e mensagem do proprio numero", () => {
  // Validacao de 2026-10-12: mensagens que a profissional mandou pelo celular
  // chegaram com Chat em LID e PushName dela; viraram tres conversas
  // "Camili Krauser" separadas da conversa ja existente com o numero.
  function payload(info: Record<string, unknown>) {
    return {
      event: "Message",
      instanceId: "instance-1",
      data: {
        Info: { IsGroup: false, ID: "id-1", Type: "text", ...info },
        Message: { conversation: "Vê dia 5" },
      },
    };
  }

  it("mensagem enviada pelo proprio numero usa o telefone de RecipientAlt e nao o nome do dono", () => {
    const message = mapEvolutionInbound(
      payload({
        Chat: "253922946117749@lid",
        Sender: "213193603465431@lid",
        IsFromMe: true,
        PushName: "Camili Krauser",
        RecipientAlt: "555596513889@s.whatsapp.net",
      }),
    );
    expect(message).toMatchObject({
      chatId: "253922946117749@lid",
      customerPhone: "555596513889",
      fromMe: true,
    });
    expect(message?.customerName).toBeUndefined();
  });

  it("mensagem recebida de contato em LID usa o telefone de SenderAlt", () => {
    const message = mapEvolutionInbound(
      payload({
        Chat: "260506979930294@lid",
        Sender: "260506979930294@lid",
        SenderAlt: "555597206854@s.whatsapp.net",
        IsFromMe: false,
        PushName: "Yasmin",
      }),
    );
    expect(message).toMatchObject({ customerPhone: "555597206854", customerName: "Yasmin" });
  });

  it("sem o telefone alternativo, continua com o LID", () => {
    const message = mapEvolutionInbound(
      payload({ Chat: "260506979930294@lid", IsFromMe: true }),
    );
    expect(message?.customerPhone).toBe("260506979930294");
  });
});
