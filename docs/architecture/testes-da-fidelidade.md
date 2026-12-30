# Testes da Fidelidade

Como provar, na própria máquina, o cartão, a área da cliente, a conversa e o indique e ganhe e as funções por conta (D-247 a D-250). Nada sai para a rede: o WhatsApp é falso, e o modelo de linguagem é o local.

## Simulação de ponta a ponta

`scripts/loyalty-simulation.mjs` sobe BFF, agenda e IA de verdade, com bancos descartáveis cujo dono não é superusuário, e percorre os cenários pelas rotas do produto. Precisa de um PostgreSQL em loopback em `BFF_TEST_DATABASE_URL`, com ou sem pgvector.

| Comando | O que faz |
| --- | --- |
| `node scripts/loyalty-simulation.mjs` | 100 cenários de regra, em cerca de 1 minuto |
| `node scripts/loyalty-simulation.mjs --conversa` | 9 conversas com o modelo do Ollama (`SIM_MODEL`, padrão `qwen3.5:4b`), sem custo |
| `node scripts/loyalty-simulation.mjs --conversa --so=<texto>` | só a conversa cujo nome tem o texto |
| `node scripts/loyalty-simulation.mjs --tela` | monta um estúdio com movimento e deixa os serviços no ar; imprime endereços e acessos |

`SIM_REPORT=<arquivo>` grava o resultado em Markdown. Para abrir as telas, suba com `SIM_BFF_PORT=3999 SIM_APP_ORIGIN=http://localhost:3977 SIM_ADMIN_ORIGIN=http://localhost:3978`, e o app e o admin com `next dev` nessas portas e `NEXT_PUBLIC_BFF_URL=http://localhost:3999`.

Uma simulação por vez no mesmo PostgreSQL, e nunca junto do ensaio de isolamento: cada um troca a senha do papel que usa.

O servidor precisa rodar em UTC, como a imagem de produção (`-c timezone=UTC`). O Prisma ignora o fuso ao ler `now()`: num servidor em São Paulo o relógio fica 3 horas atrasado, e entre meia-noite e 3h os cenários do dia falham.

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
| Indique e ganhe: recompensa e convite | sem recompensa nada muda; quatro tipos e os impossíveis; convite sempre igual, que só mostra a oferta; inventado, de quem saiu e desligado respondem igual; a amiga usa na primeira visita e quem indicou só ganha depois |
| Indique e ganhe: código | um por cliente, também na área dela; maiúscula, espaço e só os números depois do nome; duas Marias; errado, inventado e o dela mesma; a profissional anota por ele |
| Indique e ganhe: registro | "a Maria me indicou" com duas Marias; "não reconheço"; vale a primeira; ela mesma, a família e telefone já atendido; até 30 dias depois; pergunta do Início e "ninguém"; etiqueta do atendimento |
| Indique e ganhe: prêmio | um por visita com o do cartão; três amigas, três prêmios; falta marcada depois; selos dos dois lados; mudar ou desligar a regra; desfazer; só a indicação ligada |
| Engano no selo | o mesmo pedido seis vezes; resposta perdida e número trocado; cancelar duas vezes juntas; sem motivo; selo de visita na varredura e na falta; o que completou o cartão; prêmio reservado e prêmio usado; junto com a varredura |
| Pressa nas telas | salvar a regra três vezes; link e código pedidos cinco vezes; serviço grátis tirado e incluído na edição |
| Era a outra Maria | antes e depois da visita; prêmio já usado; dois toques; trocas impossíveis; a IA e a cliente não trocam; duas pessoas respondendo juntas; texto com HTML |
| Duas funções | as quatro combinações, em rotas, página, IA e lembrete; ligar e desligar quase juntos; religar devolve tudo |
| Retrospectiva | sem a função; o ano, o mês e o serviço; a IA acha o número; a profissional esconde; as outras funções não mudam |
| Medição | quem adianta e quem atrasa; a administração lê sem nome; conta que nunca ligou |
| Conversa | pergunta dos selos; link que abre a página dela; sair pela mensagem pronta; marcar usando o prêmio; convite que registra, conta a oferta e reserva o desconto; indicação pelo nome, sem confirmar quem é cliente; a IA pede o código, e ele libera o desconto; sem código, basta o nome; cliente que pede o convite; conta sem Fidelidade |
| Isolamento | outra conta com a função não alcança cliente, prêmio nem link |

