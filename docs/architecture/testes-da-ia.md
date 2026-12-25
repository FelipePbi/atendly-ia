# Testes da IA de atendimento

Como a IA do Avenly é testada, o que cada camada prova e em que pé está. Regra
de produto fica no vault (`01-Regras/03-IA-e-Conversas.md`); a decisão das
conferências é a [D-216](../migration/DECISIONS.md).

## Estado em 25/12/2026

| Camada | Situação |
| --- | --- |
| Testes e evals sem rede | verdes; cobrem as 59 conversas |
| Bateria com o modelo de verdade | **parada**: o crédito da OpenAI acabou depois da rodada 21 |

**Última rodada completa (21):** Equilibrada 59 de 59, Descontraída 59 de 59,
Profissional 58 de 59. A falha foi a A10: a cliente trocou de serviço e de dia,
e o "sim" gravou o pedido antigo.

**Mudou depois da rodada 21 e ainda não foi visto com o modelo de verdade:**

- o "sim" não grava rascunho de outro dia ou de outro serviço (a falha da A10);
- "pode marcar às 11h30 então" não grava as 11h que estavam preparadas;
- horário de um dia que ninguém consultou não sai, nem se o modelo insistir;
- valor e hora dos exemplos do prompt deixam de valer como prova;
- "unha de gel" não é preparada como manicure;
- quem pergunta de um serviço que o negócio não faz recebe resposta, mesmo se o
  modelo se calar;
- com remarcação ou cancelamento aberto, o aviso interno manda confirmar pela
  ferramenta certa, e "pode remarcar" é lido como sim.

Os seis últimos foram achados pelos próprios evals, sem gastar crédito.

**Para retomar:** com crédito na conta da OpenAI, rodar a bateria nos três
estilos, ler as respostas e atualizar esta seção. Sem crédito, o modelo responde
`429 credit_balance_exhausted`, e a cliente recebe só "A profissional vai
continuar seu atendimento por aqui, tá?".

## Camada 1: testes e evals, sem rede e sem custo

Rodam em todo `npm test` de `apps/ai-orchestrator`. O modelo é um dublê que
segue um roteiro; o resto (assistente, ferramentas, conferências) é o de verdade.

| Arquivo | O que prova |
| --- | --- |
| `tests/evals/conversas-simuladas.eval.test.ts` | cada conversa (A01 a F13), com a resposta errada que o modelo deu, palavra por palavra, insistida; confere o que chega na cliente e o que fica na agenda |
| `tests/evals/cobertura-conversas.eval.test.ts` | nenhuma das 59 conversas ficou sem teste |
| `tests/evals/respostas-aprovadas.eval.test.ts` | as 254 respostas boas da rodada 21 passam pelas conferências sem mudar uma letra |
| `tests/evals/reply-review.eval.test.ts` | o aviso volta ao modelo uma vez e, se ele insistir, sai o texto seguro |
| `tests/tools/availability-request.test.ts` | o que as ferramentas recusam: dia, hora ou serviço que a cliente não pediu |
| `tests/assistant/reply-review.test.ts`, `tests/lib/business-calendar.test.ts` | cada leitura de texto, isolada |

`tests/evals/support/studio-bela.ts` é o negócio das conversas: catálogo, horários
e uma agenda que guarda estado. `insiste` faz o dublê repetir o erro por mais
avisos que receba, então o eval não depende de quantas vezes o servidor avisa.

**Conferido em 25/12/2026:** 38 travas desligadas, uma por vez, numa cópia do
código. Todas derrubaram pelo menos um teste.

**O que esta camada não prova:** que o modelo escolhe bem sozinho. Indicar um
serviço, reconhecer uma conversa pessoal ou acertar o tom só aparece com o
modelo de verdade.

### Erro novo em conversa real

1. Copiar a mensagem da cliente e a resposta errada para um caso em
   `conversas-simuladas.eval.test.ts`, com o erro em `insiste`.
2. Ver o caso falhar e corrigir com trava no código. Regra só no prompt não
   segurou o mesmo erro em rodadas seguidas.
3. Rodar `respostas-aprovadas`: trava que mexe em resposta boa está larga demais.
4. Erro novo que nenhuma das 59 conversas cobre ganha um código novo em
   `cobertura-conversas.eval.test.ts`.

## Camada 2: bateria com o modelo de verdade, gasta crédito

Um cliente simulado conversa com a IA real, com relógio controlado, agenda
isolada e WhatsApp falso: nada sai para ninguém. Roda à mão, fora do Git, na
máquina do Felipe:

```bash
docker start avenly-sim-pg avenly-sim-pg-2 avenly-sim-pg-3
cd qa/simulador-ia
sh tres.sh rodada-22                          # os três estilos, uns 3 minutos
node ver.mjs rodada-22-equilibrada erros      # só as falhas
node le.mjs rodada-22-equilibrada             # todas as respostas, para ler
node registro.mjs 22                          # atualiza qa/CONVERSAS-IA.md
```

- São 177 conversas por rodada. Umas 40 baterias numa noite zeraram o crédito.
- O modelo varia: a mesma conversa passa numa rodada e falha na outra. Rodada
  limpa não dispensa a leitura; parte das falhas era da régua, não da IA.
- Suíte de testes ou commit rodando junto atrapalha o simulador e gera falha
  falsa.

`qa/CONVERSAS-IA.md` guarda o resultado de cada conversa nas 21 rodadas, com as
transcrições da última.
