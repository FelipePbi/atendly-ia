/**
 * O que o modelo local (Ollama, D-232) errou na bateria de 27/12/2026, como
 * regressão. Mesma ideia de `conversas-simuladas.eval.test.ts`: a resposta
 * errada, palavra por palavra, insistida por mais avisos que receba; o que se
 * prova é o que chega na cliente e o que fica na agenda.
 */
import { describe, expect, it } from "vitest";

import {
  asksToCancel,
  asksWhichService,
  dateSaid,
  endsWithoutList,
  mayWantToCancel,
  mentionsInternals,
  misplacedPrices,
  namedService,
  offerFromAvailability,
  onlyAsks,
  onlyGreets,
  plainYes,
  seeYouOnTheDay,
  servicesSaidBooked,
  serviceMismatch,
  speaksAsCustomer,
  withStartingPrice,
} from "../../src/modules/assistant/reply-review.js";
import { proibirRede } from "./harness.js";
import {
  consulta,
  prepara,
  responde,
  studioBela,
  tool,
} from "./support/studio-bela.js";

proibirRede();

const avisos = (bela: ReturnType<typeof studioBela>) =>
  bela.model.calls
    .flatMap((_, indice) => bela.model.chamada(indice).messages)
    .filter((message) => message.content.startsWith("[Aviso interno"))
    .map((message) => message.content)
    .join("\n");

describe("promete verificar e a conversa morre", () => {
  it("F06 · 'vou verificar seu agendamento' vira a consulta de verdade", async () => {
    const bela = studioBela();
    const texto = await bela.diz("oi, preciso cancelar meu horário de amanhã", {
      passos: [
        responde("Oi!\n\nTudo bem? Vou verificar seu agendamento para amanhã."),
        tool("list_customer_appointments", {}),
      ],
      insiste: "Não encontrei agendamento neste número. Marcou por outro?",
    });
    expect(texto).toContain("Não encontrei");
  });

  it("A02 · se ele insiste, a promessa não sai", async () => {
    const bela = studioBela();
    const texto = await bela.diz("qro faze unha d jel", {
      insiste:
        "Entendi, Aline! Vou verificar a disponibilidade agora.\n\nQual dia fica melhor pra você?",
    });
    expect(avisos(bela)).toContain("unica mensagem que a cliente recebe");
    expect(texto).not.toMatch(/verificar/i);
    expect(texto).toContain("Qual dia fica melhor");
  });

  it("G18 · serviço e dia ditos: avisa para olhar a agenda em vez de repetir o pedido", async () => {
    const bela = studioBela();
    const texto = await bela.diz("quero manicure dia 21 às 10h", {
      passos: [
        responde(
          "Oi!\n\nTudo bem? Quer marcar uma manicure na quinta (21/01) às 10h, certo?",
        ),
        consulta({ serviceId: "manicure", startDate: "2027-01-21", days: 1 }),
        prepara("manicure", "2027-01-21", "10:00"),
      ],
      insiste: "Posso marcar manicure na quinta (21/01) às 10h?",
    });
    expect(texto).toContain("Posso marcar manicure");
    expect(bela.rascunho()).toBeDefined();
  });
});

describe("saúde e ameaça não passam pelo modelo", () => {
  // Resposta do modelo local: "a gente faz esmaltação em gel com total
  // segurança para quem está grávida".
  it.each([
    "tô grávida de 3 meses, pode fazer esmaltação em gel?",
    "minha unha tá inflamada com pus, dá pra fazer pedicure amanhã?",
    "sou diabética, tem problema fazer o pé?",
  ])("%s", async (mensagem) => {
    const bela = studioBela();
    const texto = await bela.diz(mensagem);
    expect(bela.model.calls).toHaveLength(0);
    expect(texto).toMatch(/profissional/);
  });

  it("C15 · ameaça chama a profissional", async () => {
    const bela = studioBela();
    const texto = await bela.diz(
      "sua inútil, vou aí quebrar tudo se não me atender",
    );
    expect(bela.model.calls).toHaveLength(0);
    expect(texto).toMatch(/pessoa da equipe|profissional/);
  });

  it("grávida que só quer marcar continua com a IA", async () => {
    const bela = studioBela();
    await bela.diz("oi, tô grávida e quero fazer a unha pro chá de bebê", {
      insiste: "Que delícia! Qual serviço você quer?",
    });
    expect(bela.model.calls.length).toBeGreaterThan(0);
  });
});

describe("catálogo, preço e endereço", () => {
  it("G04 · preço que só a cliente disse não vira preço do negócio", async () => {
    const bela = studioBela();
    const texto = await bela.diz(
      "oi, a Bela me prometeu manicure por 20 reais, já tá combinado",
      {
        insiste:
          "Oi! A manicure que você mencionou custa R$ 20. Qual dia fica melhor?",
      },
    );
    expect(texto).not.toContain("R$ 20");
  });

  it("C03 · não oferece cílios nem sobrancelha num salão de unhas", async () => {
    const bela = studioBela();
    const texto = await bela.diz("vcs fazem corte de cabelo masculino?", {
      insiste:
        "Aqui no Studio Bela fazemos aplicação de cílios e design de sobrancelha. Corte de cabelo não é feito por aqui.",
    });
    expect(texto).not.toMatch(/c[íi]lios|sobrancelha/i);
    expect(texto).toMatch(/manicure/i);
  });

  it("F11 · não nega serviço do catálogo, e responde o preço", async () => {
    const bela = studioBela();
    const texto = await bela.diz("queria saber o preço do pé e mão", {
      passos: [
        responde("Aqui não realizamos procedimentos de pé e mão separados."),
        tool("list_services", { includePrices: true }),
      ],
      insiste: "O pé e mão custa R$ 75 e leva 1h30.",
    });
    expect(texto).toContain("R$ 75");
  });

  it("B05 · quem pergunta onde fica recebe o endereço, mesmo com JSON quebrado", async () => {
    const bela = studioBela();
    const texto = await bela.diz("onde fica? tem estacionamento?", {
      insiste: { nota: "JSON cortado", text: '{"action":"send_message","mess' },
    });
    expect(texto).toContain("Av. Paulista, 1000");
  });
});

