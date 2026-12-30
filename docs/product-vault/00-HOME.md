---
title: Home da Documentação
aliases: [MOC Avenly, Índice Avenly]
tags: [avenly, moc, produto]
status: vigente
---

# Avenly — Mapa da documentação

## Produto

1. [[00-Produto/01-Visao-do-Produto]]
2. [[00-Produto/02-Escopo-do-MVP]]
3. [[00-Produto/03-Publico-e-Proposta-de-Valor]]
4. [[00-Produto/04-Navegacao-e-Modulos]]
5. [[00-Produto/06-Area-Administrativa]]

## Regras do produto

1. [[01-Regras/01-Regras-de-Negocio]]
2. [[01-Regras/02-Agenda-e-Agendamentos]]
3. [[01-Regras/03-IA-e-Conversas]]
4. [[01-Regras/04-Clientes-e-Memoria]]
5. [[01-Regras/05-WhatsApp]]
6. [[01-Regras/06-Importacao-Minha-Agenda]]
7. [[01-Regras/07-Lembretes-Notificacoes-e-Instabilidade]]
8. [[01-Regras/08-Privacidade-e-Retencao]]

## Fluxos

1. [[02-Fluxos/01-Onboarding]]
2. [[02-Fluxos/02-Ativacao-e-Teste-do-WhatsApp]]
3. [[02-Fluxos/03-Fluxos-de-Agendamento]]
4. [[02-Fluxos/04-Handoff-e-Atendimento-Humano]]
5. [[02-Fluxos/05-Importacao-Unica]]
6. [[02-Fluxos/06-Retorno-de-Clientes]]
7. [[02-Fluxos/07-Cobrancas]]
8. [[02-Fluxos/08-Area-da-Cliente]] (desenho confirmado, não implementado)
9. [[02-Fluxos/09-Novidades-da-Area-da-Cliente]] (retrospectiva implementada; o resto, planejado)

## UX/UI

1. [[03-UX-UI/01-Principios-de-UX-UI]]
2. [[03-UX-UI/02-Responsividade-Mobile-First]]
3. [[03-UX-UI/03-Onboarding-UX]]
4. [[03-UX-UI/04-Especificacao-das-Telas]]
5. [[03-UX-UI/05-Design-System-Conceitual]]
6. [[03-UX-UI/06-Copy-e-Linguagem]]

## Go-to-market

1. [[05-Go-to-Market/01-Publico-Alvo-e-Posicionamento]]
2. [[05-Go-to-Market/02-Oferta-e-Planos]]
3. [[05-Go-to-Market/03-Landing-Page]]
4. [[05-Go-to-Market/04-Landing-Page-Copy]]

## Referência

- [[04-Referencia/01-Glossario]]
- [[04-Referencia/02-Decisoes-Substituidas]]
- [[04-Referencia/99-Perguntas-e-Respostas]]
- [[04-Referencia/04-Refinamento-da-Fidelidade]]

## Fluxo macro

```mermaid
flowchart TD
    A[Cadastro] --> B[Seu negócio]
    B --> C{Já usa outro sistema?}
    C -->|Importar agora| D[Importação única]
    C -->|Depois / começar do zero| E[Serviços]
    D --> F{Agenda mínima operacional?}
    E --> G[Disponibilidade]
    G --> F
    F -->|Não| H[Corrigir pendências]
    H --> F
    F -->|Sim| I[Demonstração automática da IA]
    I --> J[Escolher estilo da IA]
    J --> K{Conectar WhatsApp agora?}
    K -->|Não| L[Home com checklist de ativação]
    K -->|Sim| M[Conectar WhatsApp]
    M --> N[Contatos ignorados opcional]
    N --> O[Teste real de ativação]
    O --> P[IA ativa]
    P --> Q[Home]
    L --> M
```

## Direções futuras e limites

- [[00-Produto/05-Internacionalizacao-Futura]]
- [[04-Referencia/03-Temas-Adiados]]
