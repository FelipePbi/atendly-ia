---
title: Escopo do MVP
aliases: [MVP Avenly, Escopo Avenly]
tags: [avenly, mvp, escopo]
status: vigente
---

# Escopo do MVP

## Regra de escopo

Existe **um único MVP**.

O desenvolvimento pode ser dividido em etapas sequenciais de implementação, mas essas etapas não são MVPs menores nem versões de validação isoladas.

A validação prática começa somente quando o MVP completo definido nesta documentação estiver concluído.

## Validação inicial

O sistema deve ser desenvolvido com aparência e comportamento de produto real, sem comunicação de “beta”.

Primeiros usuários controlados:

- o próprio criador do produto;
- sua namorada, que trabalha em um estúdio de beleza;
- uso com operação e clientes reais.

Não criar infraestrutura especial de beta apenas para esse momento.

## Incluído no MVP

### Conta e negócio

- cadastro e login;
- recuperação de senha apenas representada visualmente no frontend, sem serviço real nesta fase;
- um usuário por negócio;
- um profissional por negócio;
- um número de WhatsApp por negócio;
- dados básicos e modalidades do negócio.

### Agenda

- Agenda Avenly como agenda oficial;
- serviços;
- clientes;
- disponibilidade semanal;
- diferenças de horário por dia;
- disponibilidade excepcional;
- bloqueios recorrentes;
- compromissos pessoais;
- criação manual de agendamentos;
- criação de agendamentos pela IA;
- multi-serviço;
- holds de horário;
- cancelamento e remarcação;
- recorrência orientada pela configuração do serviço;
- status e histórico operacional;
- valor final cobrado opcional;
- faturamento dos atendimentos (D-177): quanto foi atendido por dia, semana, mês e ano, por serviço, sem cobrança, pagamento ou caixa;
- cobranças ([[../../migration/DECISIONS#D-244|D-244]]): quem ficou devendo, quanto e até quando, com lembrete pelo WhatsApp ([[02-Fluxos/07-Cobrancas]]).

### IA e WhatsApp

- conexão do WhatsApp;
- uso de número pessoal ou comercial;
- IA identificando intenção comercial;
- Comercial / Não classificadas / Pessoal;
- contatos com IA ignorada;
- atendimento automatizado;
- handoff para humano;
- pausa quando o profissional responde manualmente;
- chat dentro da Avenly;
- sugestões de resposta no atendimento humano;
- compreensão de áudio;
- imagens gerando handoff;
- documentos visíveis sem interpretação pela IA;
- três estilos de linguagem;
- FAQ e conhecimento do negócio;
- teste real de ativação;
- lembretes de agendamento;
- confirmação, cancelamento e remarcação via WhatsApp.

### Clientes

- cadastro e histórico;
- observações;
- tags;
- preferências;
- relações entre clientes;
- métricas básicas do cliente, em linguagem natural no perfil;
- cliente sem telefone em casos manuais específicos.

### Migração

- uma única importação do Minha Agenda;
- durante onboarding ou posteriormente;
- preview;
- conflitos;
- importação parcial;
- conclusão explícita;
- histórico da importação;
- nenhuma reimportação posterior.

### Operação

- Home operacional;
- Agenda;
- Conversas;
- Clientes;
- Serviços;
- Configurações;
- notificações;
- alertas críticos;
- retenção de conversas.

## Fora do MVP

- planos e cobrança;
- fidelidade;
- indicação;
- página do cliente;
- campanhas e marketing proativo;
- reativação automática de clientes;
- aniversário;
- pedido automático de avaliação;
- receber pagamentos pelo Avenly;
- cobrança de sinal;
- módulo financeiro (despesas, recebimentos, caixa — o Faturamento só soma atendimentos);
- multi-profissional;
- múltiplos usuários/permissões;
- vários números de WhatsApp por negócio;
- app nativo;
- push mobile;
- analytics avançado;
- relatórios PDF/Excel;
- exportação de dados;
- integrações com CRM/ERP;
- personalização avançada da IA usando conversas reais;
- prompt livre para o usuário;
- Instagram/Facebook;
- IA em grupos de WhatsApp;
- interpretação de imagens pela IA;
- interpretação de documentos pela IA;
- uploads de PDFs como base de conhecimento;
- lista de espera;
- Google Calendar ou qualquer sincronização de agenda externa.

## Monetização

Não implementar camada comercial antes da validação prática.

A direção de planos foi definida em 2026-10-01 — **Grátis** (agenda e operação manual) e **Pro** (tudo que envolve WhatsApp e IA), com teste de 14 dias sem cartão — em [[05-Go-to-Market/02-Oferta-e-Planos]]. Valores e tiers seguem em aberto, e a camada comercial continua fora do MVP.

## Relacionado

- [[00-Produto/01-Visao-do-Produto]]
- [[01-Regras/01-Regras-de-Negocio]]
- [[04-Referencia/03-Temas-Adiados]]
