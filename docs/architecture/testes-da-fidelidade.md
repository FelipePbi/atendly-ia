# Testes da Fidelidade

Como provar, na própria máquina, o cartão, a área da cliente, a conversa e as funções por conta (D-247, D-248). Nada sai para a rede: o WhatsApp é falso, e o modelo de linguagem é o local.

## Simulação de ponta a ponta

`scripts/loyalty-simulation.mjs` sobe BFF, agenda e IA de verdade, com bancos descartáveis cujo dono não é superusuário, e percorre os cenários pelas rotas do produto. Precisa de um PostgreSQL em loopback em `BFF_TEST_DATABASE_URL`, com ou sem pgvector.

| Comando | O que faz |
| --- | --- |
| `node scripts/loyalty-simulation.mjs` | 41 cenários de regra, em cerca de 40 segundos |
| `node scripts/loyalty-simulation.mjs --conversa` | 4 conversas com o modelo do Ollama (`SIM_MODEL`, padrão `qwen3.5:4b`), sem custo |
| `node scripts/loyalty-simulation.mjs --conversa --so=<texto>` | só a conversa cujo nome tem o texto |
| `node scripts/loyalty-simulation.mjs --tela` | monta um estúdio com movimento e deixa os serviços no ar; imprime endereços e acessos |

`SIM_REPORT=<arquivo>` grava o resultado em Markdown. Para abrir as telas, suba com `SIM_BFF_PORT=3999 SIM_APP_ORIGIN=http://localhost:3977 SIM_ADMIN_ORIGIN=http://localhost:3978`, e o app e o admin com `next dev` nessas portas e `NEXT_PUBLIC_BFF_URL=http://localhost:3999`.

Uma simulação por vez no mesmo PostgreSQL: cada uma troca a senha do papel que usa.

## O que está coberto

| Assunto | Cenários |
| --- | --- |
| Função por conta | sem ela nada existe; ligar para uma não liga para a vizinha; aviso só para quem mudou; desligar cala rotas, página, lembrete e IA; ligar de novo devolve os selos; registro e autor na administração |
| Montagem | tela vazia; regra impossível e serviço de outra conta recusados; salvar igual não cria versão |
| Selos | visita e volta no prazo; 7 dias sim, 8 não; adiamento pela profissional e pela cliente; duas no mesmo dia; mãe e filho; visita de hoje; cancelada, falta e falta marcada depois; serviço que não conta; selos iniciais; varreduras simultâneas; correção à mão; vencimento em 12 meses |
| Prêmio | completar e recomeçar; serviço de graça fora do faturamento, e desfazer; um por visita; só com serviço pago; dois usos ao mesmo tempo; de outra cliente; vencido; cancelar devolve; falta depois; desconto |
| Mudança de regra | cartão aberto na regra antiga; desligar o programa; tirar e trazer de volta; previsão do mês |
| Área da cliente | lista fechada, sem preço, telefone, nota nem serviço discreto; só consulta; link trocado, inventado, de quem saiu, de conta sem a função e suspensa respondem igual; responsável e dependente; limite por IP |
| Lembrete | linha dos selos; link só na primeira vez, a 1 visita e com prêmio liberado; linha desligada; quem saiu; dependente com número próprio |
| Retorno | linha do prêmio para quem está a 1 visita, com a aprovação e o ritmo de sempre |
| Conversa | pergunta dos selos; link que abre a página dela; sair pela mensagem pronta; marcar usando o prêmio; conta sem Fidelidade |
| Isolamento | outra conta com a função não alcança cliente, prêmio nem link |

No navegador, em 2026-12-29: administração em lote e no detalhe, menu que muda sozinho em até 45 segundos, aviso na central, montagem, perfil, etiqueta no Início, atendimento, serviço discreto, página da cliente no celular e a tela aberta que sai quando a função é desligada.

**Indique e ganhe não tem cenário: ainda não existe no código.** A Carteira do Google também não.

## O que a simulação já pegou

Os quatro passavam nos testes de cada serviço, porque cada lado era provado com o outro simulado:

1. ligar a função falhava sempre: a agenda respondia num formato que o BFF não lia;
2. "quantos selos tenho no cartão?" virava "não tenho essa informação": a trava de fatos lia "cartão" como forma de pagamento;
3. "usar meu prêmio da hidratação" era recusado até a conversa cair para a profissional;
4. a IA dizia que registrou a saída do programa sem registrar.

Cada um ganhou teste de regressão.

## Limites

- O modelo local é menor que o de produção. As conversas provam o encadeamento e as travas, não o tom.
- As visitas passadas são gravadas direto no banco: não há como atender alguém três meses atrás pela tela.

## Isolamento sem Docker

`node scripts/tenant-isolation-rehearsal.mjs --sem-pgvector` roda o ensaio completo de isolamento num PostgreSQL sem a extensão. O gate `validate:integration` continua exigindo pgvector.
