import { describe, expect, it } from "vitest";

import { alignDecisionToHandoff } from "../../src/modules/assistant/assistant.service.js";
import {
  answersTooShort,
  askedService,
  asksForException,
  asksAgain,
  asksDurability,
  asksForDiscount,
  asksForHuman,
  asksIfBot,
  asksToReschedule,
  asksWhichService,
  capitalizeSentences,
  claimsOpening,
  complaintKind,
  dayOfMonthSaid,
  dropDraftWords,
  dropFarewellAfterQuestion,
  dropNeedlessServiceQuestion,
  dropPetNames,
  dropSecondConfirmation,
  dropSentencesWithAmounts,
  fixSlips,
  hoursText,
  impliesSaved,
  inventedAmounts,
  inventedQuality,
  inventedTimes,
  isClearConfirmation,
  isNotAConfirmation,
  isOffered,
  isRoutineRequest,
  isStillDeciding,
  looksLikeCustomerRequest,
  lowerServiceNames,
  mentionsTwoPeople,
  namedService,
  namesAnotherDay,
  offersTimes,
  periodSaid,
  priceText,
  promisesHuman,
  repeatsReply,
  saysOnlyTime,
  serviceMismatch,
  soundsBooked,
  spelledOut,
  statesDays,
  timeSaid,
  unknownFact,
  weekdaySaid,
  weeklyHoursText,
} from "../../src/modules/assistant/reply-review.js";

// Cada caso saiu da bateria de conversas de 2026-12-25 (qa/CONVERSAS-IA.md).
describe("o que a cliente quis dizer", () => {
  it.each([
    "ué, já marcou ou não?",
    "tá marcado já?",
    "acho que sim, mas deixa eu ver com meu marido antes",
    "vou ver e te aviso depois",
    "não",
    "não, deixa pra lá",
    "ainda não sei",
  ])("não é confirmação: %s", (reply) => {
    expect(isNotAConfirmation(reply)).toBe(true);
  });

  it.each([
    "sim",
    "pode marcar",
    "isso, pode marcar",
    "não, pode ser às 14h",
    "não vou conseguir, cancela por favor",
    "deixa marcado",
    "ok",
    "já marcou? se não, pode marcar",
    "fechado!",
    "👍",
  ])("é confirmação ou escolha: %s", (reply) => {
    expect(isNotAConfirmation(reply)).toBe(false);
  });

  it("'me passa para sexta' é remarcação, não pedido de gente", () => {
    expect(asksForHuman("me passa para sexta 10h?")).toBe(false);
    expect(asksForHuman("quero falar com a dona, não com robô")).toBe(true);
    expect(asksForHuman("me passa pra uma atendente")).toBe(true);
    expect(asksForHuman("queria falar com alguém")).toBe(true);
  });

  it("não gostar do horário não é reclamação do serviço", () => {
    expect(complaintKind("não gostei desses horários, tem mais tarde?")).toBe(
      null,
    );
    expect(complaintKind("não gostei do resultado")).toBe("complaint");
    expect(complaintKind("tenho alergia a acrilato, posso fazer?")).toBe(
      "health",
    );
    expect(complaintKind("quanto custa o teste de alergia?")).toBe(null);
  });
});

