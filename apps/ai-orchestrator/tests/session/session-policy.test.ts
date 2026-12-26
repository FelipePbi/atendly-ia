import { describe, expect, it } from "vitest";

import {
  aiEligibilityReason,
  categoryFromClassification,
  executionGuardReason,
  isSessionExpired,
  resolveCategoryScope,
  resolveEffectiveCategory,
  type SessionPolicy,
  sessionExpiresAt,
} from "../../src/modules/session/session-policy.js";

const policy: SessionPolicy = { inactivitySeconds: 86_400 };

const eligible = {
  contactIgnored: false,
  contactAiPaused: false,
  category: "COMMERCIAL" as const,
  humanHandling: false,
  aiEnabled: true,
  channelConnected: true,
};

describe("expiracao da sessao", () => {
  it("expira pela inatividade do contato, no limite configurado", () => {
    const last = new Date("2026-09-07T10:00:00.000Z");
    const expiresAt = sessionExpiresAt(last, policy);
    expect(expiresAt.toISOString()).toBe("2026-09-08T10:00:00.000Z");

    // Exatamente no instante de expiracao a sessao ainda vale.
    expect(isSessionExpired({ expiresAt, now: expiresAt })).toBe(false);
    expect(
      isSessionExpired({
        expiresAt,
        now: new Date(expiresAt.getTime() - 1),
      }),
    ).toBe(false);
    expect(
      isSessionExpired({
        expiresAt,
        now: new Date(expiresAt.getTime() + 1),
      }),
    ).toBe(true);
  });

  it("respeita a fronteira configurada, e nao um valor fixo de 24 h", () => {
    const short: SessionPolicy = { inactivitySeconds: 60 };
    const last = new Date("2026-09-07T10:00:00.000Z");
    expect(sessionExpiresAt(last, short).toISOString()).toBe(
      "2026-09-07T10:01:00.000Z",
    );
  });
});

describe("categoria vigente", () => {
  it("o override manual prevalece sobre a sugestao automatica", () => {
    expect(
      resolveEffectiveCategory({
        override: "COMMERCIAL",
        suggestion: "PERSONAL",
      }),
    ).toEqual({ category: "COMMERCIAL", source: "MANUAL" });
  });

  it("a sugestao so vale quando ninguem decidiu manualmente", () => {
    expect(
      resolveEffectiveCategory({ override: null, suggestion: "PERSONAL" }),
    ).toEqual({ category: "PERSONAL", source: "AUTOMATIC" });
  });

  it("sem override nem sugestao a conversa fica em Nao classificadas", () => {
    expect(resolveEffectiveCategory({})).toEqual({
      category: "UNCLASSIFIED",
      source: "AUTOMATIC",
    });
  });

  // Revisao de 2026-12-25: a profissional escrevia para uma cliente com
  // horario marcado depois de 24 h e a conversa saia da aba Comercial.
  it.each([null, "UNCLASSIFIED", "COMMERCIAL"] as const)(
    "cliente cadastrada fica em Comercial (sugestao %s)",
    (suggestion) => {
      expect(
        resolveEffectiveCategory({ registeredCustomer: true, suggestion }),
      ).toEqual({ category: "COMMERCIAL", source: "AUTOMATIC" });
    },
  );

  it("cliente cadastrada com assunto pessoal ou decisao manual sai de Comercial", () => {
    expect(
      resolveEffectiveCategory({
        registeredCustomer: true,
        suggestion: "PERSONAL",
      }).category,
    ).toBe("PERSONAL");
    expect(
      resolveEffectiveCategory({
        override: "UNCLASSIFIED",
        registeredCustomer: true,
      }),
    ).toEqual({ category: "UNCLASSIFIED", source: "MANUAL" });
  });

  it("traduz a classificacao tecnica do agente sem inventar Comercial", () => {
    expect(categoryFromClassification("potential_customer")).toBe("COMMERCIAL");
    expect(categoryFromClassification("existing_customer")).toBe("COMMERCIAL");
    expect(categoryFromClassification("personal_contact")).toBe("PERSONAL");
    expect(categoryFromClassification("supplier_or_partner")).toBe(
      "UNCLASSIFIED",
    );
    expect(categoryFromClassification("spam")).toBe("UNCLASSIFIED");
    expect(categoryFromClassification("unknown")).toBe("UNCLASSIFIED");
    expect(categoryFromClassification(undefined)).toBeNull();
    expect(categoryFromClassification("algo_que_o_modelo_inventou")).toBeNull();
  });
});

