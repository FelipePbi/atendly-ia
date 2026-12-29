---
title: Responsividade Mobile-First
aliases: [Responsividade Avenly]
tags: [avenly, responsivo, mobile]
status: vigente
---

# Responsividade Mobile-First

## Mobile

### Navegação

Bottom nav:

- Início
- Conversas
- Agenda
- Clientes
- Mais

A partir de 600 px entram mais destinos, até todos em 960 px: [[00-Produto/04-Navegacao-e-Modulos]].

### Ação contextual

Botão `+` pode mudar de função conforme módulo:

- Agenda → novo evento;
- Clientes → novo cliente;
- Serviços → novo serviço.

### Formulários

Fluxos complexos usam telas full-screen em vez de modais pequenos.

### Agenda

- `Dia` como visualização principal e padrão;
- `Semana` e `Mês` também disponíveis;
- seletor horizontal de datas e grade das 24 horas na visualização `Dia`, com o espaço vazio clicável ([[../../migration/DECISIONS#D-240|D-240]]);
- solução própria para cada visualização, sem comprimir uma grade desktop para caber no celular;
- a grade rola sozinha, sem rolar a página;
- `+` abre a escolha Agendamento / Bloquear horário.

### Conversas

- abas Comercial / Não classificadas / Pessoal;
- lista primeiro;
- chat full-screen após selecionar;
- perfil do cliente acessível pelo cabeçalho.

### Clientes

- lista;
- busca visível;
- resumo mínimo por linha;
- perfil em tela própria.

### Serviços

- lista compacta;
- editar em tela própria.

### Configurações

`Mais` abre um cartão no centro com os destinos que não couberam na barra ([[../../migration/DECISIONS#D-186|D-186]], [[../../migration/DECISIONS#D-204|D-204]]).

### Orientação

No celular, a Avenly é só vertical (decisão de 2026-10-12). Instalada na tela inicial, ela trava o retrato ao abrir, só quando a tela é de celular (menor lado abaixo de 600 px). No navegador, que não deixa a página travar a rotação, o celular deitado mostra o aviso "Gire o celular" cobrindo a tela. Não desenhar layout de celular na horizontal. Tablet e desktop não são afetados: o tablet abre e fica na orientação em que está, também instalado ([[../../migration/DECISIONS#D-211|D-211]]).

## Tablet

Comportamento base semelhante ao mobile.

Em landscape:

- Conversas: lista + chat;
- Agenda: oferecer `Dia`, `Semana` e `Mês`, aproveitando a largura para aumentar a densidade sem prejudicar a leitura;
- detalhes adicionais podem aparecer sem obrigar layout desktop completo.

## Notebook

Pode usar estrutura desktop, mas evitar três painéis apertados.

Exemplo Conversas:

- lista + chat;
- cliente abre sob demanda.

## Desktop

### Conversas

Quando largura permitir:

`lista | chat | cliente`

### Agenda

- `Semana` é a visualização padrão até a pessoa escolher outra;
- `Dia` e `Mês` permanecem disponíveis;
- mostrar mais contexto conforme o espaço permitir, sem excesso de informação.

### Clientes

Lista/tabela compacta com mais colunas.

### Home

Pode mostrar mais contexto e métricas sem transformar a tela em dashboard analítico.

## Dias visíveis na Agenda

O usuário pode ocultar dias da semana apenas da visualização, principalmente em `Semana` e `Mês`. O espaço liberado deve ser redistribuído entre os dias visíveis de forma adequada ao dispositivo.

Ocultar um dia não altera disponibilidade nem significa que o negócio está fechado nesse dia. O usuário pode voltar a exibi-lo a qualquer momento.

## Regra de progressão

Responsive design deve seguir:

> **Adicionar contexto conforme o espaço aumenta**, e não “esconder problemas do desktop” quando o espaço diminui.

## Relacionado

- [[03-UX-UI/01-Principios-de-UX-UI]]
- [[00-Produto/04-Navegacao-e-Modulos]]