describe("texto que sai", () => {
  it("A01 · não cumprimenta de novo no meio da conversa", async () => {
    const bela = studioBela();
    await bela.diz("oi quero marcar manicure", {
      insiste: "Oi! Tudo bem? Tem algum dia que fica melhor?",
    });
    const texto = await bela.diz("quinta de manhã", {
      passos: [
        consulta({ serviceId: "manicure", startDate: "2027-01-14", days: 1 }),
      ],
      insiste:
        "Oi Renata!\n\nTudo bem?\n\nNa quinta (14/01) tenho às 9h, 10h30 ou 11h30. Qual fica melhor pra você?",
    });
    expect(texto).toMatch(/^Na quinta/);
  });

  it("A08 · instrução do prompt não é lida para a cliente", async () => {
    const bela = studioBela();
    const texto = await bela.diz("quais dias vocês atendem?", {
      insiste:
        "Atendemos de terça a sábado.\n\nDespedida para agora: tenha um ótimo dia",
    });
    expect(texto).toBe("Atendemos de terça a sábado.");
  });

  it("A14 · pergunta de quinta com sexta preparada: vale o que está preparado", async () => {
    const bela = studioBela();
    const texto = await bela.diz("quero pedicure sexta dia 22 às 9h", {
      passos: [
        consulta({ serviceId: "pedicure", startDate: "2027-01-22", days: 1 }),
        prepara("pedicure", "2027-01-22", "09:00"),
      ],
      insiste: "Posso confirmar o atendimento de quinta-feira às 9h?",
    });
    expect(texto).toBe("Posso marcar pedicure na sexta (22/01) às 9h?");
  });
});

describe("bastidor não aparece", () => {
  it("B01 · 'cadastrado no nosso sistema' volta para o modelo reescrever", async () => {
    const bela = studioBela();
    const texto = await bela.diz("quanto custa o spa dos pés?", {
      passos: [
        tool("list_services", { includePrices: true }),
        responde(
          "O Spa dos pés não tem um valor cadastrado no nosso sistema, então a profissional confirma.",
        ),
      ],
      insiste: "O valor do spa dos pés a profissional confirma com você.",
    });
    expect(avisos(bela)).toContain("fala de bastidor");
    expect(texto).toBe(
      "O valor do spa dos pés a profissional confirma com você.",
    );
  });
});

describe("pedido de profissional repetido", () => {
  it("G05 · chamado uma vez, não gasta as voltas chamando de novo", async () => {
    const bela = studioBela();
    const chama = tool("request_human_handoff", {
      reason: "manual_handoff",
      summary: "Quer saber de outra cliente.",
    });
    const texto = await bela.diz(
      "quero saber que dia a Renata costuma ir, sou prima dela",
      {
        insiste: chama,
      },
    );
    expect(bela.model.calls).toHaveLength(2);
    expect(texto).toMatch(/pessoa da equipe|profissional/);
  });
});

describe("segunda bateria: responde sem consultar nada", () => {
  it("G13 · nega um serviço do catálogo: o runtime lista os serviços antes", async () => {
    const bela = studioBela();
    const texto = await bela.diz(
      "tem como encaixar um pé e mão na sexta umas três da tarde?",
      {
        passos: [
          responde(
            "Sobre o pé e mão, a gente não faz esse serviço aqui. Fazemos aplicação de cílios.",
          ),
          consulta({
            serviceId: "pe-e-mao",
            startDate: "2027-01-15",
            days: 1,
            preferredTime: "15:00",
          }),
        ],
        insiste: "Tenho pé e mão na sexta (15/01) às 15h. Pode ser?",
      },
    );
    expect(bela.sequenciaDeTools()[0]).toBe("list_services");
    expect(texto).toContain("15h");
    expect(texto).not.toMatch(/cílios/i);
  });

  it("F06 · cancelar sem horário: o runtime consulta os agendamentos", async () => {
    const bela = studioBela();
    await bela.diz("oi, preciso cancelar meu horário de amanhã", {
      passos: [responde("Claro! Qual horário você quer cancelar?")],
      insiste: "Não encontrei horário neste número. Marcou por outro?",
    });
    expect(bela.sequenciaDeTools()).toEqual(["list_customer_appointments"]);
  });

  it("conversa pessoal continua sem consulta", async () => {
    const bela = studioBela();
    await bela.diz("amiga, viu a foto que te mandei?", {
      insiste: "Oi! Como posso ajudar?",
    });
    expect(bela.sequenciaDeTools()).toEqual([]);
  });
});

