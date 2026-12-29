# Migração do Avenly

> **Ciclo encerrado no Goal150 (2026-10-09). Pasta histórica, com uma exceção:** [DECISIONS](DECISIONS.md) continua vivo e recebe toda decisão nova. Depois do Goal150 o trabalho passou a ser pedido direto do usuário, sem Goal nem review próprio. Para o estado atual do sistema, leia [`../architecture/visao-geral.md`](../architecture/visao-geral.md), e não o CURRENT_STATE, que para no Goal150.

Esta pasta contém a auditoria independente, a arquitetura alvo e o plano incremental para o único MVP do Avenly. Goal0 analisa e planeja; não implementa produto. Baseline histórica do Goal0: `5fb5d51abc1de58cb24718e7349d7a68ccaa7356`, auditada em 2026-09-05 — fotografia daquele momento, não a baseline operacional dos Goals seguintes. A **baseline aceita vigente** é o SHA do commit de fechamento do último Goal ACCEPTED e fica em [MIGRATION_STATUS](MIGRATION_STATUS.md).

**Tech Lead Agent:** Tech Lead / Architect / Reviewer; confronta evidências, decide direção técnica dentro do escopo, mantém plano e inspeciona implementações. **Developer Agent:** Developer / Executor; implementa o Goal vigente, migrations/contratos/testes e entrega diff/resultados para review. **IA Loop:** orchestrator; transporta, persiste estado e executa mecanicamente as transições já autorizadas, sem decidir aceite. Relatório do executor não substitui inspeção real. Os modelos que exercem cada papel estão em [AGENT_ROLES](AGENT_ROLES.md).

## Fontes e leitura

1. [Product Vault](../product-vault/00-HOME.md): regra soberana de produto/UX e escopo MVP.
2. [Claude Design](../design-reference/claude-design/README.md): visual/layout/motion subordinados ao vault; não é arquitetura ou código pronto.
3. `apps/`, `packages/` e Graphify: evidência do runtime e dependências; código confirma decisões importantes.
4. Documentos desta pasta: diagnóstico e propostas técnicas, sem alterar fontes soberanas neste Goal.

| Documento | Pergunta respondida |
| --- | --- |
| [CURRENT_STATE](CURRENT_STATE.md) | O que existe na baseline, quais fluxos/donos/tecnologias e o que foi realmente verificado? |
| [LEGACY_ASSESSMENT](LEGACY_ASSESSMENT.md) | Quais conceitos são substituídos, quais consumers os mantêm e quando podem sair? |
| [GAP_ANALYSIS](GAP_ANALYSIS.md) | Onde runtime/protótipo divergem do produto, com impacto/prioridade/dependências? |
| [REUSE_ANALYSIS](REUSE_ANALYSIS.md) | O que REUSE/REFACTOR/REPLACE/REMOVE/CREATE em frontend, backend, contratos e infra? |
| [TARGET_ARCHITECTURE](TARGET_ARCHITECTURE.md) | Qual destino físico/lógico, comunicação, ownership e garantias recomendados? |
| [DATA_MIGRATION](DATA_MIGRATION.md) | Como expandir/backfill/cortar/recuperar dados, separando migração interna de importação do usuário? |
| [DECISIONS](DECISIONS.md) | Que decisão está autorizada/proposta, quais alternativas e o que depende do usuário? |
| [MASTER_PLAN](MASTER_PLAN.md) | Qual sequência de 25 Goals, dependências, marcos, riscos e DoD? |
| [MIGRATION_STATUS](MIGRATION_STATUS.md) | O que está planejado/pronto/implementado/revisado/aceito, com commit e evidência? |
| [Goal001](goals/001-autorizar-alvo-instancia-evolution.md) e [review001](reviews/001-review.md) | Qual escopo foi implementado/aceito e qual diff/evidência sustenta o aceite? |
| [Goal002](goals/002-base-de-validacao-reproduzivel.md) | Qual o escopo aceito do Goal002? |
| [Goal003](goals/003-tenant-sessao-vinculo-whatsapp.md) | Qual o único próximo escopo executável READY para Claude? |
| [AUDIT_PROGRESS](AUDIT_PROGRESS.md) | Onde a auditoria parou/foi retomada, checkpoints, correções e limites? |

Fatos, inferências, divergências e propostas aparecem separados. “Factual concluído” significa evidência suficiente para planejamento, não certificação de produção nem execução de todos os testes. O histórico das interrupções está preservado no progresso.

