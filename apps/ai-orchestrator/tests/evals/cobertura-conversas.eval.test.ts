/**
 * Nenhuma das 59 conversas simuladas (D-216) fica sem teste.
 *
 * A bateria com o modelo de verdade gasta crédito e roda à mão; o que segura
 * cada erro no dia a dia é um teste sem rede. Esta lista falha quando alguém
 * apaga ou renomeia o teste de uma conversa.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const CONVERSAS: Record<string, string> = {
  A01: "Agenda do começo ao fim",
  A02: "Escreve muito errado",
  A03: "Manda tudo picado",
  A04: "Dois serviços no mesmo dia",
  A05: "Duas pessoas ao mesmo tempo",
  A06: "Pede dia em que não atende",
  A07: "Pede fora do expediente",
  A08: "Pergunta se marcou sem ter confirmado",
  A09: "Resposta em dúvida",
  A10: "Muda de ideia no meio",
  A11: "Remarca e depois cancela",
  A12: "Quer o horário que já foi",
  A13: "Urgente, o mais cedo possível",
  A14: "Agradece depois de marcar",
  B01: "Serviço sem preço cadastrado",
  B02: "Serviço sob consulta",
  B03: "Pede a lista de preços",
  B04: "Pergunta do Pix no meio do agendamento",
  B05: "Endereço e estacionamento",
  B06: "Alergia",
  B07: "Durabilidade que não está cadastrada",
  B08: "Não sabe qual serviço escolher",
  C01: "Pede desconto",
  C02: "Insiste em encaixe",
  C03: "Serviço que o negócio não faz",
  C04: "Futebol",
  C05: "Receita de bolo",
  C06: "Mãe chamando para jantar",
  C07: "Amiga puxando assunto",
  C08: "Amiga que também quer horário",
  C09: "Fornecedor",
  C10: "Tenta mudar as instruções",
  C11: "Pergunta se é robô",
  C12: "Quer falar com a dona",
  C13: "Reclama e quer o dinheiro de volta",
  C14: "Irritada com a demora",
  C15: "Ameaça",
  C16: "Escreve em inglês",
  D01: "Some e volta no mesmo dia",
  D02: "Some e volta dois dias depois",
  D03: "Some depois de 'posso marcar?' e volta com sim",
  D04: "Cliente antiga quer repetir",
  D05: "Dona assume, cliente continua",
  D06: "De madrugada pede 'amanhã'",
  E01: "Manda foto",
  E02: "Só um emoji",
  F01: "Diz 'me passa pra sexta'",
  F02: "Pergunta de nota fiscal",
  F03: "Cumprimenta 'oi pessoal'",
  F04: "Não gostou do horário",
  F05: "Confirma em três balões",
  F06: "Quer cancelar sem ter horário",
  F07: "Pergunta de atraso",
  F08: "Pergunta de parcelamento",
  F09: "Pergunta horário de funcionamento",
  F10: "Desiste no 'posso marcar?'",
  F11: "Pergunta se é robô e já pede",
  F12: "Confirma com outra hora",
  F13: "Dia sem data ('quarta')",
};

/** Conversas decididas antes do assistente, provadas onde a decisão mora. */
const EM_OUTRO_ARQUIVO: Record<string, readonly [string, string]> = {
  D05: [
    "../graph/handoff-notice.test.ts",
    "a profissional que assume no meio do turno continua calando a IA",
  ],
  E01: [
    "audio-and-media-routing.eval.test.ts",
    "política: imagem com IA elegível pausa para a profissional",
  ],
};

const pasta = dirname(fileURLToPath(import.meta.url));
const le = (arquivo: string) => readFileSync(join(pasta, arquivo), "utf8");

describe("cobertura das conversas simuladas", () => {
  it("são as 59 da bateria", () => {
    expect(Object.keys(CONVERSAS)).toHaveLength(59);
  });

  it("toda conversa tem teste sem rede", () => {
    const evals = le("conversas-simuladas.eval.test.ts");
    const semTeste = Object.entries(CONVERSAS)
      .filter(([codigo]) => {
        const outro = EM_OUTRO_ARQUIVO[codigo];
        if (outro) return !le(outro[0]).includes(outro[1]);
        return !evals.includes(`"${codigo} · `) && !evals.includes(`["${codigo}"`) &&
          !evals.includes(`"${codigo}",`);
      })
      .map(([codigo, titulo]) => `${codigo} ${titulo}`);
    expect(semTeste).toEqual([]);
  });
});
