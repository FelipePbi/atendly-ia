# Documentação Avenly

## Fontes por responsabilidade

| Responsabilidade | Fonte |
| --- | --- |
| Produto e regras | [`product-vault/`](product-vault/00-HOME.md) |
| Referência visual e comportamental | [`design-reference/claude-design/`](design-reference/claude-design/README.md) |
| Arquitetura técnica e ADRs | [`architecture/`](architecture/README.md) |
| Runtime atual | [`../apps/`](../apps/) + [`../packages/`](../packages/) |

O Product Vault continua soberano para regras de produto e UX. O Claude Design atual aprovado orienta aparência, layout, responsividade e microinterações, mas não é aplicação, runtime nem fonte de arquitetura.

## Como navegar

A documentação é consultada **sob demanda**: localize o tema, abra 1–3 arquivos e pare. Não carregue `docs/` nem o vault inteiros — ver [`AI_WORKFLOW.md`](AI_WORKFLOW.md).

### Produto

- `product-vault/00-Produto/`
- `product-vault/01-Regras/`
- `product-vault/02-Fluxos/`
- `product-vault/05-Go-to-Market/` — público-alvo, oferta/planos e landing page

### UX/UI

- `product-vault/03-UX-UI/`

### Rastreabilidade

- `product-vault/04-Referencia/02-Decisoes-Substituidas.md`
- `product-vault/04-Referencia/99-Perguntas-e-Respostas.md`

## Documentos atuais fora do vault

- [`AI_WORKFLOW.md`](AI_WORKFLOW.md) — política de consulta seletiva desta documentação e divisão entre docs, Graphify e RTK.
- [`architecture/`](architecture/README.md) — [visão geral](architecture/visao-geral.md) da arquitetura vigente, [produção](architecture/deploy-vm.md) e [testes da IA](architecture/testes-da-ia.md).
- [`migration/DECISIONS.md`](migration/DECISIONS.md) — registro de todas as decisões, com contexto e prova. O resto de `migration/` é o histórico do desenvolvimento por Goals, encerrado no Goal150.
- [`design-reference/claude-design/`](design-reference/claude-design/README.md) — referência visual e comportamental aprovada do novo frontend.
- [`landing-page/BRIEF_PROTOTIPO.md`](landing-page/BRIEF_PROTOTIPO.md) — brief que originou a landing page, hoje no ar em repositório próprio (`avenly-lp`); produto, oferta e copy ficam em `product-vault/05-Go-to-Market/`.
- [`PLANO_REFATORACAO.md`](PLANO_REFATORACAO.md) — plano de alinhamento do código ao produto, já concluído; fica como histórico.
- [`../apps/bff/PUBLIC_API_V1.md`](../apps/bff/PUBLIC_API_V1.md) — inventário do contrato HTTP que o runtime registra hoje.

Setup e limites de cada aplicação ficam no README e no `AGENTS.md` locais.

## Regra de precedência

1. `docs/product-vault/`
2. `AGENTS.md` raiz
3. instruções locais do app
4. documentação técnica vigente
5. implementação existente

Quando o runtime contradisser o product vault, registre a divergência como dívida técnica. Não derive uma nova regra de produto do comportamento legado.
