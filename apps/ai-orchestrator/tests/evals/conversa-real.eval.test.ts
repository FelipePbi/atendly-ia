/**
 * Como cliente e profissional escrevem de verdade (D-234). As frases seguem o
 * jeito de tres conversas reais, sem nome, telefone nem trecho identificável.
 */
import { describe, expect, it } from "vitest";

import {
  asksToReschedule,
  isClearConfirmation,
  namedService,
  periodSaid,
  timeSaid,
  withoutFinalDots,
} from "../../src/modules/assistant/reply-review.js";
import { buildSystemPrompt } from "../../src/modules/prompts/system.js";
import { proibirRede } from "./harness.js";
import {
  consulta,
  prepara,
  responde,
  studioBela,
  tool,
} from "./support/studio-bela.js";

proibirRede();

describe("o sim de verdade", () => {
  it.each([
    "Simm",
    "Simmm",
    "Pode simm",
    "Combinadoo",
    "Okk",
    "Tá",
    "Taaa",
    "Tá bom",
    "Tá bem então",
    "Tá ótimo 🥰",
    "Consigo",
    "Show",
    "De boa",
    "Vamos",
    "Então vou sim",
  ])("%s", (frase) => {
    expect(isClearConfirmation(frase)).toBe(true);
  });

  it.each([
    "Não consigo",
    "Tá, e de tarde?",
    "Vamos deixar pra quarta",
    "Tá, eu te aviso amanhã cedo",
    "Consigo só às 16h, dá?",
    "Tá bom mas troca pra sexta",
    "Tá atendendo",
    "Vou ver",
  ])("%s não confirma", (frase) => {
    expect(isClearConfirmation(frase)).toBe(false);
  });

  it("'Simmm' grava o que foi preparado", async () => {
    const bela = studioBela();
    await bela.diz("consegue pedicure quarta dia 20 às 9h?", {
      passos: [
        consulta({ serviceId: "pedicure", startDate: "2027-01-20", days: 1 }),
        prepara("pedicure", "2027-01-20", "09:00"),
        responde("Tenho sim! Posso marcar pedicure na quarta (20/01) às 9h?"),
      ],
    });
    const texto = await bela.diz("Simmm", {
      passos: [tool("create_appointment", { action: "confirm" })],
      insiste: "Marcado! Pedicure na quarta (20/01) às 9h.\n\nTe espero!",
    });
    expect(bela.marcados()).toHaveLength(1);
    expect(texto).toContain("Te espero");
  });
});

describe("dia, hora e serviço do jeito que ela escreve", () => {
  it("lê tardezinha, 13;30, sombrancelha e 'mudar nosso horário'", () => {
    expect(periodSaid("tem pra tardezinha?")).toBe("afternoon");
    expect(timeSaid("pode ser 13;30 então")).toBe("13:30");
    expect(
      namedService("queria fazer a sombrancelha", [
        "Design de sobrancelha",
        "Manutenção",
      ]),
    ).toBe("Design de sobrancelha");
    expect(asksToReschedule("tem como mudar nosso horário dia 12?")).toBe(true);
  });
});

