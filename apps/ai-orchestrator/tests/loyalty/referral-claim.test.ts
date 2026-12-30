import { describe, expect, it } from "vitest";

import {
  maskAreaLinks,
  withInviteLink,
} from "../../src/modules/loyalty/customer-area-link.js";
import {
  inviteCodeIn,
  referrerNameIn,
  saidName,
  saysReferred,
  shareCodesIn,
  speaksOfCode,
  speaksOfReferral,
} from "../../src/modules/loyalty/referral-claim.js";
import { buildLoyaltyPrompt } from "../../src/modules/prompts/loyalty.js";
import { buildReferralPrompt } from "../../src/modules/prompts/referral.js";
import type { ConversationReferral } from "../../src/modules/scheduling-service/types.js";

/** Indique e ganhe (D-249): o que a mensagem da amiga diz, lido por código. */

describe("convite na mensagem", () => {
  it("lê o código da mensagem pronta, em qualquer caixa", () => {
    const text =
      "Oi, Studio Bella! Ganhei um presente e quero marcar um horário. Presente: K7M2P9QX4T";
    expect(inviteCodeIn(text)).toBe("K7M2P9QX4T");
    // A palavra de antes de 2026-12-30 ainda está em conversa já aberta.
    expect(inviteCodeIn("Recebi um convite. Convite: K7M2P9QX4T")).toBe("K7M2P9QX4T");
    expect(inviteCodeIn("convite k7m2p9qx4t")).toBe("K7M2P9QX4T");
  });
  it("palavra comum depois de 'convite' ou 'presente' não é código", () => {
    for (const text of ["recebi um convite", "convite de aniversário", "um presente surpreende", "K7M2P9QX4T"]) {
      expect(inviteCodeIn(text)).toBeNull();
    }
  });
});

describe("código pessoal na mensagem", () => {
  it.each([
    ["meu código é MARIA4821", ["MARIA4821", "4821"].slice(0, 1)],
    ["maria 4821", ["MARIA4821", "4821"]],
    ["o codigo é Conceição-4821", ["CONCEICAO4821"]],
    ["4821", ["4821"]],
    ["é 4821, obrigada", ["4821"]],
  ])("%s", (text, codes) => {
    expect(shareCodesIn(text)).toEqual(codes);
  });
  it.each([
    "quero marcar dia 02/01/2027",
    "em janeiro de 2027 posso",
    "meu número é 11987654821",
    "às 14:30",
  ])("data, telefone e hora não viram código: %s", (text) => {
    expect(shareCodesIn(text).filter((code) => /[A-Z]/u.test(code))).toEqual([]);
  });
  it("sabe quando ela falou de código", () => {
    expect([speaksOfCode("tenho o código"), speaksOfCode("codificar")]).toEqual([
      true,
      false,
    ]);
  });
});

describe("nome de quem indicou", () => {
  it.each([
    ["oi, a Maria me indicou você", "Maria"],
    ["oi a maria me indicou", "maria"],
    ["Oi! Foi a Maria Silva que me indicou", "Maria Silva"],
    ["minha amiga Joana me recomendou o studio", "Joana"],
    ["fui indicada pela Maria", "Maria"],
    ["Fui indicada pela minha prima Ana Paula, quero marcar", "Ana Paula"],
    ["vim por indicação da carla e quero marcar unha", "carla"],
    ["quem me indicou foi a Bia", "Bia"],
    // O modelo perguntou "quem é a Maria?" e não o código (2026-12-29).
    ["oi, vim pela Maria, ela me indicou", "Maria"],
    ["quem me passou o contato foi a dona Lúcia", "Lúcia"],
  ])("%s", (text, name) => {
    expect(referrerNameIn(text)).toBe(name);
  });

  // Nome inventado viraria uma pergunta sem sentido para a profissional.
  it.each([
    "uma amiga me indicou",
    "você me indicou a hidratação da outra vez",
    "a médica me indicou fazer",
    "vi no instagram, me indicaram",
    "fui indicada por uma amiga",
    "qual a sua indicação de tratamento?",
    "a Maria quer marcar um horário",
    "vim por indicação do google",
    "a Maria não me indicou",
    "vim pela manhã e me indicaram voltar",
  ])("sem nome claro: %s", (text) => {
    expect(referrerNameIn(text)).toBeNull();
  });

  it("sabe que ela veio por alguém, mesmo sem nome", () => {
    for (const text of ["uma amiga me indicou", "vim por indicação", "fui indicada"]) {
      expect([text, saysReferred(text)]).toEqual([text, true]);
    }
    for (const text of ["você me indicou a hidratação", "quero marcar", "a médica me indicou"]) {
      expect([text, saysReferred(text)]).toEqual([text, false]);
    }
  });

  it("o nome que o modelo manda precisa estar no que ela escreveu", () => {
    const text = "quem falou de vocês foi a Márcia, minha amiga";
    expect([speaksOfReferral(text), saidName(text, "marcia")]).toEqual([true, true]);
    expect(saidName(text, "Maria")).toBe(false);
    expect(saidName(text, "amiga")).toBe(false);
    expect(speaksOfReferral("a Márcia quer marcar")).toBe(false);
  });
});

