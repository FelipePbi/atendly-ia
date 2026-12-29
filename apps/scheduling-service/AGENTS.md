# AGENTS.md — Scheduling Service

## Fonte de produto

Leia `../../docs/product-vault/01-Regras/02-Agenda-e-Agendamentos.md` e `06-Importacao-Minha-Agenda.md` antes de alterar comportamento de agenda.

## Premissa central

**Agenda Avenly é a única agenda operacional oficial.**

Minha Agenda não é uma alternativa de runtime. Ela existe apenas como origem de uma importação concluída uma única vez por negócio.

Não trate como requisito atual:

- source switching;
- provider ativo por tenant;
- sincronização;
- reimportação;
- Agenda Avenly → Minha Agenda.

O código já não tem nada disso. A restrição do banco em `CalendarSettings.source` impede que volte.

## Regras de agenda

- disponibilidade semanal por dias/horários;
- bloqueios e compromissos pessoais ocupam agenda;
- disponibilidade extra pode abrir exceções;
- multi-serviço soma duração;
- serviço inativo não cria novo atendimento pela IA;
- humano pode forçar sobreposição com alerta;
- IA nunca cria encaixe;
- hold de 5 minutos durante confirmação;
- remarcação preserva o horário antigo até confirmação do novo;
- cancelamento preserva histórico;
- agendamentos preservam valores/duração acordados quando catálogo muda;
- todo agendamento nasce marcado, sem presença confirmada; mudar dia ou hora apaga a confirmação (D-242);
- horário liberado pela profissional para um caso (`BookingGrant`) vale por cima do expediente e do bloqueio, nunca de outro atendimento (D-237).

## Rotas só de pessoa

Bloqueio, exceção, liberação de horário, retorno e cobrança são decisão da profissional: a rota chama `requireHumanCaller`, e a credencial da IA é recusada.

## Tabela nova

Toda tabela com `tenantId` entra em `TENANT_PURGE_TABLES` (`tenantPurge.ts`) e na semente de `goal025-tenant-purge.test.ts`, para sair com a exclusão da conta.

## Recorrência

Recorrência pertence ao serviço como frequência padrão.

Quando cliente pede múltiplas próximas ocorrências, a IA usa essa frequência para procurar opções e apresenta o conjunto antes de confirmar.

Depois de criados, os agendamentos são operacionais independentes; não criar experiência de série infinita por requisito de produto.

## Importação

Uma única migração pode trazer serviços, clientes, disponibilidade, futuros e histórico do Minha Agenda.

Depois de `Concluir importação`, não existe nova importação.
