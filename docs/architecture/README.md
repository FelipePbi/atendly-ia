# Arquitetura

Local dos documentos arquiteturais e ADRs vigentes do Avenly.

Os ADRs anteriores foram removidos junto com a proposta substituída pelo product vault. Enquanto não houver decisão arquitetural nova registrada, use:

- [`../PLANO_REFATORACAO.md`](../PLANO_REFATORACAO.md) — escopo do alinhamento técnico, sem decisões antecipadas;
- [`../../apps/bff/PUBLIC_API_V1.md`](../../apps/bff/PUBLIC_API_V1.md) — contrato HTTP registrado hoje;
- `AGENTS.md` e README de cada app — limites técnicos locais;
- [`deploy-vm.md`](deploy-vm.md) — produção: VM na Oracle Cloud com Coolify, CI/CD, variáveis, DNS, e-mail, backup, acesso operacional e pendências.

- [`testes-da-ia.md`](testes-da-ia.md) — como a IA é testada, o estado atual dos testes e como retomar a bateria com o modelo de verdade.

Ao registrar uma decisão nova, crie um arquivo `NNN-titulo.md` aqui, preserve decisões substituídas marcando-as como `superseded`/`deprecated` e siga a política de [`../AI_WORKFLOW.md`](../AI_WORKFLOW.md).