describe("pedido lido antes do modelo", () => {
  it("lê o dia que a cliente pediu, com erro de digitação", () => {
    expect(weekdaySaid("qro faze unha d jel sesta as 2 da trde")).toBe(5);
    expect(weekdaySaid("tem sábado?")).toBe(6);
    // Recusa, comparação e dois dias não apontam para um só.
    expect(weekdaySaid("sexta não posso")).toBeNull();
    expect(weekdaySaid("quinta ou sexta")).toBeNull();
    expect(weekdaySaid("a segunda opção")).toBeNull();
  });

  it("lê o dia do mês que a cliente escreveu", () => {
    // "sexta dia 22" foi marcado no dia 15, que também é sexta.
    expect(dayOfMonthSaid("quero gel sexta dia 22 às 16h")).toBe(22);
    expect(dayOfMonthSaid("pode ser 22/01")).toBe(22);
    expect(dayOfMonthSaid("dia 21 ou dia 22")).toBeNull();
    expect(dayOfMonthSaid("sexta às 16h")).toBeNull();
  });

  it("escreve por extenso o que veio abreviado, só quando muda algo", () => {
    expect(spelledOut("qro faze unha d jel sesta as 2 da trde")).toBe(
      "quero fazer unha de gel sexta as 2 da tarde",
    );
    expect(spelledOut("Quero marcar manicure amanhã")).toBe("");
  });

  it("lê o turno, sem confundir com cumprimento nem com a hora", () => {
    expect(periodSaid("quinta de manhã")).toBe("morning");
    expect(periodSaid("sexta à tarde, tem horário?")).toBe("afternoon");
    expect(periodSaid("do you have time tomorrow afternoon?")).toBe(
      "afternoon",
    );
    expect(periodSaid("boa tarde! tem horário amanhã?")).toBeNull();
    expect(periodSaid("sexta às 2 da tarde")).toBeNull();
    expect(periodSaid("tem mais tarde?")).toBeNull();
  });

  it("acusa serviço diferente do que a cliente pediu", () => {
    const catalog = ["Manicure", "Pedicure", "Pé e mão", "Esmaltação em gel"];
    expect(
      serviceMismatch(
        ["11h", "pensando bem, prefiro pé e mão", "quero manicure sexta"],
        ["Manicure"],
        catalog,
      ),
    ).toEqual(["Pé e mão"]);
    // "pé e mão" consultado junto com pedicure somava os dois valores.
    expect(
      serviceMismatch(
        ["tem pé e mão quarta?"],
        ["Pé e mão", "Pedicure"],
        catalog,
      ),
    ).toEqual(["Pé e mão"]);
    expect(
      serviceMismatch(
        ["quero unha de gel e pedicure"],
        ["Esmaltação em gel", "Pedicure"],
        catalog,
      ),
    ).toBeNull();
    // Sem nome de serviço, ou recusa, não há o que comparar.
    expect(
      serviceMismatch(["quero fazer o pé"], ["Pedicure"], catalog),
    ).toBeNull();
    expect(
      serviceMismatch(["manicure não, outra coisa"], ["Pedicure"], catalog),
    ).toBeNull();
  });

  // Evals de 2026-12-25: "unha de gel" preparada como manicure.
  it("reconhece o serviço por uma palavra que só ele tem", () => {
    const catalogo = ["Manicure", "Pedicure", "Pé e mão", "Esmaltação em gel"];
    expect(
      serviceMismatch(["quero fazer unha de gel"], ["Manicure"], catalogo),
    ).toEqual(["Esmaltação em gel"]);
    expect(
      serviceMismatch(
        ["quero fazer unha de gel"],
        ["Esmaltação em gel"],
        catalogo,
      ),
    ).toBeNull();
    // "fazer a mão" é manicure, embora "mão" só esteja em "Pé e mão".
    expect(
      serviceMismatch(["quero fazer a mão"], ["Manicure"], catalogo),
    ).toBeNull();
    // Só a última mensagem conta: ela pode ter mudado de ideia.
    expect(
      serviceMismatch(
        ["melhor o simples mesmo", "quero unha de gel"],
        ["Manicure"],
        catalogo,
      ),
    ).toBeNull();
  });

  it("lê o serviço perguntado e confere se o negócio faz", () => {
    expect(askedService("vcs fazem corte de cabelo masculino?")).toBe(
      "corte de cabelo masculino",
    );
    expect(askedService("e cílios?")).toBe("cilios");
    expect(askedService("e amanhã?")).toBeNull();
    // 2026-12-27: "faz fiado?" recebia a lista de serviços.
    expect(askedService("voce faz fiado?")).toBeNull();
    expect(askedService("vcs fazem parcelado?")).toBeNull();
    expect(asksForException("só consigo depois do horário")).toBe(true);
    expect(asksForException("dá pra pagar só no fim do mês?")).toBe(true);
    expect(asksForException("tem horário depois das 15h?")).toBe(false);
    expect(askedService("vcs dão nota fiscal?")).toBeNull();
    const facts = ["Manicure", "Esmaltação em gel", "Unhas"];
    expect(isOffered("cilios", facts)).toBe(false);
    expect(isOffered("unha de gel", facts)).toBe(true);
  });

  it("quer repetir o que já fez", () => {
    expect(asksAgain("oi! quero marcar de novo pra essa semana")).toBe(true);
    expect(asksAgain("quero marcar manicure")).toBe(false);
  });

  it("lê o sim, com abreviação, e não confunde pergunta com sim", () => {
    expect(isClearConfirmation("iso msm pd marca")).toBe(true);
    expect(isClearConfirmation("sim\npode marcar\nobrigada!!")).toBe(true);
    expect(isClearConfirmation("aceita pix?")).toBe(false);
    expect(saysOnlyTime("10h", "10:00")).toBe(true);
    expect(saysOnlyTime("às 10h30", "10:00")).toBe(false);
  });

  it("reconhece atendimento para duas pessoas", () => {
    expect(
      mentionsTwoPeople(
        "quero marcar manicure pra mim e pra minha filha juntas",
      ),
    ).toBe(true);
    expect(mentionsTwoPeople("quero marcar manicure e pedicure")).toBe(false);
  });

  it("pergunta se é robô tem resposta própria; com pedido junto, não", () => {
    expect(asksIfBot("é uma pessoa ou robô que tá falando?")).toBe(true);
    expect(asksIfBot("oi, é robô? queria saber o preço do pé e mão")).toBe(
      false,
    );
  });

  it("desconto é pedido de preço menor, não procura por outro serviço", () => {
    expect(
      asksForDiscount(
        "Consegue fazer a esmaltação em gel por 60? no outro salão é esse preço",
      ),
    ).toBe(true);
    expect(asksForDiscount("rola um descontinho?")).toBe(true);
    expect(asksForDiscount("tem algum serviço mais barato?")).toBe(false);
    expect(asksForDiscount("consegue fazer por 40 min?")).toBe(false);
  });

  it("durabilidade não é duração do atendimento", () => {
    expect(
      asksDurability("quanto tempo dura a esmaltação em gel na unha?"),
    ).toBe(true);
    expect(asksDurability("quanto tempo dura o atendimento?")).toBe(false);
  });

  it("não cala a IA para quem é cliente", () => {
    expect(
      looksLikeCustomerRequest("vcs fazem corte de cabelo masculino?"),
    ).toBe(true);
    expect(looksLikeCustomerRequest("vcs dão nota fiscal?")).toBe(true);
    expect(
      looksLikeCustomerRequest("oiii sumida, vamos marcar um churrasco"),
    ).toBe(false);
    expect(looksLikeCustomerRequest("filha, vc vem jantar aqui domingo?")).toBe(
      false,
    );
  });

  it("mudar de dia é remarcação", () => {
    expect(asksToReschedule("ai, dá pra passar pra sexta de manhã?")).toBe(
      true,
    );
    expect(asksToReschedule("quero marcar manicure")).toBe(false);
  });
});

