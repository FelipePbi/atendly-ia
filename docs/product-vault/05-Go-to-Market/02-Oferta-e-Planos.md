---
title: Oferta e Planos
aliases: [Planos Avenly, Grátis e Pro, Monetização]
tags: [avenly, go-to-market, monetizacao, planos]
status: direcao
---

# Oferta e Planos

Direção de monetização definida em 2026-10-01. **Não é escopo de implementação do MVP**: planos e cobrança continuam fora do MVP ([[00-Produto/02-Escopo-do-MVP]]). Este documento orienta comunicação (landing page) e o desenho futuro da camada comercial.

## Estrutura de planos

Dois planos iniciais:

### Grátis

Tudo o que é operação manual do negócio:

- Agenda Avenly;
- serviços;
- agendamentos manuais;
- faturamento (D-177: soma dos atendimentos por dia, semana, mês e ano, por serviço; não é financeiro nem pagamento);
- cobranças ([[../../migration/DECISIONS#D-244|D-244]]): anotar e acompanhar quem ficou devendo.

Em aberto: se **Clientes e histórico** entram no Grátis (presumido que sim, por fazerem parte da agenda — confirmar).

### Pro

**Tudo o que envolve WhatsApp**, além de tudo do Grátis:

- IA atendendo no WhatsApp;
- conexão do WhatsApp;
- agendamentos, remarcações e cancelamentos pela IA;
- lembretes e confirmação pelo WhatsApp;
- compreensão de áudio;
- três estilos de linguagem;
- atendimento humano com sugestões de resposta;
- perguntas da IA à profissional;
- retorno de clientes;
- mensagem de cobrança pelo WhatsApp.

Regra de corte: **se depende do WhatsApp ou da IA atendendo, é Pro.**

Exceção decidida em 2026-12-29 ([[../../migration/DECISIONS#D-247|D-247]]): a [[02-Fluxos/08-Area-da-Cliente|área da cliente]] (cartão fidelidade, indicação e página de consulta) também será Pro, mesmo nas partes que não usam WhatsApp. Ainda não existe: não anunciar.

O nome "Pro" foi escolhido por ser reconhecível pelo público (ex.: Canva Pro).

## Teste grátis

- **14 dias de Pro grátis, sem cartão de crédito.**
- O teste começa **quando a IA fica ativa** (conexão do WhatsApp), não no cadastro.
- A agenda pode ser usada antes do teste começar.
- Fim do teste sem assinatura: o negócio volta ao Grátis — IA pausa, dados permanecem.

## Regras de comunicação da oferta

- **CTA único: "Começar grátis".** A usuária não escolhe plano no cadastro.
- O Grátis é usado como **reversão de risco**, não como produto vendido no hero.
- Usar **"plano grátis"** — **não** usar "grátis para sempre".
- **Sem escassez nem urgência** (nada de vagas limitadas ou condição de fundadora).
- Preço do Pro ainda não definido: comunicar com placeholder até a decisão.

## Em aberto

- valor do Pro;
- regra de cancelamento após o teste;
- Clientes e histórico no Grátis;
- tiers adicionais e cobrança multi-profissional (hipótese 430 do [[04-Referencia/99-Perguntas-e-Respostas]] continua hipótese).

## Relacionado

- [[04-Referencia/03-Temas-Adiados]]
- [[04-Referencia/02-Decisoes-Substituidas]]
- [[05-Go-to-Market/03-Landing-Page]]