const referral = (
  extra: Partial<ConversationReferral> = {},
): ConversationReferral => ({
  friendOffer: "Desconto de R$ 20",
  friendKind: "DISCOUNT",
  referrerOffer: "Hidratação grátis",
  status: "NONE",
  inviterId: null,
  reward: null,
  ...extra,
});

describe("seção do prompt", () => {
  const lines = (extra?: Partial<ConversationReferral>) =>
    buildReferralPrompt(referral(extra)).join("\n");

  it("negócio sem indicação não ganha linha nenhuma", () => {
    expect(buildReferralPrompt(null)).toEqual([]);
  });
  it("amiga confirmada: oferta já na primeira visita, sem citar quem indicou", () => {
    const text = lines({ status: "CONFIRMED" });
    expect(text).toContain("ja na primeira visita");
    expect(text).toContain("Voce nao sabe quem indicou");
    expect(text).not.toContain("use_loyalty_reward");
    expect(lines({ status: "CONFIRMED", friendKind: "STAMPS" })).toContain(
      "depois da primeira visita",
    );
  });
  it("à espera da profissional: não promete nem confirma que é cliente", () => {
    const text = lines({ status: "PENDING" });
    expect(text).toContain("Nao prometa o beneficio");
    expect(text).toContain("pergunte uma vez se ela tem o codigo");
    expect(text).toContain("nao diga se a pessoa citada e cliente");
  });
  it("só quem é cliente recebe o convite", () => {
    expect(lines({ inviterId: "c1" })).toContain("[link de indicacao]");
    expect(lines()).not.toContain("[link de indicacao]");
  });
  // Sem cartão, "o próximo começa na próxima visita" prometia selo que não há.
  it("prêmio de indicação com o cartão desligado não fala de selo", () => {
    const text = buildLoyaltyPrompt([
      {
        customerId: "c1",
        customerName: "Ana",
        participates: true,
        cardEnabled: false,
        card: null,
        rewards: [
          {
            id: "r1",
            name: "Desconto de R$ 20",
            kind: "DISCOUNT",
            origin: "REFERRAL",
            serviceId: null,
            amount: 20,
            expiresOn: "2027-03-01",
            reservedFor: null,
          },
        ],
      },
    ]).join("\n");
    expect(text).toContain("Premio liberado por indicacao: Desconto de R$ 20");
    expect(text).not.toMatch(/proximo comeca|link do cartao|CARTAO FIDELIDADE/u);
  });
});

// Só com a indicação ligada (D-250), a seção de prêmios abria vazia.
it("conta sem cartão e sem prêmio: só a regra de sair", () => {
  const lines = buildLoyaltyPrompt([
    {
      customerId: "c1",
      customerName: "Ana",
      participates: true,
      cardEnabled: false,
      card: null,
      rewards: [],
    },
  ]);
  expect(lines).toHaveLength(1);
  expect(lines[0]).toContain("set_loyalty_participation");
  expect(lines[0]).not.toMatch(/selo|premio/u);
});

it("o convite enviado volta ao modelo como marca", () => {
  const sent = withInviteLink(
    "Aqui está: [link de indicação].",
    { shareCode: "MARIA4821", url: "https://app.x/i/K7M2P9QX4T" },
  );
  expect(sent).toBe(
    "Aqui está: https://app.x/i/K7M2P9QX4T (ou ela diz o código MARIA4821)",
  );
  expect(maskAreaLinks(sent)).not.toContain("K7M2P9QX4T");
});