describe("o que a IA escreveu", () => {
  it("reconhece a promessa de chamar uma pessoa", () => {
    expect(promisesHuman("Vou chamar a profissional pra te responder")).toBe(
      true,
    );
    expect(promisesHuman("Vou verificar com a profissional e te aviso")).toBe(
      true,
    );
    expect(
      promisesHuman("A profissional explica certinho no atendimento"),
    ).toBe(false);
    expect(promisesHuman("A profissional confirma o valor com você")).toBe(
      false,
    );
  });

  it("promessa sem registro vira atendimento humano de verdade", () => {
    expect(
      alignDecisionToHandoff(
        {
          action: "send_message",
          messages: ["Vou chamar a profissional pra ver isso com você."],
        } as never,
        null,
      ),
    ).toMatchObject({
      action: "handoff_human",
      messages: ["Vou chamar a profissional pra ver isso com você."],
    });
  });

  it("profissional chamada: a cliente é avisada, sem nova oferta", () => {
    expect(
      alignDecisionToHandoff(
        {
          action: "send_message",
          messages: ["Quer que eu veja um horário?"],
        } as never,
        "human_requested",
      ).messages?.[0],
    ).toContain("Vou chamar a profissional");
  });

  it("reclamação recebe o aviso mesmo quando o modelo decide se calar", () => {
    expect(
      alignDecisionToHandoff(
        {
          action: "pause_ai",
          messages: [],
          classification: "personal_contact",
        } as never,
        "complaint_or_sensitive",
      ),
    ).toMatchObject({
      action: "handoff_human",
      classification: "potential_customer",
      messages: [expect.stringContaining("Sinto muito")],
    });
  });

  it("assunto pessoal registrado pela tool continua em silêncio", () => {
    expect(
      alignDecisionToHandoff(
        { action: "send_message", messages: ["Que legal!"] } as never,
        "personal_contact",
      ),
    ).toMatchObject({ action: "pause_ai", messages: undefined });
  });

  it("não se despede na mesma mensagem em que pergunta se pode marcar", () => {
    expect(
      dropFarewellAfterQuestion(
        "Posso marcar pedicure na quarta (20/01) às 9h? Te vejo quarta, obrigada, tenha um ótimo dia",
      ),
    ).toBe("Posso marcar pedicure na quarta (20/01) às 9h?");
    const farewell = "Prontinho! Te vejo quarta, obrigada, tenha um ótimo dia";
    expect(dropFarewellAfterQuestion(farewell)).toBe(farewell);
  });

  it("acusa valor que não veio do catálogo nem do negócio", () => {
    const catalog = [
      '{"services":[{"name":"Manicure","price":35},{"name":"Pedicure","price":45}]}',
    ];
    expect(inventedAmounts("O spa custa R$ 60.", catalog)).toEqual([60]);
    expect(inventedAmounts("O spa custa R$ 0.", catalog)).toEqual([0]);
    expect(
      inventedAmounts("Manicure R$ 35 e pedicure R$ 45,00", catalog),
    ).toEqual([]);
    // A soma dos serviços pedidos é verdadeira.
    expect(inventedAmounts("As duas ficam R$ 80", catalog)).toEqual([]);
    expect(
      dropSentencesWithAmounts("O spa custa R$ 60. Leva 45 minutos.", [60]),
    ).toBe("Leva 45 minutos.");
  });

  // Revisão de 2026-12-25: a IA recebia "R$ 1234,56". O ponto do milhar não
  // pode tirar o valor das provas de preço.
  it("valor de mil ou mais sai com ponto e continua valendo como prova", () => {
    const said = priceText({ priceType: "FIXED", price: 1234.56 });
    expect(said).toBe("R$ 1.234,56");
    expect(priceText({ priceType: "STARTING_AT", price: 1200 })).toBe(
      "a partir de R$ 1.200",
    );
    expect(inventedAmounts(`Fica ${said}`, ['{"price":1234.56}'])).toEqual([]);
    expect(inventedAmounts(`Fica ${said}`, [`"priceText":"${said}"`])).toEqual(
      [],
    );
    expect(inventedAmounts("Fica R$ 1.300", [`"priceText":"${said}"`])).toEqual(
      [1300],
    );
  });

  it("diz como falar do valor, inclusive quando não há valor", () => {
    expect(priceText({ priceType: "FIXED", price: 35 })).toBe("R$ 35");
    expect(priceText({ priceType: "FIXED", price: 35.5 })).toBe("R$ 35,50");
    expect(priceText({ priceType: "STARTING_AT", price: 180 })).toBe(
      "a partir de R$ 180",
    );
    expect(
      priceText({
        name: "Spa dos pés",
        priceType: "NOT_INFORMED",
        price: null,
      }),
    ).toContain("O valor de Spa dos pés a profissional confirma com você");
    expect(priceText({ priceType: "ON_REQUEST", price: null })).toContain(
      "sob consulta",
    );
  });

  it("acusa hora que não veio da agenda", () => {
    // De madrugada, com a consulta recusada, a IA inventou os horários.
    expect(
      inventedTimes(
        "Para amanhã à tarde, tenho manicure às 14h10, 15h ou 16h10.",
        ['{"startTime":"15:00"}'],
      ),
    ).toEqual(["14h10", "16h10"]);
    expect(
      inventedTimes("Às 20h não dá, atendemos das 9h às 18h. Leva 1h30.", [
        "manicure quinta às 20h?",
        "terça a sexta das 9h às 18h",
      ]),
    ).toEqual([]);
    expect(
      inventedTimes("Posso marcar às 14h?", ["sexta as 2 da tarde"]),
    ).toEqual([]);
  });

  it("acusa regra e qualidade que ninguém informou", () => {
    const facts = ["Formas de pagamento: Pix e cartão de crédito em até 3x."];
    const ask = "vcs dão nota fiscal?";
    expect(unknownFact(ask, "Não emitimos nota fiscal por aqui.", facts)).toBe(
      "nota fiscal",
    );
    expect(
      unknownFact(
        ask,
        "Não tenho essa informação, a profissional confirma.",
        facts,
      ),
    ).toBeNull();
    expect(unknownFact("aceita pix?", "Aceitamos sim!", facts)).toBeNull();
    expect(
      inventedQuality("Faça o gel se quiser mais durabilidade.", facts),
    ).toBe(true);
    expect(inventedQuality("O gel custa R$ 80.", facts)).toBe(false);
  });

  it("não diz reservado antes de gravar", () => {
    expect(soundsBooked("Manicure às 11h ficou reservado por enquanto.")).toBe(
      true,
    );
    expect(soundsBooked("Ainda não está marcado.")).toBe(false);
  });

  it("não fala de rascunho com a cliente nem repete a mesma mensagem", () => {
    expect(
      dropDraftWords(
        "Ainda não, ficou só preparado por enquanto. Posso confirmar?",
      ),
    ).toBe("Ainda não está marcado. Posso confirmar?");
    const message =
      "Sábado às 14h30 não dá, porque atendemos até as 14h. Qual fica melhor?";
    expect(repeatsReply(message, message)).toBe(true);
    expect(repeatsReply(message, "Sábado às 14h30 não dá.")).toBe(false);
  });

  it("não pergunta o que a cliente já disse", () => {
    const names = ["Manicure", "Pedicure", "Pé e mão", "Nail art"];
    expect(namedService("oi quero marcar manicure", names)).toBe("Manicure");
    expect(namedService("quero pé e mão", names)).toBe("Pé e mão");
    expect(
      asksWhichService(
        "Fazemos manicure, pedicure e nail art. Qual você quer?",
        names,
      ),
    ).toBe(true);
    expect(
      dropNeedlessServiceQuestion(
        "Seria pra manicure, certo? Na quarta (20/01) tenho às 9h ou 11h.",
        "tem manicure quarta?",
      ),
    ).toBe("Na quarta (20/01) tenho às 9h ou 11h.");
    // Serviço deduzido continua com a pergunta.
    const guess = "Seria pra manicure, certo? Tenho às 9h.";
    expect(dropNeedlessServiceQuestion(guess, "quero fazer a unha")).toBe(
      guess,
    );
  });

  // Rodada 13: a cliente voltou dois dias depois e a IA repetiu os horários
  // antigos. A lista depois da vírgula não era lida como oferta.
  it("percebe quando a resposta dá por feito sem dizer remarcado", () => {
    for (const text of [
      "Perfeito, sua manicure passou para sexta (22/01) às 10h.",
      "Perfeito, então ficou sexta (22/01) às 10h.",
      "Te vejo sexta, obrigada",
    ]) {
      expect(impliesSaved(text)).toBe(true);
    }
    for (const text of [
      "Posso passar sua manicure para sexta (22/01) às 10h?",
      "Na sexta (22/01) tenho às 10h ou 11h.",
      "Qualquer coisa é só me chamar.",
    ]) {
      expect(impliesSaved(text)).toBe(false);
    }
  });

  it("reconhece pedido de rotina, que não vai para a profissional", () => {
    for (const text of [
      "desculpa, vou ter que cancelar",
      "oi, preciso cancelar meu horário de amanhã",
      "me passa para sexta 10h?",
      "quero marcar de novo pra essa semana",
      "quanto custa a manicure?",
    ]) {
      expect(isRoutineRequest(text)).toBe(true);
    }
    for (const text of [
      "quero falar com a dona",
      "quero cancelar e quero meu dinheiro de volta, não gostei do serviço",
      "tem desconto?",
      "ah vai, só dessa vez, é rapidinho",
    ]) {
      expect(isRoutineRequest(text)).toBe(false);
    }
  });

  it("'ainda tem sim' pede consulta à agenda", () => {
    expect(claimsOpening("Ainda tem sim, você quer para amanhã?")).toBe(true);
    expect(claimsOpening("Na sexta (15/01) tenho às 9h.")).toBe(false);
  });

  it("percebe um sim seco quando o negócio informou mais", () => {
    const facts = ["Cartão de crédito em até 3x sem juros. Aceitamos Pix."];
    expect(answersTooShort("parcela no cartão?", "Sim 😊", facts)).toBe(
      "cartão",
    );
    expect(
      answersTooShort("parcela no cartão?", "Sim, em até 3x sem juros", facts),
    ).toBeNull();
    expect(answersTooShort("dão nota fiscal?", "Sim", facts)).toBeNull();
    expect(answersTooShort("pode ser sexta?", "Pode sim", facts)).toBeNull();
  });

  // Rodada 17: os horários de quarta viraram os de quinta, sem consulta.
  it("percebe quando a oferta mudou de dia", () => {
    const previous =
      "Na terça (12/01) tenho às 10h, 13h30 ou 17h. Na quarta (13/01), às 9h ou 13h.";
    expect(
      namesAnotherDay("Na quinta (14/01) tenho às 9h ou 13h.", previous),
    ).toBe(true);
    expect(
      namesAnotherDay("Amanhã, quarta (13/01), tenho às 9h ou 13h.", previous),
    ).toBe(false);
    expect(namesAnotherDay("Qual prefere, 9h ou 13h?", previous)).toBe(false);
  });

  it("lê a única hora que a cliente pediu", () => {
    expect(timeSaid("me passa para sexta 10h?")).toBe("10:00");
    expect(timeSaid("marca dia 21, 15h")).toBe("15:00");
    expect(timeSaid("sexta às 3 da tarde")).toBe("15:00");
    expect(timeSaid("pode ser 11h30 então")).toBe("11:30");
    expect(timeSaid("às 14:30")).toBe("14:30");
    for (const text of [
      "depois das 10h",
      "10h ou 11h",
      "não às 10h",
      "tem dia 20 de manhã?",
      "entre 9h e 11h",
      "sim",
    ]) {
      expect(timeSaid(text)).toBeNull();
    }
  });

  // Rodada 15: "deixa eu ver com meu marido" e "deixa pra lá" chamaram a
  // profissional para quem só queria pensar.
  it("sabe quando a cliente ainda está decidindo", () => {
    for (const text of [
      "acho que sim, mas deixa eu ver com meu marido antes",
      "não, deixa pra lá",
      "vou pensar e te aviso",
      "agora não, obrigada",
      "depois eu te chamo",
    ]) {
      expect(isStillDeciding(text)).toBe(true);
    }
    for (const text of [
      "deixa eu falar com a dona",
      "sim, pode marcar",
      "não gostei desses horários, tem mais tarde?",
      "quero ver os horários de sexta",
    ]) {
      expect(isStillDeciding(text)).toBe(false);
    }
  });

  it("conserta os tropeços de escrita que o modelo soltou", () => {
    expect(fixSlips("Tues a sexta, das 9h às 18h")).toBe(
      "Terça a sexta, das 9h às 18h",
    );
    expect(fixSlips("A promoção de Black Friday vai até sexta.")).toBe(
      "A promoção de Black Friday vai até sexta.",
    );
    expect(fixSlips("aos sábado das 9h às 14h")).toBe(
      "aos sábados das 9h às 14h",
    );
    expect(fixSlips("aos sábados das 9h")).toBe("aos sábados das 9h");
    expect(fixSlips("Cancelado 😊\nTeve um ótimo dia")).toBe(
      "Cancelado 😊\nTenha um ótimo dia",
    );
    expect(fixSlips("Posso marcar sua pé e mão?")).toBe(
      "Posso marcar seu pé e mão?",
    );
    expect(
      fixSlips(
        "Seria pra manicure, certo? Tenho a manhã, a tarde ou a noite desta semana.",
      ),
    ).toBe(
      "Seria pra manicure, certo? Tem algum dia ou horário que fica melhor pra você?",
    );
    expect(fixSlips("Tenho às 9h ou 11h na sexta.")).toBe(
      "Tenho às 9h ou 11h na sexta.",
    );
  });

  it("nome de serviço no meio da frase vai em minúscula", () => {
    const names = ["Esmaltação em gel", "SPA dos pés"];
    expect(
      lowerServiceNames("Posso marcar Esmaltação em gel na sexta?", names),
    ).toBe("Posso marcar esmaltação em gel na sexta?");
    expect(
      lowerServiceNames("Tá marcado: Esmaltação em gel, sexta", names),
    ).toBe("Tá marcado: Esmaltação em gel, sexta");
    expect(lowerServiceNames("O valor do SPA dos pés", names)).toBe(
      "O valor do SPA dos pés",
    );
  });

  it("lê prazo em dias ou semanas", () => {
    for (const text of [
      "A esmaltação em gel dura cerca de 2 a 3 semanas, e a profissional explica.",
      "dura 15 dias",
      "fica umas duas semanas",
      "de 2-3 semanas",
    ]) {
      expect(statesDays(text)).toBe(true);
    }
    expect(statesDays("Isso a profissional explica no atendimento.")).toBe(
      false,
    );
    expect(statesDays("O atendimento leva 1h30.")).toBe(false);
  });

  it("lê todos os horários de uma lista", () => {
    const reply =
      "Sim, ainda tenho pra pé e mão amanhã. Quer qual horário, 9h, 13h ou 16h30?";
    expect(offersTimes(reply)).toBe(true);
    expect(inventedTimes(reply, ["9h"])).toEqual(["13h", "16h30"]);
  });

  it("não fica esperando em voz alta depois de perguntar", () => {
    expect(
      dropSecondConfirmation(
        "Posso marcar pedicure na quarta (20/01) às 9h?\n\nFico no aguardo do seu sim para confirmar.",
      ),
    ).toBe("Posso marcar pedicure na quarta (20/01) às 9h?");
    expect(dropSecondConfirmation("Fico no aguardo.")).toBe("Fico no aguardo.");
  });

  it("pergunta uma vez só, sem apelido e com maiúscula depois do ponto", () => {
    expect(
      dropSecondConfirmation(
        "Posso marcar manicure na quinta (28/01) às 17h? O valor é R$ 35. Posso confirmar?",
      ),
    ).toBe("Posso marcar manicure na quinta (28/01) às 17h? O valor é R$ 35.");
    expect(dropPetNames("De nada, querida 😊")).toBe("De nada 😊");
    expect(dropPetNames("Amiga, claro! Tenho às 9h.")).toBe(
      "claro! Tenho às 9h.",
    );
    expect(capitalizeSentences("É só me chamar. tenha um ótimo dia")).toBe(
      "É só me chamar. Tenha um ótimo dia",
    );
  });

  it("escreve a faixa de atendimento", () => {
    expect(
      weeklyHoursText([
        ...[2, 3, 4, 5].map((dayOfWeek) => ({
          dayOfWeek,
          startTime: "09:00",
          endTime: "18:00",
        })),
        { dayOfWeek: 6, startTime: "09:00", endTime: "14:00" },
      ]),
    ).toBe(
      "terça a sexta das 9h às 18h; sábado das 9h às 14h; nao atende segunda e domingo",
    );
    expect(
      hoursText([
        { startTime: "09:00", endTime: "12:00" },
        { startTime: "13:30", endTime: "18:00" },
      ]),
    ).toBe("das 9h às 12h e das 13h30 às 18h");
  });
});
