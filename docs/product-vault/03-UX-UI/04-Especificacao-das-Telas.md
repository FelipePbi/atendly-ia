---
title: Especificação das Telas
aliases: [Telas Avenly]
tags: [avenly, telas, ux]
status: vigente
---

# Especificação das Telas

Este documento descreve as principais telas do produto, como estão hoje. Regras detalhadas estão nos documentos temáticos.

## Autenticação

### Login

- e-mail;
- senha;
- entrar;
- recuperar senha;
- criar conta.

Quando a sessão acaba no meio do uso, o login diz isso, e quem entra de novo volta à tela em que estava, na mesma aba. "Sair" sempre recomeça no Início.

### Cadastro

- nome;
- e-mail;
- senha;
- aceite de Termos e Política;
- CTA criar conta.

### Recuperar senha

- informar e-mail;
- "Solicitação enviada", com o mesmo texto exista ou não a conta;
- link recebido por e-mail, que abre `Nova senha`;
- link vencido ou já usado: tela própria, com o caminho para pedir outro.

## Onboarding

- Boas-vindas
- Segmento + nome
- Modalidade
- Endereço condicional
- Sistema atual
- Importar agora/depois
- Seleção da origem
- Explicação Minha Agenda
- Credenciais Minha Agenda
- Análise
- Preview
- Conflitos
- Progresso de importação
- Resultado/pendências
- Primeiro serviço
- Serviços adicionais opcional
- Dias de atendimento
- Horários
- Demonstração da IA
- Estilo da IA
- Explicação WhatsApp
- Conexão desktop QR
- Conexão mobile por código
- Contatos ignorados opcional
- Explicação do teste
- Teste em progresso
- Sucesso IA ativa
- Conclusão sem WhatsApp

## Início

### Mobile