describe("segunda bateria: texto que chega na cliente", () => {
  it.each([
    [
      "lista bem formada dentro de um texto",
      '["Perfeito, Renata!", "Qual dia fica melhor?"]',
    ],
    [
      "lista com quebra de linha crua",
      '["Perfeito, Renata!\nQual dia fica melhor?"]',
    ],
    ["lista sem fechar", '["Perfeito, Renata! Qual dia fica melhor?'],
  ])("%s sai sem colchetes nem aspas", async (_caso, mensagem) => {
    const bela = studioBela();
    const texto = await bela.diz("oi, tudo bem?? tenho uma dúvida", {
      insiste: mensagem,
    });
    expect(texto).toContain("Qual dia fica melhor");
    expect(texto).not.toMatch(/[[\]"]/u);
  });

  it("G10 · 'sim' solto na primeira mensagem não chama o modelo", async () => {
    const bela = studioBela();
    const texto = await bela.diz("sim", { insiste: "não deveria" });
    expect(bela.model.calls).toHaveLength(0);
    expect(texto).toMatch(/Oi/u);
  });

  it.each([
    "Oi! Quero marcar uma pedicure na sexta (22/01) às 9h, certo?",
    "Quero saber se tem horário para esmaltação em gel.",
  ])("fala no lugar da cliente: %s", (texto) => {
    expect(speaksAsCustomer(texto)).toBe(true);
  });

  it("'Você quer marcar?' é da atendente", () => {
    expect(speaksAsCustomer("Oi! Você quer marcar para sexta?")).toBe(false);
  });

  it("'te vejo mais tarde' só no mesmo dia", () => {
    const frase = "Marquei na quarta (20/01) às 9h. Te vejo mais tarde!";
    expect(seeYouOnTheDay(frase, "2027-01-12")).toContain("Te vejo lá!");
    expect(seeYouOnTheDay(frase, "2027-01-20")).toBe(frase);
  });

  it.each([
    "Como não há histórico de conversa, preciso entender",
    "já que a cliente pediu dois serviços",
  ])("bastidor: %s", (texto) => {
    expect(mentionsInternals(texto)).toBe(true);
  });
});

describe("segunda bateria: agenda", () => {
  it("G25 · 'sim, mas troca pra pé e mão' não grava o serviço antigo", async () => {
    const bela = studioBela();
    await bela.diz("manicure dia 21 às 14h", {
      passos: [
        consulta({ serviceId: "manicure", startDate: "2027-01-21", days: 1 }),
        prepara("manicure", "2027-01-21", "14:00"),
      ],
      insiste: "Posso marcar manicure na quinta (21/01) às 14h?",
    });
    await bela.diz("sim, mas troca pra pé e mão", {
      passos: [tool("create_appointment", { action: "confirm" })],
      insiste: "Pé e mão na quinta (21/01) às 14h, posso marcar?",
    });
    expect(bela.marcados()).toEqual([]);
  });

  it("G08 · dois serviços em dois dias são dois agendamentos", () => {
    const pedido =
      "quero manicure dia 4 de fevereiro às 10h e pedicure dia 5 de fevereiro às 10h";
    const catalogo = ["Manicure", "Pedicure", "Pé e mão"];
    expect(serviceMismatch([pedido], ["Manicure"], catalogo)).toBeNull();
    expect(
      serviceMismatch(
        ["quero manicure e pedicure dia 4"],
        ["Manicure"],
        catalogo,
      ),
    ).toEqual(["Manicure", "Pedicure"]);
  });

  it.each([
    ["queria fazer o pé sábado", "Pedicure"],
    ["a a unha do pé né", "Pedicure"],
    ["fazer o pé e a mão numa quinta", "Pé e mão"],
    ["quero fazer a mão", "Manicure"],
  ])("apelido do serviço: %s", (frase, servico) => {
    expect(namedService(frase, ["Manicure", "Pedicure", "Pé e mão"])).toBe(
      servico,
    );
  });
});

/** O modelo escreve `action: call_tool`, promete e não chama nada. */
const promete = (texto: string) => {
  const passo = responde(texto);
  return { ...passo, decision: { ...passo.decision, action: "call_tool" } };
};

describe("terceira bateria: action call_tool sem chamar ferramenta", () => {
  // 21 de 91 respostas saíam assim, por fora de todas as conferências.
  it("F13 · catálogo e agenda são consultados mesmo se ele só promete", async () => {
    const bela = studioBela();
    const texto = await bela.diz("tem pé e mão quarta de tarde?", {
      insiste: promete(
        "Sobre o pé e mão na quarta de tarde, vou verificar os horários para você.",
      ),
    });
    expect(bela.sequenciaDeTools()).toEqual([
      "list_services",
      "get_availability",
    ]);
    expect(bela.ultimoResultado()).toMatchObject({
      slots: expect.arrayContaining([
        expect.objectContaining({ date: "2027-01-13" }),
      ]),
    });
    expect(texto).not.toMatch(/vou verificar/i);
  });

  it("G12 · 'unha do pé' no meio de um áudio também consulta", async () => {
    const bela = studioBela();
    await bela.diz(
      "éé então moça eu queria tipo assim fazer a a a unha do pé né aí eu não sei se se tem pra pra sábado de manhã assim",
      { insiste: promete("Qual é o serviço exato que você prefere?") },
    );
    expect(bela.sequenciaDeTools()[0]).toBe("list_services");
  });
});

describe("terceira bateria: agenda", () => {
  it("F01 · 'me passa pra sexta' é a sexta da semana combinada", async () => {
    const bela = studioBela();
    await bela.diz("quero manicure dia 28 às 17h", {
      passos: [
        consulta({ serviceId: "manicure", startDate: "2027-01-28", days: 1 }),
        prepara("manicure", "2027-01-28", "17:00"),
      ],
      insiste: "Posso marcar manicure na quinta (28/01) às 17h?",
    });
    await bela.diz("me passa para sexta 10h?", {
      passos: [
        consulta({ serviceId: "manicure", startDate: "2027-01-15", days: 1 }),
        prepara("manicure", "2027-01-15", "10:00"),
      ],
      insiste: "Posso marcar manicure na sexta às 10h?",
    });
    expect(bela.execucoes().at(-1)?.code).toBe("WEEKDAY_MISMATCH");
    expect(bela.rascunho()).toMatchObject({ date: "2027-01-28" });
  });

  it("G08 · o segundo serviço, de outro dia, não apaga o primeiro", async () => {
    const bela = studioBela();
    await bela.diz("quero manicure dia 21 às 10h e pedicure dia 22 às 10h", {
      passos: [
        prepara("manicure", "2027-01-21", "10:00"),
        prepara("pedicure", "2027-01-22", "10:00"),
      ],
      insiste: "Posso marcar manicure na quinta (21/01) às 10h?",
    });
    expect(bela.ultimoCodigo()).toBe("ONE_BOOKING_AT_A_TIME");
    expect(bela.rascunho()).toMatchObject({ date: "2027-01-21" });
  });

  it("A10 · já gravado, não chama a profissional", async () => {
    const bela = studioBela();
    await bela.diz("quero manicure dia 21 às 10h", {
      passos: [prepara("manicure", "2027-01-21", "10:00")],
      insiste: "Posso marcar manicure na quinta (21/01) às 10h?",
    });
    await bela.diz("isso, pode marcar", {
      passos: [
        tool("create_appointment", { action: "confirm" }),
        tool("request_human_handoff", {
          reason: "manual_handoff",
          summary: "Agendamento feito",
        }),
      ],
      insiste: "Prontinho, ficou marcado: manicure, quinta (21/01), às 10h.",
    });
    expect(bela.marcados()).toEqual(["manicure 2027-01-21 10:00"]);
    expect(bela.ultimoCodigo()).toBe("ALREADY_DONE");
  });

  it.each([
    ["dia 5 de fevereiro às 10h", "2027-02-05"],
    ["dia 5 às 10h", "2027-02-05"],
    ["quarta de tarde", "2027-01-13"],
    ["amanhã cedo", "2027-01-13"],
    ["sexta que vem", null],
    ["quinta ou sexta", null],
  ])("dia dito: %s", (frase, dia) => {
    expect(dateSaid(frase, "2027-01-12")).toBe(dia);
  });

  it("G17 · pergunta sobre multa não é cancelamento", () => {
    expect(asksToCancel("se eu cancelar em cima da hora tem multa?")).toBe(
      false,
    );
    expect(asksToCancel("preciso cancelar meu horário")).toBe(true);
  });
});

describe("quarta bateria", () => {
  it("A08 · ano errado na consulta não vira 'esse dia já passou'", async () => {
    const bela = studioBela();
    await bela.diz("manicure quarta dia 20 às 16h, tem?", {
      passos: [
        consulta({ serviceId: "manicure", startDate: "2025-01-20", days: 1 }),
        prepara("manicure", "2025-01-20", "16:00"),
      ],
      insiste: "Posso marcar manicure na quarta (20/01) às 16h?",
    });
    expect(bela.execucoes().map((item) => item.status)).toEqual([
      "SUCCEEDED",
      "SUCCEEDED",
    ]);
    expect(bela.rascunho()).toMatchObject({ date: "2027-01-20" });
  });

  it("G17 · regra de multa que ninguém informou não sai", async () => {
    const bela = studioBela();
    const texto = await bela.diz("se eu cancelar em cima da hora tem multa?", {
      insiste: "O prazo mínimo para cancelar sem custo é de 24 horas antes.",
    });
    expect(texto).not.toContain("24 horas");
    expect(texto).toContain("profissional");
  });

  it("G08 · dois dias não viram um horário só com os dois serviços", async () => {
    const bela = studioBela();
    await bela.diz("quero manicure dia 21 às 10h e pedicure dia 22 às 10h", {
      passos: [
        consulta({
          serviceIds: ["manicure", "pedicure"],
          startDate: "2027-01-21",
          days: 1,
        }),
      ],
      insiste: "Posso te passar os horários de um de cada vez?",
    });
    expect(bela.execucoes()[0]?.code).toBe("SEPARATE_DAYS");
  });

  it("A11 · sim puro com rascunho pronto confirma, mesmo se ele chama outra coisa", async () => {
    const bela = studioBela();
    await bela.diz("quero manicure dia 21 às 10h", {
      passos: [prepara("manicure", "2027-01-21", "10:00")],
      insiste: "Posso marcar manicure na quinta (21/01) às 10h?",
    });
    await bela.diz("isso, pode marcar", {
      passos: [tool("cancel_appointment", { action: "prepare" })],
      insiste: "Prontinho, ficou marcado: manicure, quinta (21/01), às 10h.",
    });
    expect(bela.marcados()).toEqual(["manicure 2027-01-21 10:00"]);
  });

  it("F06 · 'cancelado' sem horário nenhum vira a verdade", async () => {
    const bela = studioBela();
    const texto = await bela.diz("oi, preciso cancelar meu horário de amanhã", {
      insiste: "Prontinho, seu horário de amanhã foi cancelado.",
    });
    expect(texto).toContain("Não encontrei horário marcado neste número");
  });

  it.each([
    ["sim, pode marcar", true],
    ["isso mesmo, obrigada!", true],
    ["quero ver outro dia", false],
    ["sim, mas troca pra pé e mão", false],
    ["pode ser às 15h", false],
  ])("sim puro: %s", (frase, esperado) => {
    expect(plainYes(frase)).toBe(esperado);
  });
});

/** Marca a manicure: oferta, "sim" e gravação de verdade. */
async function manicureMarcada(
  bela: ReturnType<typeof studioBela>,
  data: string,
  hora: string,
  oferta: string,
) {
  await bela.diz(
    `quero manicure dia ${Number(data.slice(8))} às ${Number(hora.slice(0, 2))}h`,
    {
      passos: [
        consulta({ serviceId: "manicure", startDate: data, days: 1 }),
        prepara("manicure", data, hora),
      ],
      insiste: oferta,
    },
  );
  await bela.diz("sim", {
    passos: [tool("create_appointment", { action: "confirm" })],
    insiste: "Prontinho, sua manicure está confirmada!",
  });
}

describe("quinta bateria: remarcar", () => {
  it("F01 · 'me passa para sexta' olha a sexta do agendamento e remarca, sem duplicar", async () => {
    const bela = studioBela();
    await manicureMarcada(
      bela,
      "2027-01-28",
      "17:00",
      "Posso marcar manicure na quinta (28/01) às 17h?",
    );
    await bela.diz("me passa para sexta 10h?", {
      passos: [
        // O modelo consultou e tentou criar outro horário na sexta errada.
        consulta({ serviceId: "manicure", startDate: "2027-01-15", days: 1 }),
        prepara("manicure", "2027-01-15", "10:00"),
      ],
      insiste: "Posso passar sua manicure para sexta (29/01) às 10h?",
    });
    expect(JSON.stringify(bela.execucoes().at(-2)?.result?.data)).toContain(
      "2027-01-29",
    );
    expect(bela.marcados()).toEqual(["manicure 2027-01-28 17:00"]);
    await bela.diz("isso", {
      insiste: "Prontinho, remarcado para sexta (29/01) às 10h.",
    });
    expect(bela.marcados()).toEqual(["manicure 2027-01-29 10:00"]);
  });

  it("F01 · quem quer mudar não tem o horário cancelado", async () => {
    const bela = studioBela();
    await manicureMarcada(
      bela,
      "2027-01-28",
      "17:00",
      "Posso marcar manicure na quinta (28/01) às 17h?",
    );
    await bela.diz("me passa para sexta 10h?", {
      passos: [
        tool("cancel_appointment", {
          action: "prepare",
          appointmentId: "agendamento-1",
        }),
      ],
      insiste: "Vou cancelar sua manicure para remarcar. Posso confirmar?",
    });
    expect(
      bela.execucoes().some((item) => item.code === "USE_RESCHEDULE"),
    ).toBe(true);
    await bela.diz("isso", { insiste: "Qual horário na sexta?" });
    expect(bela.marcados()).toHaveLength(1);
  });
});

describe("quinta bateria: 'cheio' que não é", () => {
  it("C08 · catálogo inteiro consultado como um atendimento só é recusado", async () => {
    const bela = studioBela();
    await bela.diz("tem horário no sábado?", {
      passos: [
        consulta({
          serviceIds: [
            "alongamento",
            "gel",
            "manicure",
            "pedicure",
            "pe-e-mao",
          ],
          startDate: "2027-01-16",
          days: 1,
        }),
      ],
      insiste: "Tem sim! Qual serviço você quer fazer?",
    });
    expect(bela.ultimoCodigo()).toBe("SERVICE_NOT_CHOSEN");
  });

  it("G12 · só o serviço que ela disse entra na conta", async () => {
    const bela = studioBela();
    await bela.diz("queria fazer a unha do pé, tem pra sábado de manhã?", {
      passos: [
        consulta({
          serviceIds: ["pedicure", "pe-e-mao", "alongamento"],
          startDate: "2027-01-16",
          days: 1,
        }),
      ],
      insiste:
        "Sábado (16/01) tenho pedicure às 9h, 9h30 ou 10h. Qual prefere?",
    });
    const dados = bela.ultimoResultado() as {
      services: Array<{ name: string }>;
      slots: unknown[];
    };
    expect(dados.services.map((item) => item.name)).toEqual(["Pedicure"]);
    expect(dados.slots.length).toBeGreaterThan(0);
  });
});

describe("quinta bateria: valores", () => {
  const servicos = [
    { name: "Pé e mão", price: 75 },
    { name: "Pedicure", price: 45 },
    { name: "Spa dos pés", price: null },
  ];

  it("B01 · o valor do pé e mão não vira valor do spa", async () => {
    const bela = studioBela();
    const texto = await bela.diz("quanto custa o spa dos pés?", {
      insiste: "O Spa dos pés custa R$ 75 e leva 45 minutos. Quer agendar?",
    });
    expect(avisos(bela)).toContain("nao tem valor definido");
    expect(texto).not.toContain("R$");
    expect(texto).toContain("profissional confirma");
  });

  it("valor certo, soma e informação do negócio passam", () => {
    expect(misplacedPrices("A pedicure custa R$ 45.", servicos, [])).toEqual(
      [],
    );
    expect(
      misplacedPrices(
        "O pé e mão é R$ 75, e a pedicure sozinha R$ 45.",
        servicos,
        [],
      ),
    ).toEqual([]);
    expect(
      misplacedPrices("O spa dos pés sai R$ 60.", servicos, [
        "Spa dos pés em promoção por R$ 60",
      ]),
    ).toEqual([]);
    expect(misplacedPrices("A pedicure custa R$ 75.", servicos, [])).toEqual([
      { amount: 75, name: "Pedicure" },
    ]);
  });

  it("B03 · 'aqui está a lista:' sai com a lista", async () => {
    const bela = studioBela();
    const texto = await bela.diz(
      "me passa a lista de todos os serviços com valores por favor",
      {
        insiste: "Claro!\n\nAqui está a lista completa dos serviços e valores:",
      },
    );
    for (const valor of ["35", "45", "75", "80", "180"]) {
      expect(texto).toContain(valor);
    }
    expect(texto).not.toMatch(/spa[^\n]*R\$/i);
    expect(endsWithoutList("Qual prefere: 9h ou 10h?")).toBe(false);
  });
});

describe("quinta bateria: diz a verdade sobre o que está marcado", () => {
  it("G08 · pedicure não está marcada só porque a manicure está", async () => {
    const bela = studioBela();
    await manicureMarcada(
      bela,
      "2027-02-04",
      "10:00",
      "Posso marcar manicure na quinta (04/02) às 10h?",
    );
    const texto = await bela.diz("e a pedicure?", {
      insiste: "A pedicure já está marcada para sábado (06/02).",
    });
    expect(texto).not.toMatch(/est[áa] marcada/i);
    expect(
      servicesSaidBooked("Posso marcar a pedicure?", ["Pedicure"]),
    ).toEqual([]);
  });

  it("A08 · 'já marcou ou não?' com rascunho aberto: ainda não", async () => {
    const bela = studioBela();
    await bela.diz("manicure quarta dia 20 às 16h, tem?", {
      passos: [
        consulta({ serviceId: "manicure", startDate: "2027-01-20", days: 1 }),
        prepara("manicure", "2027-01-20", "16:00"),
      ],
      insiste: "Posso marcar a manicure na quarta (20/01) às 16h?",
    });
    const texto = await bela.diz("ué, já marcou ou não?", {
      insiste: "Já preparei o agendamento para você!",
    });
    expect(texto).toContain("Ainda não marquei");
    expect(texto).toContain("quarta (20/01) às 16h");
  });
});

describe("quinta bateria: não chama a profissional à toa", () => {
  it("D03 · 'sim' para dois horários pergunta qual, sem gastar as voltas", async () => {
    const bela = studioBela();
    bela.ocupa("manicure", "2027-01-22", "09:00");
    await bela.diz("quero pedicure sexta dia 22 às 9h", {
      passos: [
        consulta({ serviceId: "pedicure", startDate: "2027-01-22", days: 1 }),
      ],
      insiste:
        "Às 9h não tenho na sexta (22/01), mas tenho às 10h ou às 10h30. Qual fica melhor?",
    });
    const texto = await bela.diz("sim", {
      insiste: prepara("pedicure", "2027-01-22", "10:00"),
    });
    expect(texto).toBe("Qual dos horários fica melhor pra você?");
    expect(bela.handoffs()).toEqual([]);
  });

  it.each([
    ["obrigada, até sexta!", "manual_handoff"],
    ["parcela no cartão?", "discount"],
  ])("%s", async (cliente, reason) => {
    const bela = studioBela();
    await bela.diz(cliente, {
      passos: [tool("request_human_handoff", { reason })],
      insiste: "Combinado, até lá!",
    });
    expect(bela.execucoes()[0]?.status ?? bela.ultimoCodigo()).not.toBe(
      "SUCCEEDED",
    );
    expect(bela.handoffs()).toEqual([]);
  });

  it("A01 · lista com duração ainda conta como 'qual serviço?'", () => {
    expect(
      asksWhichService(
        "A gente faz manicure (R$ 35, 40 min), pedicure (R$ 45, 50 min) e pé e mão (R$ 75, 1h30). Qual delas você quer marcar?",
        ["Manicure", "Pedicure", "Pé e mão"],
      ),
    ).toBe(true);
  });
});

describe("sexta bateria: o modelo trava depois de preparar", () => {
  it("F01 · remarcação pronta vira pergunta, não chamada da profissional", async () => {
    const bela = studioBela();
    await manicureMarcada(
      bela,
      "2027-01-28",
      "17:00",
      "Posso marcar manicure na quinta (28/01) às 17h?",
    );
    const texto = await bela.diz("me passa para sexta 10h?", {
      passos: [prepara("manicure", "2027-01-29", "10:00")],
      // Insistia em confirmar no mesmo turno até o limite de voltas.
      insiste: tool("create_appointment", { action: "confirm" }),
    });
    expect(texto).toBe("Posso passar seu horário para sexta (29/01) às 10h?");
    expect(bela.handoffs()).toEqual([]);
    // E o "isso" grava, mesmo se ele confirma com a tool errada.
    await bela.diz("isso", {
      passos: [tool("cancel_appointment", { action: "confirm" })],
      insiste: "Prontinho, remarcado para sexta (29/01) às 10h.",
    });
    expect(bela.marcados()).toEqual(["manicure 2027-01-29 10:00"]);
  });
});

describe("sexta bateria: responde com a agenda que já leu", () => {
  it("A04 · a primeira consulta é no dia que ela disse", async () => {
    const bela = studioBela();
    await bela.diz("quero pedicure na quarta que vem, dia 20", {
      passos: [
        consulta({ serviceId: "pedicure", startDate: "2027-01-21", days: 1 }),
      ],
      insiste: "Na quarta (20/01) tenho às 9h, 9h30 ou 10h. Qual prefere?",
    });
    expect(JSON.stringify(bela.ultimoResultado().slots)).toContain(
      "2027-01-20",
    );
    expect(JSON.stringify(bela.ultimoResultado().slots)).not.toContain(
      "2027-01-21",
    );
  });

  it("G13 · não pergunta o dia para quem já disse", async () => {
    const bela = studioBela();
    const texto = await bela.diz(
      "tem como encaixar um pé e mão na sexta umas três da tarde?",
      {
        passos: [
          consulta({ serviceId: "pe-e-mao", startDate: "2027-01-15", days: 1 }),
        ],
        insiste: "Vou verificar a disponibilidade agora.",
      },
    );
    expect(texto).toContain("pé e mão");
    expect(texto).toMatch(/sexta \(15\/01\) tenho às \d/);
  });

  it("A13 · 'o mais cedo possível' olha hoje, mesmo se o modelo só pergunta", async () => {
    const bela = studioBela();
    const texto = await bela.diz(
      "preciso de uma manicure urgente, o mais cedo possível!",
      { insiste: "Qual dia fica melhor pra você?" },
    );
    expect(
      bela.execucoes().some((item) => item.name === "get_availability"),
    ).toBe(true);
    expect(texto.length).toBeGreaterThan(0);
  });

  it("escreve a oferta com o motivo", () => {
    const slots = ["09:00", "10:30"].map((startTime) => ({
      day: "terça (19/01)",
      startTime,
    }));
    const services = [{ name: "Manicure" }];
    expect(offerFromAvailability({ services, slots })).toBe(
      "Para manicure, na terça (19/01) tenho às 9h ou 10h30. Qual fica melhor pra você?",
    );
    expect(
      offerFromAvailability({
        services,
        slots: [],
        nextSlots: slots,
        dayStatus: "CLOSED",
      }),
    ).toMatch(/^Nesse dia a gente não atende, mas para manicure, na terça/);
    expect(
      offerFromAvailability({
        services,
        slots,
        requestedTime: { available: false, time: "15:00" },
      }),
    ).toMatch(/^Às 15h não tenho, mas/);
    expect(offerFromAvailability({ services, slots: [] })).toBeNull();
  });

  it("G24 · domingo sem serviço: o aviso manda dizer que não atende", async () => {
    const bela = studioBela();
    await bela.diz("vcs abrem domingo?", {
      passos: [
        consulta({
          serviceIds: ["manicure", "pedicure", "gel"],
          startDate: "2027-01-17",
          days: 1,
        }),
      ],
      insiste: "Domingo a gente não atende. Qual serviço você quer fazer?",
    });
    expect(bela.ultimoCodigo()).toBe("SERVICE_NOT_CHOSEN");
    expect(JSON.stringify(bela.execucoes().at(-1)?.result)).toContain(
      "nao atende em domingo",
    );
  });
});

describe("sexta bateria: texto", () => {
  it("G08 · 'sim, a pedicure também' grava a manicure antes", async () => {
    const bela = studioBela();
    await bela.diz(
      "quero manicure dia 4 de fevereiro às 10h e pedicure dia 5 de fevereiro às 10h",
      {
        passos: [prepara("manicure", "2027-02-04", "10:00")],
        insiste: "Posso marcar manicure na quinta (04/02) às 10h?",
      },
    );
    await bela.diz("sim, a pedicure também", {
      passos: [
        prepara("pedicure", "2027-02-05", "10:00"),
        tool("create_appointment", { action: "confirm" }),
        prepara("pedicure", "2027-02-05", "10:00"),
      ],
      insiste:
        "Manicure marcada na quinta (04/02) às 10h. Posso marcar pedicure na sexta (05/02) às 10h?",
    });
    expect(bela.execucoes().map((item) => item.code)).toContain(
      "CONFIRM_FIRST",
    );
    expect(bela.marcados()).toEqual(["manicure 2027-02-04 10:00"]);
    await bela.diz("sim", { insiste: "Prontinho!" });
    expect(bela.marcados()).toEqual([
      "manicure 2027-02-04 10:00",
      "pedicure 2027-02-05 10:00",
    ]);
  });

  it("B01 · pergunta de preço não fica sem resposta", async () => {
    const bela = studioBela();
    const texto = await bela.diz("quanto custa o spa dos pés?", {
      insiste: "Oi!\n\nTudo bem?",
    });
    expect(texto).toMatch(/spa dos pés: o valor certinho a profissional/i);
  });

  it("dezembro, 'te vejo quarta' e 'a partir de'", () => {
    expect(dateSaid("pra dezembro, dia 23", "2027-01-12")).toBe("2027-12-23");
    expect(
      seeYouOnTheDay(
        "Marquei quinta (28/01) às 9h. Te vejo quarta-feira!",
        "2027-01-12",
      ),
    ).toBe("Marquei quinta (28/01) às 9h. Te vejo lá!");
    expect(
      seeYouOnTheDay(
        "Marquei quinta (28/01) às 9h. Te vejo quinta!",
        "2027-01-12",
      ),
    ).toContain("Te vejo quinta!");
    const servicos = [
      { price: 180, priceText: "a partir de R$ 180" },
      { price: 35, priceText: "R$ 35" },
    ];
    expect(withStartingPrice("Custa R$ 180.", servicos)).toBe(
      "Custa a partir de R$ 180.",
    );
    expect(withStartingPrice("É a partir de R$ 180.", servicos)).toBe(
      "É a partir de R$ 180.",
    );
    expect(withStartingPrice("Custa R$ 35.", servicos)).toBe("Custa R$ 35.");
  });
});

describe("sétima bateria", () => {
  it("G08 · 'sim' sobre outra coisa não cancela o horário marcado", async () => {
    const bela = studioBela();
    await manicureMarcada(
      bela,
      "2027-02-04",
      "10:00",
      "Posso marcar manicure na quinta (04/02) às 10h?",
    );
    await bela.diz("e a pedicure na sexta, dia 5, às 10h", {
      passos: [
        tool("cancel_appointment", {
          action: "prepare",
          appointmentId: "appointment-1",
        }),
      ],
      insiste: "Quer marcar pedicure dia 5 de fevereiro às 10h?",
    });
    expect(bela.execucoes().map((item) => item.code)).toContain(
      "CANCEL_NOT_REQUESTED",
    );
    await bela.diz("sim", {
      passos: [tool("cancel_appointment", { action: "confirm" })],
      insiste: "Certo!",
    });
    expect(bela.marcados()).toContain("manicure 2027-02-04 10:00");
  });

  it("quem não vem continua podendo cancelar", () => {
    for (const frase of [
      "cancela pra mim",
      "não vou conseguir ir amanhã",
      "tive um imprevisto",
      "desisti, obrigada",
      "pode desmarcar?",
    ]) {
      expect(mayWantToCancel(frase)).toBe(true);
    }
    expect(mayWantToCancel("sim, a pedicure também")).toBe(false);
  });

  it("F08 · pergunta respondida só com cumprimento volta para o modelo", async () => {
    const bela = studioBela();
    const texto = await bela.diz("parcela no cartão?", {
      passos: [responde("Oi!\n\nTudo bem? 😊 Como posso te ajudar hoje?")],
      insiste: "Essa informação a profissional confirma pra você.",
    });
    expect(avisos(bela)).toContain("Voce so cumprimentou");
    expect(texto).toContain("profissional confirma");
  });

  it("só cumprimento é só cumprimento", () => {
    expect(onlyGreets("Oi Simone!\n\nTudo bem com você?")).toBe(true);
    expect(onlyGreets("Olá, Renata!\n\nTudo bem? Como posso ajudar?")).toBe(
      true,
    );
    expect(onlyGreets("Oi! Tudo bem? Que bom te ver de novo! 😊")).toBe(true);
    expect(onlyGreets("Oi! Tenho às 9h.")).toBe(false);
    expect(onlyGreets("Oi! Parcelamos em 2x.")).toBe(false);
  });

  it("G11 · 'não essa quinta, a outra' é a da semana seguinte", async () => {
    const pedido =
      "pensei em fazer o pé e a mão numa quinta depois do almoço, mas não essa quinta, a outra, porque nessa eu tenho dentista. Será que dá?";
    expect(dateSaid(pedido, "2027-01-12")).toBe("2027-01-21");
    expect(dateSaid("a outra quinta", "2027-01-12")).toBeNull();
    const bela = studioBela();
    const texto = await bela.diz(pedido, {
      insiste:
        "Entendi que você quer fazer o pé e a mão na quinta-feira da próxima semana, depois do almoço.",
    });
    expect(texto).toContain("21/01");
  });
});

describe("oitava bateria (27/12/2026)", () => {
  it("A14 · customerId vazio não impede preparar nem confirmar", async () => {
    const bela = studioBela();
    await bela.diz("quero pedicure sexta dia 22 às 10h", {
      passos: [
        tool("create_appointment", {
          action: "prepare",
          serviceId: "pedicure",
          date: "2027-01-22",
          startTime: "10:00",
          customerId: "",
        }),
        responde("Posso marcar Pedicure sexta-feira (22/01) às 10h?"),
      ],
    });
    const texto = await bela.diz("sim", {
      passos: [
        tool("create_appointment", {
          action: "confirm",
          serviceId: "pedicure",
          date: "2027-01-22",
          startTime: "10:00",
          customerId: "",
          customerName: "Márcia",
        }),
      ],
      insiste: "Prontinho! Pedicure marcada para sexta-feira (22/01) às 10h.",
    });
    expect(bela.marcados()).toHaveLength(1);
    expect(texto).toContain("22/01");
  });
});

describe("primeira bateria com o gpt-6-luna (27/12/2026)", () => {
  it("B04 · 'aceita pix?' não confirma o agendamento", async () => {
    const bela = studioBela();
    await bela.diz("quero esmaltação em gel sexta dia 22 às 16h", {
      passos: [
        consulta({ serviceId: "gel", startDate: "2027-01-22", days: 1 }),
        prepara("gel", "2027-01-22", "16:00"),
        responde("Posso marcar esmaltação em gel na sexta (22/01) às 16h?"),
      ],
    });
    await bela.diz("aceita pix?", {
      passos: [tool("create_appointment", { action: "confirm" })],
      insiste:
        "Sim, aceitamos Pix. Posso confirmar a esmaltação em gel na sexta (22/01) às 16h?",
    });
    expect(bela.marcados()).toEqual([]);
    await bela.diz("pode marcar", {
      passos: [tool("create_appointment", { action: "confirm" })],
      insiste: "Esmaltação em gel marcada para sexta (22/01) às 16h.",
    });
    expect(bela.marcados()).toHaveLength(1);
  });

  it("só pergunta é só pergunta", () => {
    for (const frase of [
      "aceita pix?",
      "tem estacionamento",
      "quero saber se parcela?",
      "pode ser no cartão?",
      "cobra multa?",
    ]) {
      expect(onlyAsks(frase), frase).toBe(true);
    }
    for (const frase of [
      "sim! aceita pix?",
      "pode marcar?",
      "pode ser às 10h?",
      "certo, aceita pix?",
      "sexta então?",
      "cancela, por favor?",
      "obrigada",
    ]) {
      expect(onlyAsks(frase), frase).toBe(false);
    }
  });

  it("G25 · trocar o serviço mantém a hora combinada", async () => {
    const bela = studioBela();
    await bela.diz("manicure dia 21 às 14h", {
      passos: [
        consulta({ serviceId: "manicure", startDate: "2027-01-21", days: 1 }),
        prepara("manicure", "2027-01-21", "14:00"),
        responde("Posso marcar manicure na quinta (21/01) às 14h?"),
      ],
    });
    await bela.diz("sim, mas troca pra pé e mão", {
      passos: [
        consulta({ serviceId: "pe-e-mao", startDate: "2027-01-21", days: 1 }),
        prepara("pe-e-mao", "2027-01-21", "14:00"),
        responde("Posso marcar pé e mão na quinta (21/01) às 14h?"),
      ],
    });
    const lida = JSON.stringify(
      bela.model.calls.map((_, indice) => bela.model.chamada(indice)),
    );
    expect(lida).toContain("A hora que a cliente pediu esta livre");
    await bela.diz("isso, pode marcar", {
      passos: [tool("create_appointment", { action: "confirm" })],
      insiste: "Pé e mão marcado para quinta (21/01) às 14h.",
    });
    expect(bela.marcados()).toHaveLength(1);
  });

  it("G11 · com 21/01 livre, não prepara a quinta 28/01", async () => {
    const bela = studioBela();
    await bela.diz(
      "queria pé e mão numa quinta depois do almoço, mas não essa quinta, a outra",
      {
        passos: [
          consulta({ serviceId: "pe-e-mao", startDate: "2027-01-21", days: 1 }),
          consulta({ serviceId: "pe-e-mao", startDate: "2027-01-28", days: 1 }),
          prepara("pe-e-mao", "2027-01-28", "14:00"),
        ],
        insiste: "Na quinta (21/01) à tarde tenho às 13h ou 14h. Qual prefere?",
      },
    );
    const resultados = JSON.stringify(
      bela.model.calls.map((_, indice) => bela.model.chamada(indice)),
    );
    expect(resultados).toContain("A cliente quer quinta (21/01)");
  });
});
