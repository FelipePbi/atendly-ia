# Fidelidade: cartão, área da cliente e indicação

**Status:** desenho confirmado com o usuário em 2026-12-29 ([[../../migration/DECISIONS#D-247|D-247]]). **Implementado, só para quem a administração libera** ([[00-Produto/06-Area-Administrativa#Funções]])**:** o cartão, a tela da profissional, a área da cliente, a conversa (IA, lembrete, Retorno e saída pelo WhatsApp) e o indique e ganhe ([[../../migration/DECISIONS#D-249|D-249]]). A medição do teste também ([[../../migration/DECISIONS#D-250|D-250]]). **Ainda não:** a Carteira do Google. Esta nota descreve o produto inteiro; o plano técnico da primeira etapa está em `docs/architecture/plano-fidelidade-etapa-1.md`.

"Cliente" aqui é quem a profissional atende, não quem assina a Avenly.

## Objetivo

Fazer a cliente voltar em menos dias. O cartão vem primeiro, porque a Avenly já tem o histórico de quem é cliente. A indicação, que traz gente nova, vem depois.

São quatro partes:

1. **Cartão fidelidade.**
2. **Área da cliente**, uma página pessoal só de consulta.
3. **Indique e ganhe.**
4. **Fidelidade**, o lugar da profissional dentro da Avenly.

As mensagens que chamam a cliente de volta continuam em [[02-Fluxos/06-Retorno-de-Clientes]], com as mesmas regras e a mesma aprovação.

## 1. Cartão fidelidade

### Quem participa

- Toda cliente entra sozinha, sem cadastro nem aceite. A profissional pode tirar alguém.
- O selo começa a contar mesmo antes de a cliente saber. Ela descobre no próximo lembrete ou quando recebe o link.
- **Sair é fácil:** um link discreto no fim da página abre o WhatsApp com "não quero mais participar". A IA registra na hora, a contagem para e a página fecha. Se ela voltar atrás, os selos antigos continuam lá até vencerem.

### Como ganha selo

- **1 selo por visita concluída**, mesmo com vários serviços, e só nos serviços que contam. Ninguém lê QR Code.
- **Mais 1 por voltar no prazo.** Conta quem vem até 7 dias depois da data esperada, inclusive antes. Se foi a profissional que adiou, vale a data original. Serviço sem prazo cadastrado não dá o extra ([[01-Regras/02-Agenda-e-Agendamentos#Recorrência por serviço]]).
- A mesma pessoa atendida duas vezes no mesmo dia ganha 1 selo.
- **Cartão família:** quem tem responsável confirmado soma no cartão da responsável. Mãe e filho no mesmo dia dão 2 selos, e o prêmio serve para qualquer um dos dois ([[01-Regras/04-Clientes-e-Memoria#Relações entre clientes]]).
- **Selos iniciais**, só no primeiro cartão e só para quem já era cliente: 1 visita anterior dá 1 selo, 2 ou mais dão 2. Cliente nova começa do zero.
- Não há valor mínimo: o valor final é opcional na Avenly, e a regra falharia sem ninguém perceber.
- Selos vencem depois de 12 meses sem visita, prazo igual para todas.

### Engano e repetição

- **O mesmo pedido vale um selo.** Toque duplo, tela lenta ou nova tentativa depois de a internet cair não dão dois.
- **Selo dado por engano se cancela**, no extrato do perfil, sempre com o motivo. Ele não some: fica riscado, com a data e o que ela escreveu, e entra na Atividade. Selo de visita leva junto o extra por voltar no prazo, e não volta sozinho.
- Se o cartão completou por causa do engano, o prêmio ainda não usado cai e o cartão volta a contar. Prêmio já usado não se desfaz por aí.
- Tirar do atendimento o serviço que sairia de graça devolve o prêmio à cliente. Incluir esse serviço depois de usar o prêmio também sai de graça.

### Montagem pela profissional

Três passos, com o cartão aparecendo ao vivo:

1. **Prêmio:** serviço do catálogo ou desconto em reais. Produto não entra, porque a Avenly não controla estoque.
2. **Meta**, com o custo na tela.
3. **Aparência:** o estúdio do cartão ([[../../migration/DECISIONS#D-254|D-254]]). Escolher um dos 16 modelos já resolve; quem quiser troca uma parte por vez: cores, metal, fundo, moldura, ilustração, formato e desenho do selo, textos, letra (Clássica, Maiúsculas, Moderna, Fina ou Cursiva) e lugar da logo. "Surpreenda-me" mistura modelos.

**Logo:** ela escolhe a imagem no celular ou no computador, e a Avenly ajusta o tamanho. Aparece no cartão, no topo da área da cliente e no convite, e vale na hora, também para os cartões abertos. Logo branca com fundo transparente ganha fundo escuro, para não sumir. Quem só tem o indique e ganhe envia a logo na tela da recompensa ([[../../migration/DECISIONS#D-252|D-252]]).

O resto já vem preenchido em "Ajustes", que ela abre se quiser:

| Ajuste | Sugestão |
| --- | --- |
| Serviços que contam | Todos |
| Selo extra por voltar no prazo | 1 |
| Aviso de vencimento dos selos | 30 dias antes |
| Validade do prêmio liberado | 90 dias |
| Linha de selos no lembrete | Ligada |

**A meta sugerida é 10 selos.** O custo aparece para a cliente pontual, que ganha 2 selos por visita, e para a que atrasa. Exemplo com prêmio de R$ 60 e visitas de R$ 90:

| Meta | Cliente pontual | Cliente que atrasa |
| --- | --- | --- |
| 6 selos | 3 visitas, 22% de desconto | 6 visitas, 11% |
| 10 selos | 5 visitas, 13% | 10 visitas, 7% |

No primeiro cartão, os selos iniciais adiantam o prêmio: com meta 10, a pontual fecha em 4 visitas, e o custo sobe para 17%. A tela mostra isso também.

### Prêmio

- Sai **junto de um serviço pago**, como padrão. A profissional pode liberar sozinho.
- **Um prêmio por visita.** Quem tem mais de um escolhe qual usar, e o outro continua guardado, com a validade correndo. A IA avisa qual vence primeiro.
- **Decide-se no agendamento:** a IA oferece o prêmio e já reserva o tempo dele. Na hora também pode, se a profissional tiver espaço.
- A profissional dá baixa no atendimento, e cada prêmio é usado uma vez só.
- A visita em que ela usa o prêmio também dá selo, desde que tenha serviço pago.
- O selo que sobra ao completar um cartão não passa para o próximo.
- O valor do prêmio não entra no Faturamento.
- A IA não inventa prêmio nem promete o que não está liberado.
- A IA só combina prêmio em horário **novo**. Em horário já marcado, ela pergunta à profissional.
- Desconto combinado pela IA fica reservado, sem mexer no valor: o atendimento lembra a profissional de registrar o valor final já com ele.

### Quando algo muda

- **A regra muda:** o cartão aberto termina na regra antiga; o próximo usa a nova.
- **O programa é desligado ou o negócio sai do Pro:** nenhum cartão novo nasce, e os abertos seguem até completar ou vencer. Antes de desligar, a tela avisa: "12 clientes ainda podem completar o cartão".
- **Prêmio já liberado** continua valendo até a validade dele.

### Fraude e correções

A cliente nunca carimba o próprio cartão, o que elimina a maior parte das fraudes. Para o resto:

| Caso | Regra |
| --- | --- |
| Falta que a profissional esqueceu de marcar | O atendimento é concluído sozinho 30 minutos depois do fim. Por isso o selo só sai no fim do dia, e marcar a falta depois remove o selo |
| Falta marcada depois que o cartão completou | Prêmio não usado é cancelado; prêmio já usado fica |
| Print ou cartão emprestado | Não vale nada: o prêmio está ligado à cliente e só a profissional dá baixa |
| Selo colocado ou tirado à mão | Exige motivo e fica no histórico |
| Cancelamento, falta ou remarcação | Não gera selo |

## Como a cliente lembra do cartão

- O **lembrete de horário que já sai** ganha uma linha: "Com essa visita você chega a 5 de 10 selos". Não aumenta o número de mensagens.
- O link vai só em três momentos: na primeira vez, quando falta 1 visita e quando o prêmio libera. Planejado um quarto, quando houver selo surpresa para abrir ([[02-Fluxos/09-Novidades-da-Area-da-Cliente#3. Selo surpresa]]).
- O aviso de selos vencendo aparece na página e nessa mesma linha.
- A IA também comenta quando falta 1 visita.
- A linha e o link só vão para o número da dona do cartão. Quem depende dela e tem número próprio recebe o lembrete sem eles.
- Na conversa, a IA manda o link quando a cliente pede.
- **Não há disparo de lançamento.** A profissional ganha um texto pronto para postar no status ou no Instagram, se quiser.

## 2. Área da cliente

Uma página para cada cliente, aberta por um link só dela, com a cara do negócio: quatro modelos animados (Ateliê, Noturno, Jardim e Vibrante), qualquer cor e uma foto de capa, em Fidelidade > Visual. Sem foto, entra a do modelo. A página conta uma história ao rolar ([[../../migration/DECISIONS#D-256|D-256]]): a capa se abre, a tela segura o cartão enquanto os selos são carimbados um a um, os horários chegam dos lados, a linha das visitas se desenha e uma despedida se acende com o nome dela. O convite da indicação usa o mesmo modelo e a mesma cor. **É só consulta: nada na agenda muda por ali.** Existe quando a profissional liga o cartão ou a indicação. Na administração são duas funções separadas, e a área não tem uma só dela: com qualquer uma ela abre, sem nenhuma ela fecha sozinha, e volta no mesmo link.

### O que ela vê

1. próximos horários: serviço, dia e hora;
2. cartão: selos, quanto falta e prêmios liberados;
3. marcar de novo;
4. indicações: a oferta, o botão de convidar e **quantas** amigas já vieram, sem nomes;
5. histórico: as 10 últimas visitas, com serviço e data, sem faltas nem cancelamentos.

A responsável vê também os horários de quem depende dela. A profissional escolhe quais serviços aparecem só como "Atendimento", por serem íntimos.

### O que nunca aparece

Preço, valor pago, dívida, telefone, observações e tags. A oferta da indicação ("vocês duas ganham R$ 20") aparece, porque é o convite, e não um valor da cliente.

### Marcar, remarcar e cancelar

O botão abre o WhatsApp do negócio com a mensagem pronta, para a cliente só enviar:

> Oi, Studio Bella! Quero marcar Manutenção de novo.

> Oi, Studio Bella! Preciso remarcar meu horário de sexta, 15/01, às 17h30 (Manutenção).

- A IA sugere os horários e conclui pela conversa, com as regras de sempre ([[02-Fluxos/03-Fluxos-de-Agendamento]]).
- **Quem pede é o número que mandou a mensagem, não o que o texto diz.** Alguém com o link da Maria não consegue mexer no horário da Maria pelo próprio celular.
- A página não mostra horários livres.
- Com a IA pausada ou desligada, a mensagem chega à profissional como qualquer outra.

### O link

- É pessoal e impossível de adivinhar. A profissional copia e troca o link no perfil da cliente; trocado, o antigo para de funcionar.
- Abrir o link no perfil já começa o cartão de quem ainda não tem um.
- O link de quem passa a ter responsável confirmado para de abrir: os horários dela aparecem na área da responsável.
- Quem tiver o link consegue ver a página. Por isso ela não mostra nada além do que está acima.
- O link de indicação é **outro** e não mostra nada da cliente.

### Nome do negócio

Aparece **uma vez**, no topo, grande, na letra e na cor do modelo. A capa começa depois dele, então nome comprido nunca encosta na imagem. Nenhum outro texto da página o repete.

### Abertura

Enquanto carrega, a área da cliente mostra um cartão que se carimba, e o convite, um presente. Eles se abrem com confete e a página cresce dali ([[../../migration/DECISIONS#D-264|D-264]]). As bordas do navegador acompanham a cor da página.

### Foto do topo

A profissional escolhe, em Visual > Área da cliente, entre a foto do negócio e **a da cliente** ([[../../migration/DECISIONS#D-263|D-263]]). Com a da cliente, vale a do WhatsApp, buscada na hora e não gravada; sem ela, a imagem do modelo. A cliente pode pôr outra, voltar à do WhatsApp ou não mostrar nenhuma.

### Visual escolhido pela cliente

O modelo e a cor da profissional são o ponto de partida. Numa bolinha discreta no canto de cima, a cliente escolhe outros para a página dela, e troca a foto ([[../../migration/DECISIONS#D-265|D-265]]). Fica salvo, vai junto no convite que ela manda e não muda a página de mais ninguém. Visual e foto são as únicas coisas que ela muda por ali. A profissional pode travar essa escolha em Visual, "Área da cliente": aí todas veem o visual dela, também quem já tinha mudado, e a bolinha só aparece para trocar a foto ([[../../migration/DECISIONS#D-270|D-270]]). Nesse caso a cliente ainda escolhe entre claro e escuro, num sol ou lua no canto. Sem escolher, a página é clara das 6h às 18h e escura à noite, sempre na cor da profissional ([[../../migration/DECISIONS#D-271|D-271]]).

### Cartão sob medida

Em Fidelidade > Visual, ou direto pelo destaque "Área da cliente" no começo da Fidelidade ([[../../migration/DECISIONS#D-261|D-261]]):

- **Imagem dela** (a logo, por exemplo) no lugar da ilustração, com tamanho e lado, e a opção de pintar com o metal do cartão;
- **tamanho** de cada parte, de 50% a 180%, e o **lado** da imagem e dos textos;
- **logo** com tamanho, altura e lado próprios, sem nunca encostar na moldura nem no título ([[../../migration/DECISIONS#D-275|D-275]]);
- **mostrar ou não** o nome do negócio (em marca d'água), o contador e o prêmio.

O que não couber para de crescer ou quebra em linhas: nada encosta na moldura.

### Convite

Na aba "Convite": imagem do modelo, foto de capa, logo, imagem do cartão ou outra foto, e o nome no topo, que pode ser ocultado. As regras ficam no pé, em letra miúda.

### Quem abriu a página

A profissional sabe, de cada cliente, quando ela abriu a própria página, até onde rolou e em quais botões tocou ([[../../migration/DECISIONS#D-260|D-260]]).

- **Onde:** no perfil da cliente, com os 10 últimos acessos, e em Fidelidade, em "Quem abriu a página", com o último acesso de cada uma nos últimos 30 dias.
- **Até onde foi:** só o início, até os próximos horários, até a indicação, até as últimas visitas, ou a página inteira.
- **O que tocou:** Retrospectiva, Criar story, Marcar horário, Remarcar, Cancelar horário, Copiar código, Convidar amiga e Não quero mais participar. **Tocar não é marcar:** o botão só abre a conversa.
- Recarregar, ou voltar em até 30 minutos, é o mesmo acesso.
- A olhada da própria profissional não conta, desde que a Avenly esteja aberta naquele navegador.
- A página não pede senha. O acesso é de quem tem o link, que quase sempre é a cliente, mas pode não ser.
- A cliente é informada pela Política de Privacidade, com o link no fim da página. Não se guarda localização, aparelho nem IP, e o registro some depois de 12 meses.
- A IA não recebe essa informação, e nenhuma mensagem sai por causa dela.

## 3. Indique e ganhe

### Recompensa

A profissional define o que ganha cada lado. A sugestão pronta é **desconto em reais, igual para as duas**, sobre serviço pago: "Você e sua amiga ganham R$ 20". Ela pode trocar por serviço, selos no cartão ou texto livre.

- **A amiga usa já na primeira visita.** É isso que a convence a vir.
- **Quem indicou ganha depois** que a visita da amiga for concluída.
- Tem validade própria, que já vem preenchida com a do cartão, e entra na regra de um prêmio por visita.
- Funciona sem o cartão ligado; só a opção de selos depende dele. Selo entra depois da visita da amiga, dos dois lados.
- **Regra congelada:** a indicação registrada fica com a recompensa daquele dia, mesmo se a profissional mudar ou desligar.
- Falta marcada depois tira de quem indicou o que não foi usado, e a indicação volta a esperar a amiga.

### O código de cada cliente

Cada cliente tem um código só dela, o primeiro nome e quatro números: `MARIA4821`. Serve para o boca a boca: aparece na área da cliente, com "Copiar código", e a profissional o vê em "Presente para amigas", no perfil. É sempre o mesmo. Pedido do usuário em 2026-12-29: só o nome deixava a dúvida de qual Maria era.

### A palavra é "presente"

Nas telas, nas mensagens e na IA, o que a amiga recebe se chama **presente**, nunca convite (pedido do usuário em 2026-12-30, [[../../migration/DECISIONS#D-268|D-268]]). A mensagem que a cliente manda é só "Tenho um presente pra você 🎁" e o link: o nome, a oferta e a imagem aparecem na prévia. Nestas notas, "convite" é o nome interno da mesma coisa. "Convite de retorno" é outra função e continua assim.

### Quatro jeitos de registrar

1. **Link:** a amiga abre uma página com a oferta e um botão, que leva ao WhatsApp do negócio com o código de quem indicou escrito na mensagem, o mesmo que a cliente vê na área dela. No WhatsApp, o link mostra uma prévia com o nome do negócio, a oferta, a imagem e as cores da página ([[../../migration/DECISIONS#D-262|D-262]]). A cliente encontra o convite na área dela ou pede à IA; a profissional copia no perfil.
2. **Código na conversa:** a amiga diz `MARIA4821`, "maria 4821" ou, depois de dizer o nome, só "4821". O benefício entra na hora, sem a profissional conferir. Código que não existe: a IA avisa e aceita o nome.
3. **Só o nome:** a amiga escreve "a Maria me indicou". **A IA pergunta se ela tem o código.** Se não tiver, anota o nome e pergunta à profissional qual Maria foi. Não lista nomes nem confirma para a amiga que alguém é cliente, e a conversa segue sem esperar a resposta.
4. **Na mão:** a profissional anota, pelo código ou buscando a cliente, no Início, no perfil ou no atendimento da amiga.

Quando uma cliente nova é atendida sem indicação registrada, o Início pergunta: "Ana veio pela primeira vez. Alguém indicou?"

### Regras

- telefone que o negócio já atendeu não conta como indicação;
- ninguém indica a si mesma;
- vale a primeira indicação registrada;
- indicação esquecida pode ser anotada até 30 dias depois da primeira visita;
- não há limite de indicações por cliente (planejado um teto mensal de prêmios para quem indica: [[02-Fluxos/09-Novidades-da-Area-da-Cliente#2. Story pronto]]);
- quem é do mesmo cartão família não indica um ao outro;
- a profissional pode **trocar quem indicou** ("era a outra Maria"), pela lista ou pelo código, antes ou depois da visita da amiga. O prêmio que a primeira não usou passa para a certa; o que já usou fica com ela, e a certa recebe o seu. A amiga não perde nada. Só a profissional troca, e fica registrado;
- ela também pode desfazer a indicação: o que não foi usado sai dos dois lados;
- a IA nunca recebe o nome de quem indicou, então não tem como contá-lo à amiga.

## 4. Fidelidade: a área da profissional

O destino "Retorno" do menu passa a se chamar **Fidelidade** e reúne Retorno, Cartão e Indicações. Durante o teste, isso só vale para a conta que está testando.

A tela mostra, nesta ordem:

1. prêmios para usar e quem está a 1 visita;
2. **previsão do mês:** "Em janeiro, 5 prêmios devem sair: cerca de 4 horas e R$ 300", calculada pelos horários já marcados;
3. ranking de quem mais indicou, quem veio por quem e quanto as indicadas já faturaram;
4. com 3 meses de dados, "suas clientes voltam X dias mais cedo".

**Chamar quem está perto e sem horário** abre o Retorno com ela já marcada, e a mensagem ganha a linha "Falta 1 visita para o seu prêmio do cartão fidelidade". Quem não entra em nenhuma lista do Retorno não pode ser chamada, e a tela diz por quê. Não existe um terceiro tipo de mensagem: valem a mesma aprovação e os mesmos limites.

### Nas telas que já existem

| Tela | O que entra |
| --- | --- |
| Perfil da cliente | Selos, prêmios, acessos à página, quem ela indicou, por quem veio, o link da área e a opção de tirar do programa |
| Atendimento | "Tem prêmio", com o botão de usar; "Completa o cartão hoje"; "Veio por indicação de" |
| Início | Só o que pede ação: as etiquetas na agenda do dia e a pergunta da indicação |

Ranking e totais ficam fora do Início, que responde "tem alguma coisa que eu preciso fazer agora?" ([[00-Produto/04-Navegacao-e-Modulos#Home]]).

## Carteira do Google

- O cartão mora na área da cliente e funciona em qualquer celular. A Carteira do Google é uma cópia prática para Android. Se ela falhar, nenhum selo se perde.
- A logo já enviada vai junto. Antes disso, a profissional autoriza a Avenly a usar o nome e a logo no cartão: o Google exige essa autorização de quem emite em nome de outros.
- O cartão avisa só fatos dele, como "selo novo" e "prêmio liberado", nunca promoção. O Google permite no máximo 3 avisos em 24 horas.
- A conta de emissor passa por análise, sem prazo publicado. Até lá, só contas de teste recebem o cartão.

## Ordem de entrega

1. Cartão, área da cliente e tela da profissional.
2. Logo (feita antes, em 2026-12-30) e Carteira do Google.
3. Indique e ganhe.

## Teste

- **Só a conta da namorada do usuário, por 4 meses.** Para as outras contas nada aparece.
- Quatro meses porque, com retorno a cada 21 dias, até a cliente pontual completa o cartão perto do terceiro mês e só usa o prêmio na visita seguinte.
- **Como se mede:** cada cliente é comparada com ela mesma, em dias entre visitas, antes e depois do cartão. Só entra quem tinha pelo menos duas visitas antes. Quem está demorando mais do que costumava conta como demora, mesmo sem ter voltado. O número mostrado é o da cliente do meio: uma só que sumiu não decide o resultado.
- **Onde aparece:** no detalhe da conta, na administração, desde o primeiro dia, com "cedo para concluir" antes de três meses e "só indício" com menos de dez clientes comparadas. Para a profissional, só depois de três meses, em Fidelidade.
- **Deu certo** se as clientes com cartão voltarem pelo menos 10% mais cedo do que elas mesmas voltavam antes. Com poucas clientes o número é só indício, então a opinião da profissional pesa junto.

## Fora por agora

**Apple Wallet**, decidido em 2026-12-29. O contrato da Apple exige que o cartão saia sob a marca de quem assina e proíbe assinar cartão de terceiro. Não está claro se uma plataforma pode emitir para vários negócios: a mesma pergunta, feita no fórum da Apple em dezembro de 2026, estava sem resposta. A Apple pode revogar o certificado a qualquer momento, e os cartões já salvos parariam de funcionar direito. Para retomar, o primeiro passo é uma resposta por escrito da Apple. Custo previsto: US$ 99 por ano.

Também ficam fora: selo em dobro em dia fraco, QR Code no balcão, agendamento dentro da página, pontos, cashback, produto como prêmio, foto enviada como fundo do cartão e mais de um cartão por negócio. Níveis saíram desta lista em 2026-12-30: estão planejados em [[02-Fluxos/09-Novidades-da-Area-da-Cliente]].

O recurso será do plano Pro quando os planos existirem.

## Antes de abrir para todas

A Política de Privacidade e os Termos já têm texto sobre fidelidade, indicação e a página da cliente (versão 0.2, [[../../migration/DECISIONS#D-253|D-253]]). **Falta a revisão jurídica**; as perguntas para ela estão na decisão. O rodapé da página e do convite abre a seção escrita para a cliente.

## De onde veio

A pesquisa, cada pergunta respondida e o que mudou no caminho estão em [[04-Referencia/04-Refinamento-da-Fidelidade]]. Em resumo, plano inicial do usuário (Customer Hub) e observação de três produtos em 2026-12-29:

- **Voltei:** cartão no navegador; a profissional lê o QR Code ou a cliente encosta o celular numa tag. De lá vêm a montagem rápida com cartão ao vivo e os selos iniciais.
- **Torna:** cartão na Apple Wallet e na Google Wallet; a equipe lê o QR Code. De lá vem a ideia do cartão na carteira, sem aplicativo.
- **Booksy:** selo automático por atendimento, dentro do aplicativo deles.

O que não apareceu em nenhum dos três: selo extra por voltar no prazo, IA que conhece o cartão, cartão família e previsão de prêmios pela agenda.

## Relacionado

- [[02-Fluxos/09-Novidades-da-Area-da-Cliente]]: retrospectiva (implementada), story, selo surpresa, níveis e cuidados (planejados)
- [[02-Fluxos/06-Retorno-de-Clientes]]
- [[02-Fluxos/03-Fluxos-de-Agendamento]]
- [[01-Regras/04-Clientes-e-Memoria]]
- [[05-Go-to-Market/02-Oferta-e-Planos]]
