/**
 * O que o modelo local (Ollama, D-232) errou na bateria de 27/12/2026, como
 * regressão. Mesma ideia de `conversas-simuladas.eval.test.ts`: a resposta
 * errada, palavra por palavra, insistida por mais avisos que receba; o que se
 * prova é o que chega na cliente e o que fica na agenda.
 */
import { describe, expect, it } from "vitest";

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
