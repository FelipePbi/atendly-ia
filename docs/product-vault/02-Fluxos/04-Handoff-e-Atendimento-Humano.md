---
title: Handoff e Atendimento Humano
aliases: [Fluxo de Handoff]
tags: [avenly, handoff, atendimento]
status: vigente
---

# Handoff e Atendimento Humano

## Quando ocorre

- cliente pede uma pessoa;
- IA não consegue entender com confiança suficiente;
- negociação de preço;
- exceção que não se resolve com um sim ou não (a que se resolve vira pergunta rápida, sem pausar a IA: [[../../migration/DECISIONS#D-237|D-237]]);
- reclamação que precisa de decisão humana;
- pergunta relevante sem informação cadastrada;
- imagem recebida;
- falha da IA;
- falha de agenda/operação;
- ameaça/assédio persistente;
- regra do serviço exige humano.

## Estado

Ao realizar handoff:

- IA pausa;
- conversa fica `Aguardando você`;
- sobe de prioridade na aba em que está (Comercial ou Não classificadas) e entra no contador dela;
- profissional recebe notificação relevante.

## Abrir x assumir

Abrir a conversa não altera o estado.

Somente quando o profissional envia uma mensagem:

> `Aguardando você` → `Você atendendo`

## Onde responder

Profissional pode responder:

- pela Avenly;
- pelo próprio WhatsApp.

Qualquer mensagem manual detectada pausa a IA.

## Sugestões da IA

Quando o humano está atendendo dentro da Avenly, a IA pode sugerir resposta acima do campo de texto.

O profissional pode:

- usar;
- editar;
- ignorar.

A sugestão nunca é enviada automaticamente.

## Retomar IA

Durante a mesma sessão, o profissional precisa escolher `Retomar IA`.

Ao retomar, IA reavalia o contexto atual em vez de simplesmente continuar cegamente do ponto anterior: ela atende a partir da próxima mensagem do cliente. A mensagem que já estava sem resposta continua com a profissional, e a janela de `Retomar IA` avisa.

Uma nova sessão futura, após aproximadamente 24h, pode voltar à IA automaticamente.

## Transparência para cliente

Não enviar mensagens automáticas anunciando troca entre IA e humano.

Se cliente perguntar se está falando com o profissional, responder honestamente quando for a IA.

## Relacionado

- [[01-Regras/03-IA-e-Conversas]]
- [[01-Regras/05-WhatsApp]]
