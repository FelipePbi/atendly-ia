import { describe, expect, it } from "vitest";

import {
  maskAreaLinks,
  withInviteLink,
} from "../../src/modules/loyalty/customer-area-link.js";
import {
  inviteCodeIn,
  referrerNameIn,
  saidName,
  speaksOfReferral,
} from "../../src/modules/loyalty/referral-claim.js";
import { buildLoyaltyPrompt } from "../../src/modules/prompts/loyalty.js";
import { buildReferralPrompt } from "../../src/modules/prompts/referral.js";
import type { ConversationReferral } from "../../src/modules/scheduling-service/types.js";

/** Indique e ganhe (D-249): o que a mensagem da amiga diz, lido por código. */

describe("convite na mensagem", () => {
  it("lê o código da mensagem pronta, em qualquer caixa", () => {
    const text =
      "Oi, Studio Bella! Recebi um convite e quero marcar um horário. Convite: K7M2P9QX4T";
    expect(inviteCodeIn(text)).toBe("K7M2P9QX4T");
    expect(inviteCodeIn("convite k7m2p9qx4t")).toBe("K7M2P9QX4T");
  });
  it("palavra comum depois de 'convite' não é código", () => {
    for (const text of ["recebi um convite", "convite de aniversário", "K7M2P9QX4T"]) {
      expect(inviteCodeIn(text)).toBeNull();
    }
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
  ])("sem nome claro: %s", (text) => {
    expect(referrerNameIn(text)).toBeNull();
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

it("o convite enviado volta ao modelo como marca", () => {
  const sent = withInviteLink(
    "Aqui está: [link de indicação].",
    "https://app.x/i#K7M2P9QX4T",
  );
  expect(sent).toBe("Aqui está: https://app.x/i#K7M2P9QX4T");
  expect(maskAreaLinks(sent)).toBe("Aqui está: [link de indicacao]");
});
