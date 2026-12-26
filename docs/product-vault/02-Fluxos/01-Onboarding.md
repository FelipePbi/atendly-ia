---
title: Onboarding
aliases: [Fluxo de Onboarding]
tags: [avenly, onboarding, fluxo]
status: vigente
---

# Onboarding

## Objetivo

Levar o usuário ao primeiro valor percebido rapidamente, sem exigir toda configuração avançada antes de entrar no produto.

O primeiro valor é **ver a IA simulando um atendimento real usando os dados do próprio negócio**.

Ativação real do WhatsApp vem depois.

## Princípios

- mobile-first;
- uma decisão principal por tela sempre que fizer sentido;
- evitar formulários longos;
- evitar scroll desnecessário;
- não comprimir legibilidade apenas para eliminar scroll;
- salvar progresso a cada etapa concluída;
- permitir voltar livremente;
- não exibir menus da área logada durante onboarding;
- progresso mostrado por grandes blocos, não por quantidade de telas.

## Quatro blocos

1. **Seu negócio**
2. **Sua agenda**
3. **Sua IA**
4. **WhatsApp**

## Fluxo consolidado

```mermaid
flowchart TD
    A[Boas-vindas] --> B[Segmento + nome]
    B --> C[Modalidade]
    C --> D{Local próprio?}
    D -->|Sim| E[Endereço]
    D -->|Não| F[Já usa outro sistema?]
    E --> F
    F -->|Importar agora| G[Importação Minha Agenda]
    F -->|Começar do zero| H[Primeiro serviço]
    F -->|Importar depois| H
    G --> I{Agenda mínima válida?}
    H --> J[Adicionar outro serviço?]
    J --> K[Dias de atendimento]
    K --> L[Horários]
    L --> I
    I -->|Não| M[Corrigir pendência necessária]
    M --> I
    I -->|Sim| N[Demonstração automática da IA]
    N --> O[Escolher estilo]
    O --> P[Conectar WhatsApp agora?]
    P -->|Depois| Q[Conclusão com IA inativa]
    P -->|Agora| R[Fluxo WhatsApp]
    R --> S[Contatos ignorados opcional]
    S --> T[Teste real]
    T --> U[Sucesso + IA ativa]
```

## 1. Boas-vindas

Tela curta:

> Configure sua Avenly em poucos passos.

CTA:

> Começar

Sem carrossel e sem tutorial longo.

## 2. Segmento + nome

Perguntar:

- segmento;
- como os clientes conhecem o negócio/profissional.

Segmentos frequentes + `Outro`.

O nome pode ser pessoal ou comercial.

## 3. Modalidade

Seleção múltipla:

- Local próprio
- Domicílio
- Online

Se local próprio, pedir endereço em campos separados: CEP, rua, número, complemento (opcional), bairro, cidade e estado. O número é obrigatório, salvo quando a pessoa marca "Sem número". Configurações › Negócio usa o mesmo formulário.

O CEP preenche rua, bairro, cidade e estado; a pessoa completa o número e pode corrigir tudo. CEP não encontrado ou serviço fora do ar não travam: os campos continuam livres ([[../../migration/DECISIONS#D-215|D-215]]).

Área de atendimento a domicílio pode ser configurada depois.

## 4. Sistema atual

Pergunta:

> Você já usa algum sistema para organizar seus clientes e agendamentos?

Ações:

- `Sim, importar do Minha Agenda` (é a única origem; dizer o nome aqui evita que quem usa outro sistema só descubra duas telas depois)
- `Não, começar do zero`

Se sim:

- `Importar agora` — principal
- `Fazer depois` — secundário

## 5A. Começar do zero

Cadastrar pelo menos um serviço.

Campos:

- nome;
- duração;
- preço opcional com tipo.

Depois:

- `Adicionar outro serviço`
- `Continuar`

Um serviço adicional aberto nunca se perde: com ele preenchido, o botão vira `Salvar serviço e continuar`. Cada serviço já salvo pode ser editado ou removido na mesma tela.

Recorrência, descrição avançada e regras internas ficam para a tela de Serviços depois.

## 5B. Importação

Antes de a importação começar, a tela tem `Voltar` e a saída `Uso outro sistema, começar do zero`.

Se importação trouxer serviços e horários válidos, não pedir recadastro.

Se faltar horário, direcionar para configuração de horários.

Se nenhum serviço importado estiver operacional, corrigir pelo menos um antes da demonstração.

## 6. Dias e horários

- selecionar dias de atendimento;
- definir horário-base;
- permitir personalizar por dia.

Os dias escolhidos ficam gravados ao continuar, antes dos horários: recarregar a página não volta para segunda a sexta. A tela avisa que pausas e folgas se configuram depois e que feriado conta como dia normal.

Não configurar nesse momento:

- almoço/bloqueios;
- disponibilidade extra;
- antecedência;
- granularidade;
- recorrência.

## 7. Demonstração da IA

Demonstração automática, curta e visualmente trabalhada, usando dados reais.

Mostrar conversa e eventos discretos como:

- cliente identificado;
- serviço reconhecido;
- agenda consultada;
- horário encontrado;
- agendamento simulado.

No mobile esses eventos entram no próprio fluxo da demonstração.

Abertura: o título aparece sozinho no centro e some, a descrição aparece no centro e some, e os dois ficam fixos no topo; só então a conversa começa, com "digitando…" antes de cada mensagem. "Continuar" só aparece depois da última mensagem; até lá há `Pular demonstração`, e quem já viu não espera de novo. A sequência roda também com movimento reduzido.

Toda conversa de exemplo (boas-vindas, demonstração, estilos da IA, prévia do teste real) usa o serviço real do negócio quando ele existe e fala do jeito do segmento escolhido (ex.: Barbearia "Fala! Quanto tá…", Unhas com 💅). Sem serviço, usa um serviço típico do segmento; sem segmento, o exemplo genérico.

## 8. Estilo

Depois da demonstração:

> Gostou da forma como a IA conversou?

Opções:

- Profissional
- Equilibrada
- Descontraída

Default: Equilibrada.

Ao trocar, mostrar amostra imediata da mesma frase/resposta nos estilos.

## 9. WhatsApp

Explicar conexão e permitir:

- `Conectar meu WhatsApp`
- `Fazer isso depois`

Se pular, onboarding é considerado concluído, mas IA fica inativa.

Depois de conectar, a etapa opcional de contatos ignorados mostra as conversas que já chegaram na Avenly e os contatos do WhatsApp do número conectado (lidos na hora, nunca gravados; de quem é marcado ficam o número e o nome), além de "Adicionar por telefone". Na primeira vez quase não há conversas, por isso os contatos do aparelho são a fonte principal. Configurações › WhatsApp › Contatos ignorados busca nas mesmas duas fontes.

## 10. Conclusão sem WhatsApp

Mensagem positiva:

> **Sua Avenly está configurada.**
> Conecte seu WhatsApp quando quiser colocar a IA para atender seus clientes.

Ações:

- `Ir para o início` — principal
- `Conectar agora` — secundária

## Checklist pós-onboarding

Enquanto IA não estiver ativa, Home mostra:

- serviço operacional;
- horários configurados;
- WhatsApp conectado;
- teste concluído.

Itens concluídos aparecem marcados até ativação.

Depois da ativação, checklist desaparece.

## Relacionado

- [[03-UX-UI/03-Onboarding-UX]]
- [[02-Fluxos/05-Importacao-Unica]]
- [[02-Fluxos/02-Ativacao-e-Teste-do-WhatsApp]]