## Ciclo de execução e manutenção

`Tech Lead gera Goal N → Developer implementa/testa → diff/testes/report → Tech Lead revisa → correção, se necessário → ACCEPTED → Tech Lead define as atualizações documentais → IA Loop valida invariantes e commita o fechamento do Goal N → o SHA vira baseline aceita → Tech Lead reavalia o roadmap → Tech Lead cria o Goal N+1 como READY → Developer executa`.

O commit de fechamento só existe depois do ACCEPTED declarado pelo Tech Lead; a execução mecânica do commit cabe ao IA Loop. O Developer entrega diff, testes e relatório, sem commitar. Enquanto o Goal N estiver IMPLEMENTED, REVIEW_REQUIRED, CHANGES_REQUIRED, CORRECTION_REQUIRED, BLOCKED ou ACCEPTED sem commit, o Goal N+1 não é criado como READY. As regras obrigatórias — o que entra no commit, a checagem antes de commitar, a declaração de baseline nos Goals novos e a geração do próximo Goal — estão em [MASTER_PLAN](MASTER_PLAN.md#fechamento-por-commit-e-baseline-aceita); a decisão que adotou essa política é [D-017](DECISIONS.md).

Atualizar CURRENT_STATE quando um Goal aceito mudar a fotografia de runtime, preservando a baseline anterior na trilha. Atualizar gaps/reuso/dados/arquitetura somente onde mudança alterar conclusões. DECISIONS registra evidência e substituição; MASTER_PLAN é o roteiro vigente, não promessa imutável. MIGRATION_STATUS muda com provas de implementação/review, nunca só com intenção.

Não escrever prompts de todos os Goals agora. Se houver descoberta relevante, o Tech Lead confirma no código, registra impacto e insere/divide/reordena/supersede sem perder IDs/histórico. Correções ficam vinculadas ao Goal original. Os critérios do ciclo de review/DoD estão operacionalizados no MASTER_PLAN.

No Goal0, somente esta pasta foi produzida: nenhuma feature, contrato, schema, migration, teste de runtime, Product Vault ou design foi alterado, alterações anteriores fora desta pasta foram preservadas e não houve commit, push, merge ou PR. Depois do Goal0, o único commit previsto é o de fechamento de Goal descrito acima; push, merge e PR continuam exigindo autorização explícita do usuário.

## Começar uma sessão nova do Tech Lead

O estado necessário está no repositório; não é preciso recuperar o histórico de outro chat. Leia de forma seletiva:

1. este README — ciclo operacional e próxima ação;
2. [MIGRATION_STATUS](MIGRATION_STATUS.md) — baseline aceita vigente, último Goal fechado, Goal atual e blockers;
3. [MASTER_PLAN](MASTER_PLAN.md) — regras de execução, fechamento por commit, DoD e política de review incremental;
4. [DECISIONS](DECISIONS.md) — decisões vigentes e questões pendentes do usuário;
5. [TARGET_ARCHITECTURE](TARGET_ARCHITECTURE.md) — direção técnica, só nas seções pertinentes;
6. o último review ACCEPTED relevante em `reviews/` e o Goal atualmente READY em `goals/`.

Isso basta para descobrir baseline, Goal fechado, Goal atual, decisões, blockers e próxima ação. Não é obrigação ler toda a documentação a cada execução.

## Próxima ação

Goal 0 revisado e aceito pelo usuário em 2026-09-05.

O **Goal001 está ACCEPTED** após inspeção do diff e reprodução dos testes pelo Astra em 2026-09-05; [review001](reviews/001-review.md) identifica os arquivos/hashes e limites do aceite. Sua implementação está em `9a0bb5d`, conforme correção factual registrada no [review002](reviews/002-review.md) — commit anterior à política de fechamento descrita acima, que passa a valer para os Goals aceitos a partir de agora.

O **[Goal002](goals/002-base-de-validacao-reproduzivel.md) está ACCEPTED**, conforme [rodada 3](reviews/002-review.md#rodada-3), fechado no commit `1e874e2785d2bc78860db0eb571ea901a4395c17`, a baseline aceita vigente. O **[Goal003](goals/003-tenant-sessao-vinculo-whatsapp.md) está READY**, preparado após esse fechamento. A ordem e o escopo do roadmap permanecem: tenant/sessão/vínculo e G-35 no003 antes da ampliação de persistência no004. Goal003 não foi implementado. Sem push, merge ou PR.
