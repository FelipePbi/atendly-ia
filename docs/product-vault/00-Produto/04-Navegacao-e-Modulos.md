---
title: Navegação e Módulos
aliases: [Arquitetura da Informação Avenly]
tags: [avenly, navegacao, ia]
status: vigente
---

# Navegação e Módulos

## Mobile

Bottom navigation:

1. **Início**
2. **Conversas**
3. **Agenda**
4. **Clientes**
5. **Mais**

**Mais** abre um cartão no centro com os destinos que não couberam na barra:

- Retorno
- Serviços
- Faturamento
- Cobranças
- Notificações
- Configurações

e, abaixo deles, `Sua conta` e `Sair`.

## Tablet

Base semelhante ao mobile, ganhando painéis adicionais quando a largura permitir. A barra inferior mostra mais destinos conforme a largura, na mesma ordem: seis a partir de 600 px, oito a partir de 768 px e todos a partir de 960 px, quando `Mais` dá lugar a `Conta` ([[../../migration/DECISIONS#D-194|D-194]], [[../../migration/DECISIONS#D-244|D-244]]).

Exemplos:

- Conversas: lista + chat em landscape;
- Agenda: opções `Dia`, `Semana` e `Mês`, com maior densidade em landscape.

## Notebook/Desktop

Sidebar, a partir de 1100 px:

- Início
- Conversas, com a quantidade de não lidas
- Agenda
- Clientes
- Retorno
- Serviços
- Faturamento
- Cobranças
- Configurações
- Notificações, com o contador

No pé da sidebar: o estado da IA e do WhatsApp e a conta. Não há barra no topo.

## Home

A Home responde prioritariamente:

> **“Tem alguma coisa que eu preciso fazer agora?”**

Hierarquia:

1. estado da IA/WhatsApp;
2. pendências: perguntas da IA, quem espera atendimento e serviços a revisar;
3. novidades das clientes e cobranças de hoje;
4. atendimentos do dia e faturamento, sem transformar a Home em BI.

## Configurações

Três grupos:

- **Atendimento:** Serviços, IA e WhatsApp;
- **Seu negócio:** Negócio e Agenda;
- **Dados e conta:** Importação, Conversas, Atividade, Aparência e Conta.

As configurações do Retorno ficam dentro de Retorno.

Configurações devem estar divididas por objetivo, evitando uma única tela longa.

## Relacionado

- [[03-UX-UI/02-Responsividade-Mobile-First]]
- [[03-UX-UI/04-Especificacao-das-Telas]]
