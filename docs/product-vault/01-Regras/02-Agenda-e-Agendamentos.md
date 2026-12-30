---
title: Agenda e Agendamentos
aliases: [Regras de Agenda]
tags: [avenly, agenda, agendamento]
status: vigente
---

# Agenda e Agendamentos

## Agenda oficial

A agenda utilizada pela IA e pelo profissional é sempre a Agenda Avenly.

## Visualizações da Agenda

A Agenda oferece três modos de visualização da mesma operação:

- Dia;
- Semana;
- Mês.

No mobile, `Dia` é a visualização principal e padrão, mas o usuário também pode alternar para `Semana` e `Mês`.

Em tablets, notebooks e desktops, as três visualizações permanecem disponíveis. Em telas maiores, `Semana` pode ser a visualização padrão por facilitar a leitura dos compromissos distribuídos entre os dias.

A última visualização escolhida pelo usuário (`Dia`, `Semana` ou `Mês`) fica lembrada no aparelho e vale na próxima abertura da Agenda; os padrões acima valem enquanto não houver escolha lembrada.

`Mês` oferece uma visão macro para entender rapidamente a distribuição dos agendamentos ao longo do mês.

## Identidade visual do serviço

Todo serviço tem uma identidade visual para facilitar o reconhecimento dos seus eventos na Agenda: uma cor da paleta de serviços ou uma cor própria, escolhida pela profissional ([[../../migration/DECISIONS#D-184|D-184]]).

Regra da cor (decisão de 2026-10-12):

- na criação manual (tela Serviços), a cor é obrigatória e não vem pré-selecionada: sem escolher, o serviço não é salvo;
- no onboarding (`Primeiro serviço` e `Serviços adicionais`) e na importação do Minha Agenda, a cor não é perguntada: o serviço recebe uma cor aleatória da paleta, de preferência uma ainda não usada pelo negócio;
- serviços antigos sem cor receberam uma cor aleatória uma única vez;
- a cor pode ser trocada depois na tela Serviços, mas não removida.

A forma de aplicar essa identidade não é fixa. O design pode usar acento, borda, faixa, marcador, ponto, superfície tonal ou outro padrão visual consistente, desde que preserve legibilidade e evite poluição visual.

Se, por exceção, um serviço estiver sem cor, o evento usa o padrão visual da Agenda.

A identidade do serviço não substitui o tipo nem o estado do evento. Atendimento, compromisso pessoal, bloqueio, hold `Em confirmação` e os demais estados do agendamento devem continuar claramente distinguíveis, sem depender apenas da cor do serviço.

## Dias ocultos na visualização

O usuário pode escolher quais dias da semana deseja ocultar da Agenda, principalmente nas visualizações `Semana` e `Mês`.

Essa configuração:

- afeta apenas a visualização;
- não altera a disponibilidade real do negócio;
- não indica que o dia está fechado ou indisponível para atendimento;
- pode ser revertida a qualquer momento.

Ocultar dias sem utilidade frequente permite aproveitar melhor o espaço disponível sem mudar as regras operacionais da Agenda.

## Disponibilidade semanal

O profissional configura:

- dias em que atende;
- um período-base por dia;
- dias diferentes podem ter horários diferentes.

Exemplo:

- Segunda: 09:00–18:00
- Terça: 09:00–18:00
- Quarta: 10:00–19:00

Pausas como almoço não são um conceito especial: são representadas por bloqueios.

## Exceções

É possível:

- bloquear horários específicos;
- criar bloqueios recorrentes;
- adicionar disponibilidade extra em uma data normalmente indisponível;
- registrar compromissos pessoais que bloqueiam horários.

Feriados não são tratados automaticamente no MVP.

Na interface (D-169, 2026-10-12), tirar horário da agenda é uma ação só: **Bloquear horário**, no `+ Novo` da Agenda, ao lado de `Agendamento`. É uma tela só, direto no período (revisão do mesmo dia: a pergunta do tipo saiu porque os três pareciam a mesma coisa):

- **Pausa no atendimento**: o padrão para um período. É o bloqueio operacional, que impede novos agendamentos no intervalo. Pode se repetir em dias fixos.
- **Compromisso pessoal**: o mesmo período com a chave "É um compromisso pessoal" ligada. Ocupa o horário sem cliente. Também pode se repetir.
- **Dia fechado**: a chave "Dia inteiro" ligada. É a indisponibilidade por data, do dia inteiro. Não se repete. Se cobrir atendimento já marcado, a tela avisa e só segue com a confirmação (a observação é opcional, [[../../migration/DECISIONS#D-257|D-257]]); o atendimento existente não é alterado. Período parcial fechado não é mais criado por esta tela: período é sempre bloqueio.

Os três continuam sendo coisas distintas na agenda, e cada um mantém o próprio registro.

A **disponibilidade extra** (horário extra numa data fora do horário de sempre) não é bloqueio. Ela fica em Configurações > Agenda > `Horário extra`, ao lado de `Dias e horários`, onde também se removem os dias fechados.

## Regras de oferta de horário

O negócio pode configurar:

- antecedência mínima para agendar (vale só para a IA);
- antecedência máxima (o último dia vale inteiro; vale só para a IA: quem marca, remarca ou repete pelo app vai de agora até 365 dias, sem mínimo);
- granularidade de horários (vale para a IA). Quem marca pelo app escolhe de 15 em 15 minutos ([[../../migration/DECISIONS#D-236|D-236]]). Horário de atendimento, bloqueios e ocupação valem para os dois.

### Editar o que já está na agenda

Desde [[../../migration/DECISIONS#D-236|D-236]], um atendimento marcado é editado inteiro: serviços, duração, dia e hora num ato só, com o aviso à cliente opcional. Mudar o dia ou a hora apaga a confirmação de presença, que valia para o horário antigo. O bloqueio também é editado (motivo, tipo, dia e horas), sem excluir e criar de novo.

O atendimento que já começou ou já foi concluído também é editado ([[../../migration/DECISIONS#D-257|D-257]]): a cliente que veio para um serviço e fez dois fica registrada, com o valor no faturamento. Regras:

- continua concluído e no mesmo dia; horário, serviços, durações e valor cobrado mudam;
- a cliente não é avisada;
- expediente e antecedência não valem para trás: só outro compromisso no mesmo horário gera o aviso;
- falta e cancelado não são editados; concluído não é remarcado nem cancelado.

**Todo aviso é só um aviso.** Fora do expediente, em cima de outro atendimento, dia fechado ou data repetida: a tela diz o que está acontecendo e a profissional decide. A observação é um campo opcional, nunca uma condição.

### Horário liberado para um caso

Quando a profissional diz Sim a um pedido fora do horário ([[../../migration/DECISIONS#D-237|D-237]]), aquele dia e aquela hora ficam liberados só para aquela cliente. Vale por cima do expediente, do dia fechado e do bloqueio dela, nunca por cima de outro atendimento. Só uma pessoa libera; a IA apenas usa.

A IA sempre consulta disponibilidade atual antes de afirmar que há ou não há vaga.

Quando cliente pergunta por horário sem informar serviço, a IA precisa conhecer a duração necessária. Pode usar histórico forte para sugerir o serviço e confirmar de forma curta.

Exemplo:

> Seria para o corte novamente?

## Oferta de opções

A IA deve apresentar poucas opções relevantes, normalmente até três, e oferecer mais se necessário.

Ela pode usar histórico para priorizar horários compatíveis com hábitos anteriores, sem necessariamente expor essa inferência ao cliente.

## Hold

Quando um horário é apresentado para confirmação, ele pode ser reservado temporariamente por 5 minutos.

Na agenda do profissional o horário aparece de forma discreta como:

> Em confirmação

Se o hold expirar, a conversa continua, mas a disponibilidade deve ser consultada novamente antes da confirmação.

## Confirmação

A IA deve consolidar data, horário e serviço de forma explícita antes de persistir.

Exemplo:

> Corte, sexta-feira, 18 de setembro, às 14h. Posso confirmar?

Confirmações semanticamente claras são válidas, como:

- sim;
- pode;
- fechou;
- beleza;
- 👍;
- áudio com confirmação clara.

Respostas ambíguas exigem nova confirmação.

## Multi-serviço

Um agendamento pode conter vários serviços.

Exemplo:

> Corte + barba

A duração operacional é a soma das durações dos serviços. Não há entidade de combo comercial no MVP.

## Duração ajustada por atendimento

A duração de cada serviço vem do catálogo, mas o profissional pode ajustá-la para um atendimento específico — por exemplo, um serviço de 40 min que leva 60 para uma cliente em caso especial (D-207). O ajuste vale só para aquele atendimento; o catálogo não muda.

- Na criação manual, cada serviço escolhido mostra a duração padrão e pode ser ajustado de 5 em 5 minutos; os horários livres, a reserva e o fim do atendimento usam a duração ajustada.
- Depois de marcado, o profissional pode ajustar a duração no detalhe do agendamento. O início fica e o fim muda. Aumentar passa pela mesma validação da remarcação, com a sobreposição manual como saída; diminuir não precisa de validação.
- O agendamento mostra a duração ajustada com o padrão ao lado (ex.: "1 h · padrão 40 min"), e a Agenda desenha o tamanho real.
- O cliente não é avisado por um ajuste de duração: o dia e a hora de início não mudam, e o lembrete continua o mesmo.
- A IA marca sempre com a duração padrão do catálogo; ela não ajusta duração.

## Buffer

Serviços podem possuir intervalos de preparação/recuperação antes e depois. Em um atendimento com vários serviços, os buffers intermediários não devem ser somados entre cada serviço; aplica-se o comportamento externo definido para o atendimento.

## Agendamento manual

O profissional pode criar agendamento diretamente pela Agenda.

Se o cliente não existir, deve ser possível criá-lo rapidamente no mesmo fluxo.

Também é permitido criar manualmente um atendimento excepcional sem serviço cadastrado, informando título e duração.

A IA não cria atendimento sem conseguir mapear a intenção para um serviço ativo; quando necessário, faz handoff.

## Sobreposição

A IA nunca cria encaixe fora da disponibilidade.

O profissional pode forçar uma sobreposição manualmente com alerta explícito de conflito.

## Cancelamento

O cliente pode solicitar cancelamento pelo WhatsApp.

Default do MVP: sem restrição de antecedência.

Se o negócio configurar uma restrição e a solicitação estiver fora da política:

1. IA explica a regra de forma breve;
2. oferece falar com o profissional.

Antes de cancelar, a IA faz uma confirmação clara.

Depois, pergunta se o cliente deseja procurar outro horário.

## Remarcação

Durante remarcação:

- o horário original permanece reservado até a nova confirmação;
- o novo horário recebe hold;
- após confirmação, o próprio agendamento é atualizado;
- alterações ficam registradas no histórico operacional.

## Conclusão e falta

O sistema pode marcar um atendimento como concluído automaticamente 30 minutos após o horário previsto de término, desde que não esteja cancelado ou marcado como falta.

O profissional pode corrigir posteriormente para `Não compareceu`.

Não comparecimento é marcado manualmente e pode ter observação opcional.

## Valor final

O agendamento nasce com o preço do serviço. O profissional pode mudar o valor **daquele agendamento**, para mais ou para menos, ao marcar, antes ou depois de acontecer: um desconto, ou material a mais ([[../../migration/DECISIONS#D-269|D-269]], pedido do usuário em 2026-12-30). O preço do serviço no cadastro não muda, e a cliente não recebe aviso por causa disso. Numa série, o valor muda em cada agendamento, e não em todos.

O valor definido vence o preço do serviço em todo lugar: agenda, faturado, previsto e lembrete que mostra preço. A IA não lê esse valor: na conversa, ela só conhece o preço do serviço.

Se o valor final não for informado, não se deve assumir que o preço previsto representa receita efetivamente realizada.

Exceção na tela **Faturamento** (D-177): atendimento concluído sem valor final conta pelo preço do acordo, só quando todos os serviços dele têm preço fixo, e a tela diz que o faturado é "pelo preço combinado ou pelo valor final que você registrou". O valor final, quando existe, sempre vence. "A partir de", "sob consulta" e "não informado" sem valor final não viram número: entram como atendimentos sem valor. Fora dessa tela (métricas do cliente, por exemplo), a regra acima continua.

## Faturamento

Faturado é a soma dos atendimentos **concluídos**; previsto é a soma dos **agendados** (confirmados pela cliente ou não) que ainda não foram concluídos: os que vão acontecer e o que está em andamento. Agendado que terminou há mais de 24 horas sem ser concluído foi esquecido e fica fora dos dois. Os dois nunca se somam. Falta e cancelamento não entram em nenhum dos dois: aparecem à parte, com o valor do acordo que deixou de entrar.

O preço é sempre o gravado no atendimento quando ele foi marcado (snapshot comercial): mudar o preço do serviço não muda o faturamento de períodos passados.

Faturamento responde quanto foi atendido, e não quanto entrou: atendimento concluído conta mesmo sem pagamento. Quem ficou devendo está em [[02-Fluxos/07-Cobrancas]].

## Recorrência por serviço

Um serviço pode ser configurado como recorrente, por exemplo:

- manutenção de sobrancelha: a cada 2 semanas;
- outro serviço: a cada 1 mês.

Essa recorrência é uma referência padrão, não uma obrigação absoluta.

No agendamento manual, repetir é parte do próprio novo agendamento ("Repetir este atendimento", D-171): o intervalo do serviço é a sugestão, todas as datas são revisadas antes de confirmar e a data com conflito pode ser pulada; o que for confirmado é criado de uma vez.

Exemplo de cliente:

> Quero marcar minhas próximas 3 manutenções.

A IA:

1. usa a frequência configurada no serviço;
2. calcula os próximos períodos;
3. consulta disponibilidade;
4. busca horários próximos quando a data/horário ideal estiver ocupado;
5. apresenta todas as opções antes de criar;
6. confirma somente após aceite do cliente.

Exemplo:

> Encontrei estes horários para as próximas manutenções: 18/09 às 14h, 03/10 às 14h30 e 18/10 às 14h. Posso confirmar os três?

Depois de criados, os agendamentos funcionam como atendimentos independentes.

Se uma remarcação feita pela IA alterar muito a distância para os próximos atendimentos, ela deve perguntar se o cliente deseja ajustar os seguintes também.

Esse aviso de preservação de cadência não é obrigatório quando o profissional edita manualmente pela Agenda.

## Relacionado

- [[02-Fluxos/03-Fluxos-de-Agendamento]]
- [[01-Regras/06-Importacao-Minha-Agenda]]
- [[01-Regras/07-Lembretes-Notificacoes-e-Instabilidade]]
- [[04-Referencia/01-Glossario]]
