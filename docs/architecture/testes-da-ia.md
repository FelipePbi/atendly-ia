# Testes da IA de atendimento

Como a IA do Avenly é testada, o que cada camada prova e em que pé está. Regra
de produto fica no vault (`01-Regras/03-IA-e-Conversas.md`); a decisão das
conferências é a [D-216](../migration/DECISIONS.md).

## Estado em 27/12/2026

| Camada | Situação |
| --- | --- |
| Testes e evals sem rede | verdes; cobrem as 59 conversas da OpenAI e os erros do modelo local |
| Bateria com o modelo local | 86 conversas (as 59 e 27 adversas) nos três estilos; ver abaixo |
| Bateria com a OpenAI | `gpt-6-luna`: 250 de 258 em 27/12/2026 (84, 82 e 84), cerca de US$ 0,49; antes, `gpt-5.4-mini`: 176 de 177 |
| Depois da [D-234](../migration/DECISIONS.md) | `gpt-6-luna`: 284 de 288 em 27/12/2026 (95, 95 e 94 de 96), cerca de US$ 0,61; nas 86 de antes, 257 de 258. As falhas foram corrigidas depois e têm eval |
| Pedido fora do padrão ([D-237](../migration/DECISIONS.md)) | `gpt-6-luna`: 9 conversas (Q01 a Q09), da pergunta à profissional até marcar |
| Resposta a uma cobrança ([D-244](../migration/DECISIONS.md)) | `gpt-6-luna`: 6 de 6 (V01 a V06) em 27/12/2026, cerca de US$ 0,01 |

### Modelo local (`qwen3.5:4b`, reserva da [D-232](../migration/DECISIONS.md))

Conversas certas, de 86 em cada estilo:

| Rodada | Equilibrada | Descontraída | Profissional | Total |
| --- | --- | --- | --- | --- |
| 1, antes das correções | 47 | 40 | 51 | 138 de 258 |
| 2 | 61 | 47 | 61 | 169 de 258 |
| 3 | 78 | 67 | 71 | 216 de 258 |
| 4 | 75 | 73 | 78 | 226 de 258 |
| 5 | 77 | 73 | 77 | 227 de 258 |

Entre as rodadas a régua também foi corrigida: ela reprovava respostas boas.
Parte da melhora vem daí. O modelo é pequeno e varia: a mesma conversa passa numa
rodada e falha na outra. Nota do modelo local não vale para a OpenAI, e o
contrário também não.

A nota estabilizou entre a 4 e a 5. A leitura das falhas da 5 achou um defeito do
sistema: `customerId` vazio derrubava a confirmação de um horário já aceito. Foi
corrigido depois da rodada e tem eval (A14). O que resta varia de uma rodada para
outra: dois serviços em dias diferentes na mesma mensagem (G08), troca de serviço
na hora de confirmar (G25) e pedido no meio de conversa pessoal (C08).

### OpenAI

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
`429 credit_balance_exhausted`; quem responde é a reserva local, onde houver, ou
a cliente recebe só "A profissional vai continuar seu atendimento por aqui, tá?".

O `gpt-6-luna` ([D-233](../migration/DECISIONS.md)) já rodou as 86 conversas
antes e depois da D-234, e é o modelo de produção. Com as dez no ritmo real, as
nove de pedido fora do padrão e as seis de cobrança, o simulador tem 111.

## Camada 1: testes e evals, sem rede e sem custo

Rodam em todo `npm test` de `apps/ai-orchestrator`. O modelo é um dublê que
segue um roteiro; o resto (assistente, ferramentas, conferências) é o de verdade.

| Arquivo | O que prova |
| --- | --- |
| `tests/evals/conversas-simuladas.eval.test.ts` | cada conversa (A01 a F13), com a resposta errada que o modelo deu, palavra por palavra, insistida; confere o que chega na cliente e o que fica na agenda |
| `tests/evals/modelo-local.eval.test.ts` | os erros do modelo local e do gpt-6-luna, do mesmo jeito: a resposta errada, insistida |
| `tests/evals/conversa-real.eval.test.ts` | como cliente e profissional escrevem de verdade (D-234): o sim, o dia, a remarcação e o tamanho da resposta |
| `tests/evals/fora-do-padrao.eval.test.ts` | pedido que só a profissional decide vira pergunta, sem parar a conversa, e a presença confirmada pode ser dita (D-237, D-238) |
| `tests/charges/charge-message.test.ts` | a cobrança sai uma vez, respeita as travas e entra no contexto da conversa sem deixar a IA confirmar pagamento (D-244) |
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

### Com o modelo local, sem custo

Precisa do Ollama ligado na porta 11434, com `qwen3.5:4b`. Roda uma conversa por
vez, cerca de 30 minutos por estilo:

```bash
docker start avenly-sim-pg
cd qa/simulador-ia
export SIM_MODEL=qwen3.5:4b SIM_CONC=1 SIM_MAX=240000
node roda.mjs --saida local-6-equilibrada
node roda.mjs --tom CASUAL --saida local-6-descontraida
node roda.mjs --tom PROFESSIONAL --saida local-6-profissional
node ver.mjs local-6-equilibrada erros
node registro-local.mjs 1 2 3 4 5 6           # atualiza qa/CONVERSAS-IA-LOCAL.md
```

`qa/CONVERSAS-IA.md` guarda o resultado de cada conversa nas 21 rodadas, com as
transcrições da última.
