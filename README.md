# Avenly

Avenly é uma plataforma de atendimento por IA para profissionais autônomos de serviços. A IA atende clientes pelo WhatsApp e executa agendamentos na Agenda Avenly, enquanto o profissional continua podendo usar o WhatsApp e assumir conversas manualmente.

## Documentação

A fonte soberana de produto e regras de UX é [`docs/product-vault/00-HOME.md`](docs/product-vault/00-HOME.md). A referência visual e comportamental aprovada do frontend está em [`docs/design-reference/claude-design/`](docs/design-reference/claude-design/README.md); ela não é uma aplicação, runtime nem fonte de arquitetura. O índice geral está em [`docs/README.md`](docs/README.md).

Como o sistema está montado hoje (serviços, dados, rotinas em segundo plano e integrações) está em [`docs/architecture/visao-geral.md`](docs/architecture/visao-geral.md). Toda decisão, com contexto e prova, fica em [`docs/migration/DECISIONS.md`](docs/migration/DECISIONS.md).

## Aplicações

| Diretório | Responsabilidade |
| --- | --- |
| `apps/frontend` | Interface web |
| `apps/admin` | Área administrativa da plataforma, separada do app |
| `apps/bff` | Backend público do frontend e da área administrativa |
| `apps/ai-orchestrator` | Conversas e execução da IA |
| `apps/scheduling-service` | Agenda, clientes, serviços, faturamento, cobranças, retorno e importação |
| `apps/evolution-go` | Transporte WhatsApp |

Pacotes compartilhados entre apps: `packages/public-api-contract` (contrato do BFF com o frontend e com a área administrativa, em Zod) e `packages/legal-contract` (textos legais versionados).

Para setup e limites técnicos, consulte o README e o `AGENTS.md` do app correspondente.

## Produção

O app está em `https://app.avenly.com.br` e a API em `https://api.avenly.com.br`, numa VM da Oracle Cloud com Coolify. Todo push na `main` com o CI verde é publicado sozinho. Ambiente, variáveis, DNS, e-mail, backup e acesso operacional estão em [`docs/architecture/deploy-vm.md`](docs/architecture/deploy-vm.md); a landing (`https://avenly.com.br`) fica no repositório `avenly-lp`.

## Para agentes

Leia [`AGENTS.md`](AGENTS.md) antes de alterar o projeto. O roteamento entre product vault, Graphify e RTK está em [`CLAUDE.md`](CLAUDE.md); o fluxo detalhado, em [`docs/AI_WORKFLOW.md`](docs/AI_WORKFLOW.md).