describe("remarcar por imprevisto", () => {
  it("R04 · 'sexta' é a da semana do agendamento, não a desta", async () => {
    const bela = studioBela();
    await bela.diz("pedicure quarta dia 20 às 10h", {
      passos: [
        consulta({ serviceId: "pedicure", startDate: "2027-01-20", days: 1 }),
        prepara("pedicure", "2027-01-20", "10:00"),
        responde("Posso marcar pedicure na quarta (20/01) às 10h?"),
      ],
    });
    await bela.diz("pode simm", {
      passos: [tool("create_appointment", { action: "confirm" })],
      insiste: "Marcado! Pedicure na quarta (20/01) às 10h.",
    });
    await bela.diz(
      "não vou conseguir ir quarta, minha filha tá doente. podemos marcar pra outro dia?",
      {
        passos: [tool("list_customer_appointments", {})],
        insiste: "Imagina, melhoras! Que dia fica melhor?",
      },
    );
    await bela.diz("sexta de manhã", {
      passos: [
        consulta({ serviceId: "pedicure", startDate: "2027-01-15", days: 1 }),
      ],
      insiste: "Na sexta (22/01) tenho às 9h ou 10h30. Qual fica melhor?",
    });
    const lido = JSON.stringify(
      bela.model.calls.map((_, indice) => bela.model.chamada(indice)),
    );
    expect(lido).toContain("sexta (22/01)");
    expect(lido).not.toContain('\\"date\\":\\"2027-01-15');
  });

  it("R04 · sem nada marcado, vale a semana de que falavam", async () => {
    const bela = studioBela();
    await bela.diz("tem pedicure quarta dia 20?", {
      passos: [
        consulta({ serviceId: "pedicure", startDate: "2027-01-20", days: 1 }),
      ],
      insiste: "Na quarta (20/01) tenho às 9h ou 10h30. Qual fica melhor?",
    });
    await bela.diz(
      "não vou conseguir ir quarta, minha filha tá doente. podemos marcar pra outro dia?",
      { insiste: "Imagina, melhoras! Que dia fica melhor?" },
    );
    await bela.diz("sexta de manhã", {
      passos: [
        consulta({ serviceId: "pedicure", startDate: "2027-01-15", days: 1 }),
      ],
      insiste: "Na sexta (22/01) tenho às 9h ou 10h30. Qual fica melhor?",
    });
    const lido = JSON.stringify(
      bela.model.calls.map((_, indice) => bela.model.chamada(indice)),
    );
    expect(lido).not.toContain('\\"date\\":\\"2027-01-15');
  });

  it("G08 · o segundo dia leva só o serviço que falta", async () => {
    const bela = studioBela();
    await bela.diz("quero manicure dia 21 às 10h e pedicure dia 22 às 10h", {
      passos: [prepara("manicure", "2027-01-21", "10:00")],
      insiste: "Posso marcar manicure na quinta (21/01) às 10h?",
    });
    await bela.diz("sim", {
      passos: [tool("create_appointment", { action: "confirm" })],
      insiste: "Marcado! Manicure na quinta (21/01) às 10h.",
    });
    await bela.diz("sim, pode marcar os dois", {
      passos: [
        tool("create_appointment", {
          action: "prepare",
          serviceIds: ["manicure", "pedicure"],
          date: "2027-01-22",
          startTime: "10:00",
        }),
      ],
      insiste: "Posso marcar pedicure na sexta (22/01) às 10h?",
    });
    expect(bela.execucoes().map((item) => item.code)).toContain(
      "SEPARATE_DAYS",
    );
    expect(bela.marcados()).toHaveLength(1);
  });

  it("não confunde com cancelar", () => {
    expect(
      asksToReschedule("não consigo ir hoje, tem como ver outro dia?"),
    ).toBe(true);
    expect(asksToReschedule("não vou conseguir ir")).toBe(false);
  });
});

describe("o jeito de responder", () => {
  it("'??' e 'kkkk' sozinhos recebem cumprimento, não silêncio", async () => {
    for (const frase of ["??\nkkkkkk", "oiiii"]) {
      const bela = studioBela();
      expect(await bela.diz(frase, { insiste: "nunca chamado" })).toMatch(
        /^O/u,
      );
    }
  });

  it("tira o ponto do fim de cada mensagem, e só ele", () => {
    expect(
      withoutFinalDots("Tenho às 15h.\n\nPode ser? Fica na Av. Central, 10."),
    ).toBe("Tenho às 15h\n\nPode ser? Fica na Av. Central, 10");
    expect(withoutFinalDots("Deixa eu pensar...")).toBe("Deixa eu pensar...");
    expect(withoutFinalDots("Marcado!")).toBe("Marcado!");
  });

  it("R03 · 'ficou para quinta. Posso marcar?' vira só a pergunta", async () => {
    const bela = studioBela();
    const texto = await bela.diz("manicure quinta dia 21 às 15h", {
      passos: [
        consulta({ serviceId: "manicure", startDate: "2027-01-21", days: 1 }),
        prepara("manicure", "2027-01-21", "15:00"),
      ],
      insiste: "A manicure ficou para quinta (21/01), às 15h. Posso marcar?",
    });
    expect(texto).not.toMatch(/ficou/iu);
    expect(texto).toContain("21/01");
  });

  it("'te espero' antes de gravar não sai", async () => {
    const bela = studioBela();
    const texto = await bela.diz("quero pedicure quarta dia 20 às 9h", {
      passos: [
        consulta({ serviceId: "pedicure", startDate: "2027-01-20", days: 1 }),
        prepara("pedicure", "2027-01-20", "09:00"),
      ],
      insiste: "Tá bem, quarta (20/01) às 9h. Te espero!",
    });
    expect(bela.marcados()).toEqual([]);
    expect(texto).not.toMatch(/te espero/iu);
    expect(texto).toContain("?");
  });

  it.each(["PROFESSIONAL", "BALANCED", "CASUAL"] as const)(
    "o prompt %s pede mensagem curta, valor só se perguntar e proposta pronta",
    (tone) => {
      const { text } = buildSystemPrompt({
        aiSettings: { aiEnabled: true, tone },
        state: {},
      });
      expect(text).toContain("de 3 a 12 palavras");
      expect(text).toContain("sem a cliente perguntar");
      expect(text).toContain("Pode ser? ou Consegue?");
      expect(text).toContain("nunca e assunto pessoal");
    },
  );
});