- status IA/WhatsApp;
- pendências, com as perguntas da IA primeiro: Sim e Não abrem a mensagem pronta, editável, e só "Enviar" a manda. No Sim fora do horário, dia e hora podem mudar ([[../../migration/DECISIONS#D-237|D-237]]);
- novidades das clientes: quem confirmou, remarcou ou cancelou, até a profissional tocar em "Já vi" ([[../../migration/DECISIONS#D-238|D-238]]);
- cobranças que vencem hoje ou já passaram, até três ([[#Cobranças]]);
- próximos atendimentos;
- faturamento de hoje e da semana ([[#Faturamento no Início]]).

### Desktop

Pode adicionar mais contexto e métricas simples.

### Faturamento no Início

O Início mostra o dinheiro por trás de cada número, na mesma ordem de leitura (IA → hoje → semana → mês), em duas direções ([[../../migration/DECISIONS#D-201|D-201]], quadro `Home-Faturamento.dc.html`). Um seletor discreto ao lado do sino troca entre elas; a escolha fica lembrada na aba e a troca entra com a mesma coreografia de abertura do Início.

**Painel do dia** (padrão):

- logo abaixo da faixa da IA, um painel no tom claro da cor de destaque (acompanha o tema escolhido e o escuro, como as barras e destaques de faturamento) com o faturado de hoje em número grande, "N de M atendimentos", a variação contra **ontem a esta hora** e o total do dia se tudo confirmar, numa barra do que já entrou e do que ainda vem; abaixo, dois indicadores que dividem a largura em partes iguais: "A entrar" (agendados pela frente) e "Pela IA" (marcado pela IA, faturado e a entrar, com a parte do dia). O ticket médio do quadro saiu a pedido do usuário (D-201);
- no celular, **Hoje** e **Semana** alternam de verdade (a escolha fica lembrada); a semana mostra o faturado, a variação contra a semana passada até o mesmo dia e hora, uma coluna por dia (o faturado embaixo, o a entrar em cima, o valor escrito e "hoje" no dia corrente), "A entrar" e "Pela IA". O rodapé do painel é o mês, que abre o Faturamento;
- no tablet e no desktop o painel abre em três zonas lado a lado — hoje, semana e mês — sem alternar nada; entre 768 e 1023 px o mês desce para baixo das outras duas;
- abaixo do painel: no celular e no tablet, só os **Próximos** atendimentos; no desktop, a agenda de hoje inteira, com os concluídos rebaixados e o marcador "agora". No tablet e no desktop, ao lado, o bloco **O que a IA fez por você** da semana, com a manchete "A IA marcou R$ X dos seus R$ Y nesta semana." e os destaques de [[#Faturamento]]; no desktop também "Desde que você começou…".

**Agenda que fatura**:

- o dinheiro vira atributo do dia: o cabeçalho de "Hoje" ganha "R$ X faturado · R$ Y a entrar" com a variação e a barra do dia, e cada atendimento mostra o valor (o final registrado ou o preço fixo combinado; sem preço fixo, só o estado);
- no celular, dois ou mais concluídos antes de "agora" se recolhem numa linha ("3 concluídos até 12:30", os nomes e o total faturado), que abre os atendimentos ao toque;
- semana em colunas e o mês abaixo da agenda no celular; no tablet e no desktop, numa coluna à direita, com "O que a IA fez por você" sem manchete e "Ver faturamento completo".

Regras das duas direções:

- o mês mostra só o que já entrou e o que está marcado pela frente ("R$ X a entrar até o fim do mês · faltam N dias"; no desktop do painel, também o dia da semana mais forte). **Sem meta mensal e sem projeção**: o app não guarda meta e projeção seria valor estimado;
- a variação só aparece quando já houve faturamento e há com o que comparar;
- no desktop, com a IA ativa, a faixa da IA sai do conteúdo (ela já vive na sidebar) e a saudação carrega "N conversas hoje, M aguardam você"; qualquer outro estado da faixa continua no conteúdo. No tablet, "M aguardam você" entra na linha da IA ativa;
- "Precisa da sua atenção" e o checklist "Ative sua IA" continuam logo abaixo da faixa; com pendências, a agenda lista só quem está sendo atendida agora e quem ainda vem;
- "Precisa da sua atenção" lista só quem ainda espera, a mais antiga primeiro, com o motivo em português e o tempo contado desde que a IA passou a conversa. Mostra até 5 e, com mais gente esperando, "Ver todas as N conversas que aguardam você". Conversa já assumida não aparece nem entra em "N aguardam você";
- a variação fica sempre ao lado do faturado, que é o que ela compara, nunca do total com o a entrar;
- a leitura é a mesma do Faturamento (hoje, semana e mês) e fica lembrada na aba; a que falhar tira da tela só o que dependia dela — a agenda continua.

### Carregamento

- sem esqueleto: enquanto a primeira leitura não chega, a área do conteúdo fica vazia; se passar de ~150 ms, aparece o "A" animado no centro (o carregamento padrão);
- quando o dado chega, o painel entra com fade curto, também com movimento reduzido (só opacidade);
- voltar ao Início mostra na hora a última leitura da aba, sem fade, e a revalida no lugar;
- com a tela aberta, o Início relê ao voltar para a aba e a cada minuto, então o que a IA marca aparece sozinho e a virada do dia troca a agenda;
- uma leitura do estado da IA que falha não muda a tela; só depois de três falhas seguidas ela diz que não conseguiu confirmar, e nunca abre o checklist por isso.

## Agenda

### Agenda — visualização Dia

O Dia é uma grade das 24 horas, como numa agenda de papel: tocar em qualquer espaço vazio abre a criação com dia e hora preenchidos, no quarto de hora tocado. Fora do expediente a grade fica sombreada, mas continua clicável. Só a grade rola ([[../../migration/DECISIONS#D-240|D-240]]). Na Semana, o toque no vazio cai no quarto de hora ([[../../migration/DECISIONS#D-236|D-236]]).

- seletor de data;
- atendimentos na altura do horário, com o estado "Agendado" até a cliente confirmar ([[../../migration/DECISIONS#D-242|D-242]]);
- prioridade e default no mobile;
- solução adequada a espaços estreitos, sem comprimir a grade das telas maiores;
- o atendimento aberto ao lado (painel ou detalhe) fica destacado na lista, não só pela cor.

### Agenda — visualização Semana

- compromissos distribuídos entre os dias;
- todas as horas no eixo, de duas em duas em destaque e as do meio mais leves, com uma linha para cada uma; com o mouse, a grade escreve o horário exato que o clique vai abrir;
- possibilidade de ser a visualização padrão em telas maiores;
- adaptação própria para mobile, tablet, notebook e desktop;
- tocar no cabeçalho de um dia escolhe esse dia (coluna destacada) e o resumo abaixo da grade passa a mostrá-lo; `Abrir dia` no resumo é que leva ao Dia.

### Agenda — visualização Mês

- visão macro da distribuição dos agendamentos no mês;
- leitura eficiente também quando houver pouco espaço por evento;
- adaptação própria para mobile, tablet, notebook e desktop.

### Troca de visualização

- seletor entre `Dia`, `Semana` e `Mês`;
- os três modos representam a mesma Agenda, sem criar fluxos separados;
- botão `+`, hold visual e estados dos atendimentos permanecem coerentes entre os modos;
- o voltar do detalhe de um atendimento reabre a Agenda no dia de onde a pessoa saiu (sem origem, no dia do atendimento), na visualização que ela usava.

### Personalização dos dias visíveis

- configuração opcional dos dias da semana exibidos;
- aplicação principalmente em `Semana` e `Mês`;
- redistribuição do espaço entre os dias visíveis;
- possibilidade de voltar a exibir qualquer dia;
- aviso na `Semana` quando um dia oculto tem atendimento ("1 dia oculto com 10 atendimentos"), com `Mostrar` para abrir os dias visíveis;
- indicação clara de que ocultar não altera disponibilidade nem fecha o dia para atendimento.

### Identidade visual do serviço nos eventos

- a cor do serviço, da paleta ou própria, numa faixa ao lado do atendimento;
- serviço sem cor, por exceção, usa o padrão da Agenda;
- representação que preserve a distinção entre atendimento, compromisso, bloqueio, hold `Em confirmação` e estados do agendamento;
- apoio visual adicional à cor para que tipo e estado do evento continuem reconhecíveis.

### Novo evento

Escolha:

- Agendamento
- Bloquear horário: uma tela só, direto no período. "Dia inteiro" fecha a data; com período, é pausa no atendimento ou, com a chave "É um compromisso pessoal", compromisso pessoal (D-169, revisão de 2026-10-12)

O horário extra (disponibilidade fora do horário de sempre) não aparece aqui. Ele fica em Configurações > Agenda.

### Novo/editar agendamento

- cliente;
- serviços;
- data;
- horário;
- duração quando excepcional;
- preço quando necessário;
- observações;
- notificar cliente quando alteração relevante.

Se o nome digitado é igual ao de alguém já cadastrado, a tela mostra o cadastro e pergunta quem é; cadastrar outra pessoa com o mesmo nome continua possível, num toque próprio.

Cliente escolhida com pagamento em aberto: um aviso logo abaixo diz quanto e desde quando, com `Recebi`. Não impede de marcar ([[#Cobranças]]).

Um agendamento marcado abre "Editar" com serviços, duração, dia e hora juntos ([[../../migration/DECISIONS#D-236|D-236]]).

O novo agendamento tem três passos ([[../../migration/DECISIONS#D-258|D-258]]), cada um com a tela inteira:

1. **Cliente:** busca e as 12 atendidas por último. Tocar numa delas já leva ao próximo passo. Nome que não existe vira cadastro ali, com telefone opcional.
2. **Serviço:** os 11 mais usados dos últimos 90 dias, com duração e preço (no empate, a ordem do catálogo); "Ver outros serviços" abre os demais, com busca, e "Outro, sem cadastro" pede título e duração. Dá para somar vários.
3. **Horário:** os dias numa faixa de quatro semanas, com o calendário num botão, e os horários livres em Manhã, Tarde e Noite. Dia cheio oferece "Ver próximo dia livre". "Outro horário" aceita a hora digitada; fora do expediente ou ocupada, o aviso toma o lugar dos horários e a pessoa decide.

O topo mostra os três passos com o que já foi escolhido, e tocar nele volta para trocar. O rodapé traz o resumo e o botão do passo. O que já vem preenchido (cliente do perfil, dia e hora da Agenda) é aproveitado.

**A tela tem sempre a altura da janela:** topo e rodapé ficam parados, e só o meio rola. As grades enchem a largura, então a sobra vira botão maior, e não espaço vazio.

Com serviço escolhido, "Ajustar duração" (D-207) abre "Duração neste atendimento": uma linha por serviço com − valor + em passos de 5 minutos (5 min a 12 h), o padrão ao lado quando difere ("padrão 40 min") e "Usar padrão". O total, os horários livres, a reserva, o fim no rodapé e a repetição usam a duração ajustada; mudar a duração refaz a escolha do horário. Vale só para este agendamento.

Criar, remarcar e cancelar não mostram a barra da Agenda (Dia/Semana/Mês, setas e "+ Novo"): só a barra do próprio fluxo.

Repetir (D-171): quantos atendimentos (2 a 12) e o intervalo, com o do serviço sugerido. O botão vira "Revisar N agendamentos" e abre a lista de tudo o que será criado, com as datas com conflito ou sem horário em destaque e a opção de pular a data, antes de "Confirmar N agendamentos". Não existe mais tela separada de série de atendimentos.

### Detalhes do agendamento

- data e horário, com o estado: Agendado, Confirmado, Concluído, Cancelado ou Não compareceu;
- enquanto Agendado, "Esperando a cliente confirmar" e `Confirmar presença` ([[../../migration/DECISIONS#D-242|D-242]]);
- cliente, com `Conversa`;
- serviços, com duração e valor;
- lembrete;
- Pagamento, depois que o atendimento começa: "Marcar que ficou devendo" ou o que falta, com `Recebi` ([[../../migration/DECISIONS#D-244|D-244]]);
- observação e histórico de alterações;
- Editar, Remarcar e Cancelar.

Remarcar e Cancelar só aparecem enquanto o agendamento está marcado (Agendado ou Confirmado). Editar aparece também no concluído ([[../../migration/DECISIONS#D-257|D-257]]). Se a cliente não veio, a correção é `Não compareceu`.

Editar um atendimento que já começou mostra "Valor cobrado", que acompanha os serviços: soma o que entrou e tira o que saiu. Digitar por cima vale o digitado, e serviço sem preço fixo pede para conferir. O valor na tela é o que vai para o faturamento. Não há opção de avisar a cliente, e no concluído a data fica travada.

A observação é editada no próprio bloco, em qualquer estado. É anotação interna: a cliente não é avisada e o lembrete não muda; o histórico registra "Observação alterada".

Cliente sem telefone: o detalhe, Remarcar e Cancelar dizem que ela não recebe lembrete nem aviso, no lugar da promessa de envio e da opção de avisar.

Serviço com duração ajustada mostra "Duração ajustada neste agendamento · padrão 40 min" (D-207). Em agendamento marcado com serviço do catálogo, "Ajustar duração" abre um modal centralizado com o mesmo − valor + por serviço e o horário novo (início – fim). Aumentar sobre outro compromisso ou fora do expediente mostra o mesmo aviso de recusa da criação, com "Observação (opcional)" e "Encaixar mesmo assim"; salvo, o fim muda no detalhe e na Agenda, o histórico registra "Duração alterada" (40 min → 1 h) e a cliente não é avisada.

## Conversas

### Lista

Abas:

- Comercial
- Não classificadas
- Pessoal

Cada linha:

- foto de perfil do WhatsApp quando disponível, senão iniciais;
- nome;
- última mensagem;
- horário;
- estado IA/humano;
- destaque de handoff;
- ponto de "não lida" quando há mensagem do cliente que a profissional ainda não viu (D-195);
- com a IA desligada ou o WhatsApp fora, nenhuma conversa diz "IA atendendo"; conversa encerrada diz "Resolvida".

Vêm 50 conversas por vez, com "Mostrar mais" no fim. Quem está em `Aguardando você` aparece sempre, no topo da aba dela, e conta no contador da aba (Comercial e Não classificadas), por mais antiga que seja a última mensagem.

Mensagens novas (D-195):

- o item "Conversas" da sidebar e da barra inferior mostra quantas conversas têm mensagem do cliente ainda não vista (some no zero, "9+" acima de nove); abrir a conversa ou responder a ela (pelo app ou pelo WhatsApp) conta como visto; resposta da IA não;
- em qualquer tela que não seja a própria conversa, uma mensagem nova desce do topo como aviso, no jeito do WhatsApp: nome (ou telefone) e a primeira linha; tocar abre a conversa; some sozinho em cerca de 5 s ou pelo botão de fechar;
- contato em "Ignorar IA" e conversa Pessoal não entram no contador nem no aviso.

Com o chat ao lado (desktop):

- título, busca, abas e nota da aba ficam fixos; só as conversas rolam;
- abrir ou trocar de conversa não recarrega a lista: ela mantém a aba, a busca e a rolagem;
- trocar de conversa não mostra esqueleto: a anterior fica até a nova chegar e a troca é um fade suave. Voltar a uma conversa já aberta é imediato.

### Chat

- mensagens: abre nas mais novas, com "Ver anteriores" no topo; mantém as quebras de linha e os endereços viram link;
- autoria interna discreta;
- áudios e transcrição: o primeiro toque em "Ouvir" já toca; pausar, mudar a posição pela onda (também pelo teclado) e a velocidade (1×, 1,5×, 2×); só um áudio toca por vez;
- imagens em miniatura no balão (quadrada, legenda embaixo), que aparecem sozinhas e ampliam ao clicar; enquanto vêm, o lugar delas fica parado, sem esqueleto piscando;
- figurinhas (inclusive animadas) aparecem sozinhas, fora do balão;
- documentos e vídeos com rótulo, nome e tamanho, abertos por "Ver mídia";
- mídia que o WhatsApp não guarda mais (cerca de 30 dias depois do envio) aparece como "Mídia indisponível" (D-175);
- eventos internos recolhíveis/discretos;
- campo de resposta: cresce com o texto; com teclado físico, Enter envia e Shift+Enter quebra linha (no celular, Enter quebra linha); o rascunho de cada conversa fica guardado até ser enviado;
- sugestão da IA quando humano atende;
- Retomar IA quando aplicável.

### Perfil do contato no contexto da conversa

Desktop: painel lateral.

Mobile: tela/drawer acionada pelo cabeçalho.

## Clientes

### Lista

- abas Ativos e Inativos, com "Desativar em massa" na segunda, por tempo sem vir ([[../../migration/DECISIONS#D-185|D-185]]);
- "Ordenar": nome, último atendimento, frequência ou próximo atendimento;
- busca;
- foto de perfil do WhatsApp quando disponível, senão iniciais;
- nome;
- telefone;
- último/próximo atendimento;
- criar cliente;
- carregamento sob demanda: cerca de 15 por vez, mais ao chegar perto do fim da lista; a busca e o total no cabeçalho valem para todos os clientes, não só os já carregados; a busca não diferencia acento nem maiúscula e traz também quem está em Inativos, com o aviso "Inativo";
- título, total, "+" e busca ficam fixos; só os itens rolam;
- abrir ou trocar de cliente não recarrega a lista: ela mantém o que já carregou, a busca e a rolagem, e só atualiza quando o cadastro muda.

### Perfil

- resumo: Histórico em frases (total e desde quando, frequência média, faltas e cancelamentos), próximo atendimento com serviço, duração, valor e quem marcou, e preferências — sem resumo por IA (D-174);
- dados;
- próximos atendimentos;
- histórico;
- observações;
- preferências;
- tags;
- responsável principal: no menu ⋯ do perfil, numa janela; confirmado, aparece no cartão do topo; proposto, um aviso no Resumo leva à janela;
- trocar de cliente com a lista ao lado: crossfade, sem esqueleto.
- cabeçalho igual em Resumo, Atendimentos e Notas (nome, telefone, desde quando, tags, responsável confirmado, "Conversa" e "Agendar"): trocar de aba só troca o conteúdo abaixo;
- "Conversa" fica sempre ao lado de "Agendar" e leva direto ao chat da pessoa (ou do responsável, se ela não tem telefone próprio); sem conversa ainda, aparece desabilitado; se a leitura falhar, vira "Tentar de novo";
- pagamento em aberto: aviso no topo, com quanto, desde quando, `Recebi` e `Ver cobrança` ([[#Cobranças]]);
- **Mensagens de retorno** no Resumo (D-206): se ela recebe convites e, quando não, por quê (recusou, até quando; pediu para parar; você bloqueou), a data do último convite e a ação "Voltar a enviar" ou "Não enviar mensagens de retorno", com toast.

## Retorno de clientes

Destino "Retorno" do menu ([[../02-Fluxos/06-Retorno-de-Clientes|fluxo]], [[../../migration/DECISIONS#D-206|D-206]], [[../../migration/DECISIONS#D-210|D-210]]): depois de Clientes na sidebar; no celular, o primeiro do "Mais". Tudo do retorno fica aqui; Chamar clientes, Aprovações e Configurações são telas empurradas com voltar para a visão geral. Na tela, cada rodada aprovada se chama **aprovação**.

### Visão geral

`/retorno`, uma coluna no celular e duas a partir de 900 px:

- título "Retorno de clientes" e uma frase do que ele faz;
- **O que o retorno trouxe**: o valor (faturado + horários marcados), a linha "R$ X já faturados · R$ Y em horários marcados" e três números — clientes que voltaram, a parte das mensagens que virou horário e mensagens enviadas; sem valor ainda, "Quando as clientes chamadas marcarem, o valor aparece aqui.";
- atalhos: **Chamar clientes** em destaque, com "N clientes no prazo esta semana" (Renovação desta semana), **Aprovações** ("N em andamento") e **Configurações** ("Até N por dia");
- **Como as clientes responderam**: barra de situação das mensagens enviadas desde a primeira aprovação, com legenda escrita (Agendaram, Responderam, Aguardando resposta, Sem resposta, Recusaram) e "Ver cada aprovação";
- **Próximos envios**: quantas na fila e a janela de envio, uma coluna por dia de hoje a 6 dias depois com o número em cima, as próximas três (nome, Renovação ou Resgate, serviço e o dia) e, se houver, quantas estão paradas em aprovação pausada;
- antes da primeira aprovação, no lugar do valor e dos gráficos, "Traga de volta quem já é sua cliente" com os três passos;
- carregando: o "A" animado só depois de ~150 ms; erro com "Tentar novamente".

### Chamar clientes

`/retorno/chamar`, em quatro etapas que nunca rolam a tela ([[../../migration/DECISIONS#D-212|D-212]]): quatro barras de progresso no topo ("Etapa N de 4 · Nome" no celular; o nome de cada etapa embaixo da barra a partir de 600 px) e o rodapé fixo com "Voltar" (a partir da segunda) e "Continuar". Continuar leva o foco ao título da etapa.

1. **Quem você quer chamar?** Duas opções grandes, **Renovação** ("No prazo de refazer o serviço") e **Resgate** ("Não vem há um tempo"). A escolhida explica "Para que serve", "Quem entra" e "A mensagem". Embaixo, o período: Semana (Esta semana · Próxima semana) ou Sem vir há (30, 45, 60, 90 ou 120 dias e, se for outro, o da configuração, que já vem marcado).
2. **Quem recebe.** "Desmarcar todas"/"Marcar todas" ao lado do título (vale para a lista inteira, não só para a página), o período e "N de M marcadas". A lista chega toda marcada; cada linha tem caixa de marcar, nome, "Manutenção 5D vence em 5 dias" (ou "venceu há 2 dias"; no Resgate "Última vez há 3 meses · mais feito: …"), último atendimento e de onde veio o prazo ("a cada 15 dias, pelo serviço" ou "pela média dela") e o costume ("costuma vir sex ou sáb, das 16h às 19h"). Em cada linha, "Ver mensagem" (fora da caixa de marcar; só o ícone no celular e em duas colunas) abre o diálogo centralizado "Como a IA chama …" com um celular: o nome do negócio no topo e as mensagens daquela cliente chegando em ordem, cada uma depois do "digitando…", com a hora; "Repetir" toca de novo; com menos movimento, todas aparecem de uma vez ([[../../migration/DECISIONS#D-208|D-208]]). A lista é paginada no navegador ("Página 1 de 3", anterior e próxima), com quantas cabem entre o topo da lista e o rodapé; duas colunas a partir de 1100 px. Abaixo, "N clientes ficaram de fora" abre o porquê. Sem ninguém marcado, o botão vira "Marque quem vai receber".
3. **A mensagem.** "Assim chega para …": a mensagem da primeira marcada, com o estilo da IA, um balão por mensagem (D-208); na Renovação os dois horários são exemplo (saem da agenda no envio, e a nota diz isso); "Editar mensagem" abre o texto-base num modal; no Resgate, o incentivo com "Editar" (ou "Adicionar").
4. **Revisar e aprovar.** Tipo, quem (período), quantas clientes, o incentivo no Resgate e o ritmo ("Até 10 por dia, seg a sáb, das 9h às 19h.") com "Ajustar"; no rodapé, **Aprovar N clientes**. "Ajustar" leva às configurações e volta para esta etapa, com as mesmas clientes marcadas. Quem não cabe até a própria data abre um modal com "Aumentar para N por dia", "Deixar essa(s) de fora" e "Voltar"; sem dia de envio até a data, o modal diz isso e troca o aumentar por "Ajustar dias e horário"; aprovado, toast "Aprovado: N mensagens saem aos poucos." e a tela abre o andamento da aprovação.

Carregando a lista: o "A" animado só depois de ~150 ms; erro com "Tentar novamente"; vazio: "Ninguém vence nesta semana sem horário marcado." (ou "na próxima semana") / "Ninguém está há tanto tempo sem vir.", com "Continuar" desligado.

### Aprovações

`/retorno/aprovacoes`: "Em andamento" (enviando ou pausadas) e "Encerradas". Cada aprovação é um cartão que abre o andamento: Renovação ou Resgate e a situação, o título ("Semana de 19/10" ou "60 dias ou mais sem vir"), quando foi aprovada e quantas clientes, a barra de situação e "7 de 12 enviadas · 5 na fila · 1 agendou · R$ 120,00 faturados". Vazio: "Nenhuma aprovação ainda" com "Chamar clientes".

### Andamento da aprovação

`/retorno/aprovacoes/detalhes?id=…` (uma coluna; a partir de 1200 px, o cartão do topo fica parado à esquerda e as clientes à direita, D-212):

- cartão do topo: Renovação ou Resgate, a situação, o título, quando foi aprovada, quantas clientes, o limite por dia e o incentivo; "N de M enviadas · K na fila"; a barra de situação; o valor; "Pausar envios"/"Retomar envios" e "Cancelar o que falta" (diálogo "Cancelar o que falta?" com quantas não vão receber);
- **Clientes**: filtros Todas e cada situação com quantidade (só as que têm alguém); uma linha por cliente, na ordem de envio, com nome, a situação (com a cor da barra) e o quando — "Sai hoje", "Sai amanhã", "Pausada: sairia qua, 22/10", "Enviada 17/10 às 14h32 · lembrete em 20/10 se não responder", "Respondeu 19/10 às 8h10 · a IA está conversando com ela", "Marcou para sáb, 24/10 às 17h30 · R$ 120,00", "Enviada em 10/10 · não respondeu, nem depois do lembrete", "Recusou: fica 90 dias sem convite", "Pediu para não receber mais", "Não enviada: marcou antes da mensagem";
- tocar na linha abre o serviço, a mensagem que saiu (na fila: "A mensagem é escrita na hora do envio"), "Ver cliente" e, para quem está na fila, "Tirar da fila" (toast "Ana saiu da fila.");
- aprovação que não existe mais: "Essa aprovação não existe mais." com "Ver aprovações".

### Fidelidade (em teste)

Só nas contas com o cartão ou a indicação ligados pela administração; cada parte some sem a função dela ([[../../migration/DECISIONS#D-248|D-248]]; [[../02-Fluxos/08-Area-da-Cliente|fluxo]], [[../../migration/DECISIONS#D-247|D-247]]). Nelas, "Retorno" no menu vira "Fidelidade" (`/fidelidade`), e o Retorno é um atalho dentro dela. Para as outras contas nada muda.

- **`/fidelidade`**: no começo, "Área da cliente", com a miniatura da página dela, "Personalizar a página" e "Personalizar o cartão"; Prêmios para usar; A uma visita do prêmio, com "Chamar" para quem está sem horário (abre o Retorno só com ela, em `/retorno/chamar?cliente=`); Prêmios do mês pelos horários marcados, com horas de agenda e valor; atalhos para Cartão fidelidade, Indique e ganhe e Retorno; Clientes com cartão, com busca; e o texto pronto para postar. Depois de três meses, "Suas clientes voltam X dias mais cedo". Sem cartão montado, os três passos de como funciona e "Montar meu cartão". Desligado com cartões abertos, um aviso diz que eles seguem.
- **`/fidelidade/cartao`**: quatro etapas (Prêmio, Meta, Aparência, Regras) com o cartão ao vivo, em cima no celular e ao lado a partir de 900 px. A Meta mostra em quantas visitas a cliente completa e a quanto de desconto equivale. Em Regras ficam os selos por voltar no prazo, a validade do prêmio, o aviso de vencimento, o lembrete e os serviços que contam. No "⋯", desligar, dizendo quantas ainda podem completar.
- **`/fidelidade/aparencia`** ([[../../migration/DECISIONS#D-254|D-254]]): "Visual", com "Cartão", "Área da cliente" e "Convite" (`?parte=cartao`, `pagina` ou `convite`). No celular o cartão fica à vista em cima enquanto ela mexe; a partir de 900 px, ao lado. As partes do cartão são abas, e cada opção aparece já no cartão dela. A página aparece dentro de um celular, com rolagem e movimento, e "Ver a entrada de novo". Logo e foto de capa gravam na hora; o resto, em "Salvar visual". Só com a indicação, sobra a página.
- **`/fidelidade/indicacoes`** ([[../../migration/DECISIONS#D-249|D-249]]): as perguntas em aberto, a recompensa, "Quem mais indicou" (quantas vieram e quanto deixaram), "Quem veio por quem", com "Trocar" em cada linha, e o texto pronto para postar. Sem nada montado, os três passos e "Escolher a recompensa".
- **`/fidelidade/indicacoes/recompensa`**: já abre com R$ 20 para as duas; "As duas ganham a mesma coisa" desmarcado separa os lados. Desconto, serviço, selos (só com o cartão ligado) ou outro mimo, e a validade. No "⋯", desligar.
- **Perfil da cliente**, no Resumo: selos, prêmios, "Extrato de selos" (cada um com "Cancelar", que pede o motivo e deixa o selo riscado), "Corrigir selos" (com motivo), "Link da área dela" (copiar, ver a página e trocar, com confirmação) e "Tirar da fidelidade". Dependente mostra de quem é o cartão. Em "Indicações": por quem ela veio, quem indicou, "Convite dela" (o código e o link), "Anotar quem ela indicou", "Anotar quem indicou ela" "Trocar quem indicou" e "Desfazer indicação", com confirmação.
- **Detalhe do agendamento**: "Tem prêmio", com "Usar"; prêmio usado ou reservado, com "Desfazer"; "Esta visita completa o cartão dela"; "Veio por indicação de" até a primeira visita, ou "Anotar quem indicou".
- **Início**: a etiqueta "Tem prêmio", "Completa o cartão" ou "Veio por indicação" em cada atendimento da agenda do dia, e o cartão "Quem indicou?" com até três perguntas: qual cliente é a pessoa citada na conversa ("Escolher" ou "Não reconheço") e quem veio pela primeira vez na semana ("Anotar quem" ou "Ninguém"). Para dizer quem indicou, a folha pede o código ou a busca por nome.

**Formulário de serviço**, só nas contas liberadas: "Esconder o nome na área da cliente", que troca o nome por "Atendimento".

### Área da cliente (em teste)

`/c`, fora da casca do app, no modelo que a profissional escolheu: capa com o nome da cliente e quanto falta para o horário dela, depois uma coluna de até 460 px, em que cada parte entra ao rolar: cartão com o que falta e até quando os selos valem, prêmios, próximos horários, "Indique uma amiga" (a oferta, "Seu código" com "Copiar código", "Convidar pelo WhatsApp" e quantas já vieram), últimas visitas, "Não quero mais participar" e Privacidade. "Marcar horário" fica sempre à mão, no pé da tela. Ao rolar, cada cena anda com o dedo, para a frente e para trás; o cartão fica preso na tela por pouco mais de uma altura de celular. Com menos movimento pedido no aparelho, nada se mexe e nada fica preso. Todos os botões abrem o WhatsApp do negócio com a mensagem pronta; sem número conhecido, eles não aparecem. Link que não vale mais: "Este link não abre mais". Falha de rede: "Não foi possível abrir", com "Tentar de novo". Só com a indicação ligada, a página não fala de cartão.

**Convite** (`/i`): a página que a amiga abre, com a oferta da primeira visita e "Marcar pelo WhatsApp". Não diz quem convidou. Convite que não vale: "Este convite não vale mais".

### Configurações do retorno

`/retorno/configuracoes`: mensagens por dia (1 a 30, com o porquê do limite baixo), dias e horário de envio, quantos dias antes da data a Renovação sai (1 a 5), quantos dias sem vir contam para o Resgate (30, 45, 60, 90, 120 ou outro), o incentivo do Resgate e os textos-base de cada rotina (modal com os campos e "Restaurar padrão"). O texto do Resgate não aceita `{horarios}`. "Salvar" confirma com toast; sair com mudança não salva avisa antes. Vale para as próximas aprovações. Saiu de Configurações (D-210); `/configuracoes/retorno` leva para cá.

## Serviços

### Lista

- nome;
- duração;
- preço;
- status;
- indicador de pendência quando incompleto;
- título, resumo, "+" e busca ficam fixos; só os itens rolam;
- abrir ou trocar de serviço não recarrega a lista: ela mantém a busca e a rolagem, e só atualiza quando o catálogo muda;
- na primeira carga não há esqueleto: título, "+" e busca já aparecem no lugar final, a área dos itens fica vazia e os itens entram com um fade curto (nenhum, com movimento reduzido);
- com a lista ao lado (a partir de 1024 px), o "+" é só o do topo da lista, sem botão flutuante;
- sem paginação: o catálogo de um profissional autônomo é curto e vem inteiro.

### Criar/editar

- nome, sem repetir o de outro serviço ativo (a importação pode manter dois de mesmo nome);
- duração; sem ela, a tela avisa que a IA não oferece o serviço;
- preço/tipo;
- erro aparece no campo, com o bloco aberto e o foco nele; sair com mudança não salva pede confirmação;
- descrição;
- cor obrigatória, da paleta ou própria ([[../../migration/DECISIONS#D-184|D-184]]);
- ativo/inativo;
- recorrência: folha "Este serviço costuma ser recorrente" com "A cada" N dias, semanas ou meses (mês = 30 dias) e o exemplo "Se a cliente pedir “as próximas 3”"; é referência para a IA, nunca série automática (D-202);
- na edição, o tipo de preço abre a folha "Como cobrar …?", com cada tipo pela frase da IA (D-202);
- buffers;
- regras privadas para IA;
- ao lado da lista (a partir de 1024 px), trocar de serviço mantém o anterior até o novo chegar e troca com um crossfade curto, sem esqueleto.

## Faturamento

Item próprio no menu (`/faturamento`, D-177): depois de Serviços na barra lateral; no celular, atalho no topo do "Mais". Responde "quanto eu atendi e de onde vem a minha receita". Não é financeiro: sem despesa, cobrança, pagamento ou caixa. Regra do valor em [[01-Regras/02-Agenda-e-Agendamentos#Faturamento]].

Período:

- Dia, Semana, Mês (padrão) e Ano; setas para o período anterior e o seguinte; fora do período atual, um botão "Hoje" / "Esta semana" / "Este mês" / "Este ano" volta;
- a semana vai de segunda a domingo; tudo no fuso do negócio;
- trocar de período muda a aba e o título na hora e mantém os números anteriores, apagados, até os novos chegarem, sem esqueleto; toques seguidos na seta andam um período cada;
- o período fica no endereço: recarregar o mantém.

Resumo:

- **Faturado** em destaque, com a linha "Atendimentos concluídos, pelo preço combinado ou pelo valor final que você registrou.";
- comparação com o período anterior de mesmo tamanho ("+12% que setembro", "−8% que ontem", "Igual a 2025"); com o período ainda correndo, compara o mesmo trecho até a mesma hora de agora, contando do anterior só o que já estava concluído naquela hora, e diz qual ("Comparando 1 a 16 de outubro com 1 a 16 de setembro, até as 15:00."); sem faturamento no anterior, só "Setembro não teve faturamento para comparar" ou, com o período correndo, "Setembro ainda não tinha faturamento até este ponto"; período que ainda não começou não se compara;
- atendimentos concluídos e **Previsto** (os marcados que ainda não foram concluídos, com o que está em andamento), lado a lado e separados do faturado;
- "N atendimentos concluídos sem valor (sob consulta, “a partir de” ou sem preço). Registre o valor final no atendimento para ele entrar aqui.", só quando houver; o aviso inteiro é clicável ("Ver qual" / "Ver quais") e abre a lista desses atendimentos ([[../../migration/DECISIONS#D-179|D-179]]).

Gráficos:

- no Ano, **Mês a mês**; no Mês e na Semana, **Dia a dia**; o Dia não tem gráfico;
- toda coluna tem o valor dela inteira (faturado e previsto, como no Início) escrito em cima, em formato curto ("R$ 770", "R$ 9,7 mil"; o valor exato fica no rótulo da coluna), e todo dia (ou mês) tem o rótulo embaixo; no mês, com 31 colunas, e no celular o valor fica na vertical, e no celular o mês rola de lado dentro do cartão, aberto em hoje ou, fora do mês atual, no melhor dia; o gráfico respira abaixo do subtítulo (pedido de 2026-10-17);
- o melhor mês (ou dia) ganha contorno e rótulo em destaque, sem trocar a cor da legenda, e o título diz qual ("Melhor mês: março, R$ 3.200,00"); o previsto entra claro e listrado em cima do faturado, com legenda;
- cada barra é um botão que abre o período dela (mês no ano, dia no mês e na semana), do topo da tela; o "voltar" retorna ao gráfico; ela diz ao leitor de tela o período, o faturado, os atendimentos e o previsto;
- **Por serviço**: barra de composição nas cores dos serviços e uma linha por serviço com valor, quantidade de atendimentos e participação ("65% do faturamento"), que fecha em 100%.

**O que a IA fez por você** ([[../../migration/DECISIONS#D-178|D-178]]), uma faixa larga logo abaixo do período, antes dos cartões — é o número que justifica assinar a IA. Só o que a agenda prova, nada estimado:

- título com a parte da IA no faturado: "A IA marcou R$ 400,00 dos seus R$ 1.000,00 neste mês", com a porcentagem ao lado e uma barra; abaixo, o previsto dela ("+ R$ 250,00 em 2 atendimentos que ela já marcou pela frente");
- destaques, cada um só quando aconteceu: **clientes novos que chegaram pela IA** (o primeiro agendamento foi dela; importados não contam), com quanto já gastaram e os nomes; **atendimentos marcados fora do seu horário** (a hora em que a IA marcou caiu fora do horário de atendimento ou em dia fechado), com o valor; **atendimentos remarcados pela IA**, com o valor que continuou na agenda;
- "Desde que você começou, a IA trouxe 12 clientes novos, que já faturaram R$ 3.200,00." — o histórico inteiro desses clientes, mesmo as visitas que você marcou;
- no gráfico, a parte do faturado que a IA marcou fica na base de cada barra, em tom escuro, com a legenda "Marcado pela IA", e o leitor de tela diz o valor;
- com a IA desligada (status confirmado) e nada dela no período, a faixa vira convite: "Neste mês, 18 mensagens de clientes chegaram fora do seu horário de atendimento." e "Ligar a IA"; uma hora só conta como fora do horário quando nenhum minuto dela está dentro do horário daquele dia. Com o status incerto ou sem mensagem fora do horário, a faixa não aparece.

Tocar na faixa abre "Marcados pela IA", com os atendimentos pela frente e os já atendidos ([[../../migration/DECISIONS#D-241|D-241]]).

No **Início**, o bloco da semana aparece no tablet e no desktop (ver [[#Faturamento no Início]]).

Também, quando houver dado:

- **Clientes que mais faturaram** (cinco), cada nome abre o perfil;
- **Dia da semana mais forte** (no Mês e no Ano): "Sábado: 34% do faturado, R$ 1.200,00", com as barras de segunda a domingo;
- **Faltas e cancelamentos**: quantas e quanto deixou de entrar, pelo valor do acordo. Cada número maior que zero é clicável ("Ver quais") e abre a lista do período (D-179).

**Lista dos atendimentos** (D-179), num diálogo centrado em qualquer largura ([[../../migration/DECISIONS#D-204|D-204]]), com o período no topo:

- cancelamentos e faltas: o resumo de quem fez ("5 por você · 3 pela IA"), e uma linha por atendimento, do mais recente para o mais antigo, com dia e hora, cliente, serviços, o valor do acordo, quem cancelou ou registrou a falta ("Cancelado pela IA", "Cancelado por você", "Cancelado automaticamente", "Veio cancelado da importação"; sem registro, "Sem registro de quem fez"), "Marcado pela IA" quando foi a IA que marcou, e o motivo escrito entre aspas;
- sem valor: o motivo ("Serviço sob consulta", "Preço “a partir de”", "Serviço sem preço", "Atendimento avulso") e "Registrar valor";
- cada linha abre o atendimento — é lá que se registra o valor final; no máximo 200 linhas, com "Mostrando os 200 mais recentes de N atendimentos" quando houver mais;
- carregando sem esqueleto (o texto só aparece se passar de ~150 ms); erro com "Tentar novamente".

Layout: uma coluna no celular; a partir de 1024 px, resumo, gráfico e serviços à esquerda e o resto numa coluna ao lado. Valores em R$ no formato pt-BR.

Estados:

- carregando: sem esqueleto; o "A" animado só se a leitura passar de ~150 ms; a tela entra com fade;
- vazio: "Nenhum atendimento neste período", com a navegação de período ainda disponível;
- erro: "Não foi possível carregar o faturamento" com "Tentar novamente"; falha ao trocar de período mantém o que já estava na tela, com o aviso e "Tentar novamente".

## Cobranças

Item próprio no menu (`/cobrancas`, [[../../migration/DECISIONS#D-244|D-244]]), depois de Faturamento. Regras em [[02-Fluxos/07-Cobrancas]].

- topo: total em aberto, quantas clientes e quanto está atrasado;
- filtros em botões com a contagem: Todas, Atrasadas, Hoje, Esta semana e Recebidas; busca por nome e período do prazo;
- cada linha: cliente, serviço e dia, prazo em palavras ("Atrasada há 3 dias", "Vence hoje"), o que falta e "de R$ X" quando já pagou uma parte. Tocar abre o detalhe; "Recebi" na linha a partir de 480 px;
- selecionar uma ou mais mostra a barra com a soma e "Enviar lembrete";
- vazio: "Ninguém está devendo", com onde anotar.

No Início, "Para cobrar hoje" traz até três, com "Recebi"; sem nenhuma, o bloco não existe. No detalhe do atendimento, o bloco Pagamento.

## Mais / Configurações

A partir de 1024 px, a lista de Configurações fica ao lado da seção aberta, inclusive em Importação. Trocar de seção mantém a lista montada e troca só o painel, com um crossfade curto, sem passar por "Carregando configurações". Cada seção busca só o próprio dado quando abre. As configurações já lidas na aba aparecem na hora e são relidas em segundo plano.

### Negócio

- nome;
- segmento;
- modalidades;
- endereço;
- formas de pagamento;
- parcelamento;
- estacionamento;
- acessibilidade;
- redes/instruções;
- área de atendimento domiciliar;
- outras informações.

### Agenda

- horários semanais — a Disponibilidade usa as mesmas peças do onboarding (dias em pílulas, horário de sempre em cartões, "Personalizar dias diferentes" com "Horários por dia" e "Copiar … para outros dias"), e aqui cada dia aceita mais de um intervalo ([[../../migration/DECISIONS#D-196|D-196]]); fechar um dia não mexe em quem já está marcada nele, e a tela diz quantos atendimentos marcados continuam; sem nenhum dia marcado, avisa que a IA não tem horário para oferecer;
- antecedência mínima/máxima;
- granularidade;
- bloqueios e regras relacionadas.

### IA

- estilo;
- "Como a IA envia as mensagens" ([[../../migration/DECISIONS#D-208|D-208]]): "Em várias mensagens curtas" (padrão) ou "Em uma mensagem só", com a explicação de onde vale e o exemplo de como chega para a cliente em balões, que muda ao vivo; salvar mostra o toast "Envio das mensagens salvo.";
- comportamento geral;
- status: com o WhatsApp desconectado, ou sem conseguir confirmar que está conectado ([[../../migration/DECISIONS#D-243|D-243]]), a IA aparece **pausada** ("IA pausada", sem "Pausar", com "Reconectar WhatsApp"), aqui e na lista de Configurações; ao reconectar, volta sozinha, sem mudar a escolha gravada. Pausada pela pessoa, a lista também diz "Pausada"; "Desligada" é só para quem ainda precisa do teste real. A confirmação de "Pausar" diz que lembretes e avisos de alteração do período não são enviados, nem depois de retomar;
- "Modo sandbox", para testar sem afetar clientes ([[../../migration/DECISIONS#D-199|D-199]]): interruptor com explicação; ligado, as mensagens (respostas da IA, mensagens enviadas pelo app, lembretes, avisos, retorno e cobranças) não saem para o WhatsApp de quem não está na lista "Números que recebem de verdade" (até 20 números com DDD; vazia, nada sai), e aparecem como "Não enviada: modo sandbox ligado" ([[../../migration/DECISIONS#D-239|D-239]]). A IA, a agenda e os lembretes continuam funcionando. Enquanto ligado, toda tela mostra no topo o lembrete "Modo sandbox: mensagens não saem para clientes", sem opção de ocultar, que leva a esta seção;
- FAQ/conhecimento acessado a partir dos módulos adequados.

### WhatsApp

- número;
- nome/foto quando disponíveis;
- conexão;
- estado;
- IA;
- contatos ignorados;
- trocar número;
- desconectar.

### Importação

Antes de concluir primeira migração: fluxo de importação.

Depois: histórico somente leitura.

### Conversas / Retenção

- retenção Comercial;
- retenção Pessoal.

### Aparência

Linha "Aparência" no grupo "Dados e conta", entre Atividade e Conta (`/configuracoes/aparencia`, [[../../migration/DECISIONS#D-181|D-181]]), com a escolha atual na segunda linha ("Rosé · Escuro").

- **Cor:** seis cartões — Verde-petróleo (com "Padrão"), Rosé, Champanhe, Azul sereno, Lavanda e Terracota —, cada um com uma miniatura da interface na própria cor (barra, cartão, etiqueta e botão), no modo em uso. Duas colunas no celular, três a partir de 600 px.
- **Modo:** Claro, Escuro e Automático ("Segue o aparelho"), com ícone de sol, lua e tela.
- Escolher aplica na hora, sem "Salvar": a própria tela é a prévia, e a troca atravessa as cores (com movimento reduzido, só opacidade). A escolha fica salva na conta e vale em qualquer aparelho.
- Se não der para salvar na conta, a aparência volta para a anterior e aparece "Não deu para salvar na sua conta. A aparência voltou para a anterior; tente de novo."
- Uma nota diz que vale para a pessoa em qualquer aparelho e que as clientes não veem nada disso.

### Conta

- dados da conta;
- sair de todos os dispositivos;
- exclusão de conta.

Trocar a senha encerra os outros aparelhos, e a tela avisa. Cada erro da senha aparece no campo a que se refere. Com a exclusão agendada, a tela e o aviso do topo mostram o mesmo prazo: em dias e, nas últimas 24 horas, com a hora em que termina. Vencido o prazo, "Cancelar exclusão" some.

### Atividade

Linha "Atividade" no grupo "Dados e conta", entre Conversas e Aparência (`/configuracoes/atividade`, D-176, D-200). Mostra tudo o que você e a IA fizeram no negócio, do mais recente para o mais antigo, agrupado por dia ("Hoje", "Ontem", "Quinta, 16 de outubro"), um cartão por dia com a quantidade de registros (o dia que ainda não carregou inteiro fica sem ela).

Cada linha:

- marca de quem fez: o ícone da IA ou o ícone de pessoa;
- frase em português, com "Você" ou "A IA" como sujeito: "A IA remarcou Ana de 14:00 para 15:30 em 20/10", "Você alterou o cadastro de Ana Souza";
- hora, à direita da frase;
- antes e depois de cada campo alterado num bloco rebaixado ("Nome Ana → Ana Souza"), o antes riscado; o que a frase já diz (situação do cancelamento, IA ligada, serviço arquivado) não se repete embaixo, e o que foi adicionado ou apagado (observação, etiqueta, preferência) aparece como um valor só;
- valores sempre legíveis: cor do serviço com o círculo da cor e o nome (o da paleta, "Rosa-antigo", ou o código da personalizada, "#D479FF"), telefone formatado ("+55 55 99693-6463"), minutos por extenso ("5 h 35 min antes"), dinheiro com centavos ("R$ 90,00"), fuso pelo nome da cidade, "Sim"/"Não", datas em pt-BR; campo sem tradução ganha o rótulo "Outro ajuste", nunca "Campo";
- contato ou cliente pelo nome quando há; sem nome, o telefone formatado;
- nota quando houver (motivo do cancelamento, resumo do que a IA passou, itens importados e não importados, dias e horário de um bloqueio que se repete, o efeito de ligar ou desligar o modo sandbox);
- área numa etiqueta com ícone.

Linha de cliente, agendamento ou conversa abre o detalhe, que volta para Atividade com a busca e os filtros de antes.

Busca pelo nome do cliente, serviço ou contato, com ou sem acento, no servidor, sempre à vista. Ao lado, o botão "Filtros" abre um modal no centro com Período (todo o período, hoje, 7, 30 ou 90 dias), Quem fez (você e a IA, só você, só a IA), Área (Agenda, Clientes, Serviços, Conversas, Configurações, Importação) e Tipo de ação (criou ou marcou, alterou, cancelou ou removeu), cada um em chips de escolha única. Nada muda até "Aplicar"; fechar descarta a escolha; "Limpar filtros" volta tudo para o padrão. O botão mostra quantos filtros estão ligados, e cada filtro ligado aparece como chip embaixo da busca, que se remove com um toque ("Limpar filtros" ao lado quando há mais de um).

Rolagem sob demanda como na lista de Clientes: a próxima leva chega perto do fim; falha numa leva mostra "Tentar novamente" sem perder o que já veio.

Estados:

- carregando: sem esqueleto; o "A" animado só se a leitura passar de ~150 ms; a lista entra com fade;
- vazio: "Ainda não há atividade", ou "Nenhuma atividade encontrada" com filtro;
- erro: "Atividade indisponível" com "Tentar novamente".

## Notificações

Central com:

- perguntas da IA e novidades das clientes, que levam à conversa ou ao agendamento;
- informativas;
- atenção;
- críticas;
- estado lida/não lida;
- histórico recente;
- problemas resolvidos identificados como resolvidos.

## Relacionado

- [[00-Produto/04-Navegacao-e-Modulos]]
- [[03-UX-UI/05-Design-System-Conceitual]]
- [[03-UX-UI/02-Responsividade-Mobile-First]]
