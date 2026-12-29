---
title: Fluxos de Agendamento
aliases: [Fluxos da Agenda]
tags: [avenly, agendamento, fluxo]
status: vigente
---

# Fluxos de Agendamento

## Fluxo feliz via IA

```mermaid
flowchart TD
    A[Cliente expressa intenção] --> B[Identificar serviço]
    B --> C{Serviço claro?}
    C -->|Não| D[Perguntar/confirmar serviço]
    C -->|Sim| E[Consultar disponibilidade]
    D --> E
    E --> F[Oferecer até 3 opções relevantes]
    F --> G[Cliente escolhe]
    G --> H[Hold temporário]
    H --> I[Resumo explícito]
    I --> J{Confirmação clara?}
    J -->|Não/ambígua| K[Pedir confirmação clara]
    K --> J
    J -->|Sim| L[Criar agendamento]
    L --> M[Enviar confirmação final]
```

## Serviço provável pelo histórico

Se cliente possui padrão forte:

> Seria para o corte novamente?

Após “sim”, serviço fica confirmado e fluxo segue.

## Sem serviço informado

Sem contexto suficiente, a IA não deve mostrar disponibilidade genérica porque duração do atendimento é necessária.

## Multi-serviço

Cliente pode pedir vários serviços na mesma conversa e no mesmo agendamento.

A IA interpreta linguagem natural, confirma conjunto e calcula duração total.

## Várias pessoas na mesma conversa

Exemplo:

> Quero marcar meu corte e depois unha para minha filha.

A IA pode gerenciar vários objetivos, um de cada vez, sempre deixando claro para quem cada agendamento está sendo feito.

Antes da confirmação final, incluir nome do cliente quando houver mais de uma pessoa envolvida.

## Horário indisponível

Se o horário pedido não existir:

- oferecer opções próximas válidas;
- se não houver no mesmo dia, buscar próximos dias dentro da janela configurada;
- não fazer encaixe automaticamente.

## Cliente insiste em exceção

Horário **fora do expediente**, em dia fechado ou feriado: a IA diz que vai confirmar, pergunta à profissional e segue a conversa. Com o Sim, aquele dia e aquela hora ficam liberados só para essa cliente, e a IA marca ([[../../migration/DECISIONS#D-237|D-237]]).

Horário **ocupado** não vira pergunta: a IA oferece os mais próximos. Se a cliente insistir ou pedir a profissional, é atendimento humano.

## Cancelamento

1. identificar agendamento correto;
2. verificar política;
3. confirmar intenção;
4. cancelar;
5. enviar resumo;
6. perguntar se deseja remarcar.

## Remarcação

1. preservar horário atual;
2. buscar novas opções;
3. aplicar hold na nova opção;
4. confirmar com cliente;
5. somente então substituir horário antigo;
6. enviar resumo final.

## Recorrência

Para serviço recorrente e pedido de múltiplos próximos atendimentos:

1. identificar quantidade;
2. aplicar intervalo padrão do serviço;
3. buscar disponibilidade em cada período;
4. ajustar para horários próximos quando necessário;
5. apresentar todas as ocorrências juntas;
6. realizar hold nas opções;
7. criar somente após confirmação global.

## Confirmação única e encerramento (Goal057/U-06)

Ao pedir confirmação de agendamento, remarcação ou cancelamento, a IA faz **uma única** pergunta clara ("Posso confirmar?"), sem repetir a pergunta nem pedir 2–3 confirmações para a mesma operação. Assim que a cliente confirma, a IA registra o efeito e só então responde com a conclusão.

Ao concluir a operação, a IA diz o que ficou gravado e encerra curto: "Marcado! / Pedicure na quarta (20/01) às 9h / Te espero!" ([[../../migration/DECISIONS#D-234|D-234]]). Nunca uma frase de conclusão sobre algo que ainda não foi gravado.

## Depois de marcar

O agendamento nasce **Agendado**. O lembrete pergunta se a cliente vem; o "sim" dela o torna **Confirmado**, e um "não" abre remarcação ou cancelamento. A profissional também pode confirmar por ela ([[../../migration/DECISIONS#D-242|D-242]]). O que a cliente confirma, remarca ou cancela aparece para a profissional em "Novidades das clientes" ([[../../migration/DECISIONS#D-238|D-238]]).

## Pela profissional

- Tocar em qualquer horário vazio da grade do Dia ou da Semana abre o novo agendamento com dia e hora preenchidos ([[../../migration/DECISIONS#D-240|D-240]]).
- Cliente com pagamento em aberto: a tela lembra ao escolhê-la, sem impedir de marcar ([[02-Fluxos/07-Cobrancas]]).
- Um agendamento marcado pode ser editado inteiro, com o aviso à cliente opcional ([[../../migration/DECISIONS#D-236|D-236]]).

## Cliente some

Não fazer follow-up automático.

Quando retorna depois do hold:

- consultar novamente;
- se horário ainda estiver livre, confirmar;
- se não estiver, oferecer alternativas.

## Relacionado

- [[01-Regras/02-Agenda-e-Agendamentos]]
- [[01-Regras/03-IA-e-Conversas]]
- [[02-Fluxos/04-Handoff-e-Atendimento-Humano]]
