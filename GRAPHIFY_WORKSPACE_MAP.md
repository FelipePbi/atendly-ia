# Avenly Workspace Map

## Projetos

| Projeto | Responsabilidade de alto nível |
| --- | --- |
| `apps/frontend` | Interface web do produto |
| `apps/admin` | Área administrativa da plataforma, separada do app |
| `apps/bff` | Backend público consumido pelo frontend e pela área administrativa |
| `apps/ai-orchestrator` | Conversas, handoff e execução da IA |
| `apps/scheduling-service` | Agenda, serviços, clientes, disponibilidade, agendamentos, faturamento, cobranças e retorno de clientes |
| `apps/evolution-go` | Transporte WhatsApp |
| `packages/public-api-contract` | Contrato do BFF com o frontend e com a área administrativa, em Zod |
| `packages/legal-contract` | Textos legais versionados |

## Fontes para descoberta

- Política de consulta seletiva (docs x Graphify x RTK): `docs/AI_WORKFLOW.md`.
- Produto e UX/UI: `docs/product-vault/00-HOME.md`.
- Visual, layout, responsividade e microinterações do novo frontend: `docs/design-reference/claude-design/` (referência aprovada, não aplicação, runtime ou fonte de arquitetura).
- Orientação global para agentes: `AGENTS.md`.
- Setup e limites técnicos: README e `AGENTS.md` de cada app.
- Arquitetura vigente: `docs/architecture/visao-geral.md`.
- Contrato HTTP atualmente registrado pelo BFF: `apps/bff/PUBLIC_API_V1.md`.

## Graphify

Graphify descreve relações encontradas no **código**. `docs/product-vault/`, `docs/design-reference/` e o código vendorizado (`apps/evolution-go/whatsmeow-lib/`) estão fora do grafo por configuração — ver `.graphifyignore`. Ele não substitui o product vault, não trata a referência visual como código e não transforma implementação legada em regra de produto.

Graphify responde *onde está e como está implementado*; a documentação responde *como deve funcionar e por quê*. Para dúvidas de produto ou regra já documentada, consulte a documentação antes de rodar análise profunda.