describe("categoria vigente com decisao da sessao (Goal115)", () => {
  it("sessao, contato e sugestao: vale a decisao da sessao", () => {
    expect(
      resolveEffectiveCategory({
        sessionOverride: "PERSONAL",
        override: "COMMERCIAL",
        suggestion: "COMMERCIAL",
      }),
    ).toEqual({ category: "PERSONAL", source: "MANUAL" });
  });

  it("sessao sem contato: a decisao da sessao vence a sugestao", () => {
    expect(
      resolveEffectiveCategory({
        sessionOverride: "PERSONAL",
        override: null,
        suggestion: "COMMERCIAL",
      }),
    ).toEqual({ category: "PERSONAL", source: "MANUAL" });
    expect(resolveEffectiveCategory({ sessionOverride: "COMMERCIAL" })).toEqual(
      { category: "COMMERCIAL", source: "MANUAL" },
    );
  });

  it("sem decisao da sessao vale a do contato, acima da sugestao", () => {
    expect(
      resolveEffectiveCategory({
        sessionOverride: null,
        override: "COMMERCIAL",
        suggestion: "PERSONAL",
      }),
    ).toEqual({ category: "COMMERCIAL", source: "MANUAL" });
  });

  it("sem decisao manual nenhuma vale a sugestao, e sem ela Nao classificadas", () => {
    expect(
      resolveEffectiveCategory({
        sessionOverride: null,
        override: null,
        suggestion: "PERSONAL",
      }),
    ).toEqual({ category: "PERSONAL", source: "AUTOMATIC" });
    expect(
      resolveEffectiveCategory({
        sessionOverride: null,
        override: null,
        suggestion: null,
      }),
    ).toEqual({ category: "UNCLASSIFIED", source: "AUTOMATIC" });
  });

  it("o escopo diz de quem e a decisao que vale", () => {
    expect(
      resolveCategoryScope({ sessionOverride: "PERSONAL", override: "COMMERCIAL" }),
    ).toBe("CONVERSATION");
    expect(resolveCategoryScope({ sessionOverride: null, override: "PERSONAL" })).toBe(
      "CONTACT",
    );
    expect(resolveCategoryScope({ sessionOverride: null, override: null })).toBeNull();
    expect(resolveCategoryScope({})).toBeNull();
  });
});

describe("elegibilidade da IA", () => {
  it("aceita a sessao comercial com tudo ligado", () => {
    expect(aiEligibilityReason(eligible)).toBeNull();
  });

  it("contato ignorado prevalece sobre qualquer outro estado", () => {
    expect(
      aiEligibilityReason({
        ...eligible,
        contactIgnored: true,
        category: "COMMERCIAL",
        aiEnabled: true,
        humanHandling: false,
      }),
    ).toBe("contact_ignored");
  });

  it("sessao pessoal desliga a IA antes de qualquer leitura de conteudo", () => {
    expect(
      aiEligibilityReason({ ...eligible, category: "PERSONAL" }),
    ).toBe("session_personal");
  });

  it("distingue canal desconectado, IA desligada, pausa e atendimento humano", () => {
    expect(
      aiEligibilityReason({ ...eligible, channelConnected: false }),
    ).toBe("channel_disconnected");
    expect(aiEligibilityReason({ ...eligible, aiEnabled: false })).toBe(
      "ai_disabled",
    );
    expect(aiEligibilityReason({ ...eligible, contactAiPaused: true })).toBe(
      "contact_ai_paused",
    );
    expect(aiEligibilityReason({ ...eligible, humanHandling: true })).toBe(
      "human_handling",
    );
  });
});

describe("guard antes de tool com efeito e antes de enviar", () => {
  it("libera quando a versao de entrada nao mudou", () => {
    expect(
      executionGuardReason({
        ...eligible,
        observedInboundVersion: 7,
        currentInboundVersion: 7,
      }),
    ).toBeNull();
  });

  it("descarta quando o contato falou de novo durante o turno", () => {
    expect(
      executionGuardReason({
        ...eligible,
        observedInboundVersion: 7,
        currentInboundVersion: 8,
      }),
    ).toBe("input_superseded");
  });

  it("a elegibilidade vem antes da versao: ignorado recusa mesmo sem mensagem nova", () => {
    expect(
      executionGuardReason({
        ...eligible,
        contactIgnored: true,
        observedInboundVersion: 7,
        currentInboundVersion: 7,
      }),
    ).toBe("contact_ignored");
  });
});