No navegador, em 2026-12-29: administração em lote e no detalhe, menu que muda sozinho em até 45 segundos, aviso na central, montagem, perfil, etiqueta no Início, atendimento, serviço discreto, página da cliente no celular e a tela aberta que sai quando a função é desligada. Do indique e ganhe: as duas perguntas do Início, a tela de indicações, a recompensa, o perfil, o atendimento, a área da cliente e a página do convite, em celular e computador. Da D-250: toque duplo com rede lenta, resposta perdida e nova tentativa, duas abas cancelando o mesmo selo, página sem internet, e administração, profissional e cliente abertas juntas enquanto as funções mudam.

A Carteira do Google não tem cenário: ainda não existe no código.

## O que a simulação já pegou

Todos passavam nos testes de cada serviço, porque cada lado era provado com o outro simulado:

1. ligar a função falhava sempre: a agenda respondia num formato que o BFF não lia;
2. "quantos selos tenho no cartão?" virava "não tenho essa informação": a trava de fatos lia "cartão" como forma de pagamento;
3. "usar meu prêmio da hidratação" era recusado até a conversa cair para a profissional;
4. a IA dizia que registrou a saída do programa sem registrar;
5. a amiga cadastrada depois da conversa ficava até dez minutos sem o desconto;
6. salvar o cartão ou a recompensa com alterações deixava a tela parada: a guarda de "sair sem salvar" desfazia a navegação;
7. a tela dizia que a amiga veio no dia da varredura, e não no da visita;
8. a IA esquecia de contar a oferta do convite em uma de três conversas: agora o código a acrescenta;
9. a IA chamava a profissional para decidir um "desconto" que era o prêmio já reservado;
10. "02/01" dito em dezembro era procurado no janeiro que já passou (D-251);
11. com só o indique e ganhe ligado, a tela da recompensa não abria: pedia a regra do cartão, que não existe para essa conta.

Cada um ganhou teste de regressão.

## Logo (D-252)

- **Servidor**, em `apps/bff/tests/business-logo.integration.test.ts`: outro arquivo com o nome trocado, imagem cortada, grande demais, endereço de fora, texto depois da imagem, toque duplo, outro negócio, função desligada e exclusão da conta.
- **Telas**, em `apps/frontend/tests/logo-do-negocio.test.tsx`: envio, troca, retirada, erro, rede caída, imagem que não abre e o fundo da logo recortada.
- **Navegador**, à mão em 2026-12-30: foto de 12 MP, foto deitada, dado de localização escondido, logo branca, logo comprida, rede lenta, teclado, tema escuro, 360 a 1366 de largura.

## Visual (D-254)

- `apps/frontend/tests/visual-do-cartao.test.tsx`: contraste de tinta, linha, título, botão e link em todos os modelos, metais e temas, também com cores difíceis (preto, branco, amarelo puro); cada opção tem o arquivo que pede; o estúdio pelo teclado e com rede caída.
- `apps/bff/tests/business-logo.integration.test.ts`: visual e capa por negócio, e escolha fora da lista recusada.
- `apps/frontend/tests/area-da-cliente.test.tsx`: sem suporte ou com menos movimento, tudo visível e parado; com suporte, toda cena recebe os números, e a conta vale também dentro da prévia.
- **Navegador**, em 2026-12-30: 360, 390, 1280 e 1366 de largura, nome comprido. Rolando, sem placa de vídeo e em tela densa: 60 quadros por segundo, e perto de 51 com o processador 4 vezes mais lento. Só no Chromium.

## Limites

- O modelo local é menor que o de produção. As conversas provam o encadeamento e as travas, não o tom.
- As visitas passadas são gravadas direto no banco: não há como atender alguém três meses atrás pela tela.

## Isolamento sem Docker

`node scripts/tenant-isolation-rehearsal.mjs --sem-pgvector` roda o ensaio completo de isolamento num PostgreSQL sem a extensão. O gate `validate:integration` continua exigindo pgvector.
