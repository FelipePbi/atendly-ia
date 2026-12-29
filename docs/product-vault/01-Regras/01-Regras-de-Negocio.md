---
title: Regras de Negócio
aliases: [Regras Avenly]
tags: [avenly, regras, produto]
status: vigente
---

# Regras de Negócio

## Princípios fundamentais

1. A Agenda Avenly é a única agenda oficial do negócio.
2. Minha Agenda é apenas uma fonte de migração única.
3. O MVP possui um usuário, um profissional, um negócio e um número de WhatsApp.
4. A IA pode executar agendamentos, cancelamentos e remarcações dentro das regras do negócio.
5. O profissional sempre pode assumir manualmente uma conversa.
6. A IA nunca deve confirmar uma operação antes de ela ter sido realmente concluída.
7. A IA nunca deve inventar disponibilidade, preço ou informação comercial.
8. A IA respeita regras; o humano pode conscientemente executar exceções manuais quando a interface permitir.
9. O usuário pode concluir onboarding sem WhatsApp conectado, mas a IA permanece inativa.
10. O onboarding concluído não é reaberto como wizard; configurações posteriores são feitas nos módulos normais.

## Ativação da IA

Para a IA ficar ativa, o negócio precisa ter:

- pelo menos um serviço operacional;
- disponibilidade válida;
- WhatsApp conectado;
- teste real concluído com sucesso.

Após o teste real bem-sucedido, a IA é ativada automaticamente.

## Serviço operacional

Um serviço precisa ter:

- nome;
- duração válida.

Preço é opcional e pode ser:

- fixo;
- a partir de;
- sob consulta;
- não informado.

Um serviço sem duração importado pode existir como pendência, mas não pode ser agendado pela IA enquanto não for corrigido.

## Cliente

Todo atendimento deve estar associado a um cliente.

Regra geral de cadastro:

- nome;
- telefone.

Exceção: agendamentos manuais podem criar cliente sem telefone.

O telefone é importante para operação no WhatsApp, mas pessoas diferentes podem compartilhar o mesmo número.

## Agendamento

Um agendamento pode possuir um ou vários serviços.

A IA só cria um agendamento após uma confirmação final clara do cliente.

Estados principais do atendimento:

- Agendado
- Confirmado
- Concluído
- Cancelado
- Não compareceu

Todo agendamento nasce **Agendado**. Vira **Confirmado** quando a cliente confirma que vem, respondendo ao lembrete, ou quando a profissional confirma por ela ([[../../migration/DECISIONS#D-242|D-242]]). Remarcar volta para Agendado. No servidor, os dois são o mesmo horário marcado, com a confirmação de presença num campo separado.

## Snapshot comercial

Ao confirmar um agendamento, preço e duração acordados ficam associados àquele atendimento. Alterações posteriores no catálogo de serviços não modificam automaticamente agendamentos já existentes.

## Operação humana x IA

- mensagem manual enviada pelo profissional pausa a IA na conversa;
- apenas visualizar a conversa não pausa;
- após handoff, a IA só retorna durante a mesma sessão quando o profissional escolher retomar;
- uma nova sessão após 24h pode voltar à IA automaticamente;
- em erro crítico da IA, o cliente não recebe mensagem automática de infraestrutura.

## Registro de atividade

Tudo o que a profissional ou a IA fazem no negócio fica registrado (D-176):

- agendamento marcado, remarcado, com serviços ou duração alterados, cancelado, concluído, com falta, presença confirmada ou valor final, por qualquer um dos dois;
- cadastro e edição de cliente, responsável, observação, etiqueta e preferência (inclusive o que a IA aprende sobre a pessoa);
- cobrança anotada, paga, em parte ou inteira, e cancelada;
- aprovação de mensagens de retorno;
- criação, edição e arquivamento de serviço e a instrução privada para a IA;
- bloqueio, compromisso pessoal, horário extra e indisponibilidade;
- mudança de configuração: negócio, IA ligada/pausada/estilo, horários, regras de oferta, lembretes, avisos, retenção, WhatsApp e conta;
- assumir, devolver, encerrar e categorizar conversa, contato ignorado e quando a IA passa a conversa para a profissional;
- importação da Minha Agenda (início e conclusão, com as contagens).

Cada registro diz quem fez (você ou a IA), quando, o quê e, numa alteração, o valor de antes e o de depois de cada campo. O registro só cresce: ninguém edita nem apaga uma linha; ele só sai junto com o negócio inteiro, na exclusão da conta. Cada negócio vê apenas o próprio registro.

Não viram atividade: a conclusão automática de atendimento vencido e cada item importado um a um (a importação aparece como um passo só).

## Conversas pessoais

Conversas são organizadas em:

- Comercial
- Não classificadas
- Pessoal

Contato e conversa são conceitos separados. Um contato predominantemente pessoal pode iniciar uma conversa comercial em outro momento.

Configuração manual sempre prevalece sobre classificação automática.

## Ignorar IA

Um contato marcado como **Ignorar IA**:

- nunca recebe resposta da IA;
- seu conteúdo não é usado pela IA;
- continua podendo aparecer na Avenly conforme organização da inbox.

## Uma única importação

Cada negócio pode concluir apenas uma importação do Minha Agenda.

- falha total não consome a importação;
- importação parcial permanece aberta até conclusão explícita;
- após `Concluir importação`, não existe nova importação;
- credenciais deixam de ser usadas;
- alterações futuras no Minha Agenda não chegam à Avenly.

## Relacionado

- [[01-Regras/02-Agenda-e-Agendamentos]]
- [[01-Regras/03-IA-e-Conversas]]
- [[01-Regras/05-WhatsApp]]
- [[02-Fluxos/06-Retorno-de-Clientes]]
- [[02-Fluxos/07-Cobrancas]]
- [[00-Produto/02-Escopo-do-MVP]]
