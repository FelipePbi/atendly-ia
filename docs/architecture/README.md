# Arquitetura

Local dos documentos de arquitetura vigentes do Avenly.

- [`visao-geral.md`](visao-geral.md) — serviços, dados, rotinas em segundo plano, segurança interna e integrações, como estão hoje;
- [`seguranca.md`](seguranca.md) — quem alcança cada rota, isolamento entre negócios, limites de abuso e o que fazer ao criar tabela, rota ou tarefa;
- [`../migration/DECISIONS.md`](../migration/DECISIONS.md) — cada decisão, com contexto, alternativas e prova;
- [`../../apps/bff/PUBLIC_API_V1.md`](../../apps/bff/PUBLIC_API_V1.md) — contrato HTTP registrado hoje;
- `AGENTS.md` e README de cada app — limites técnicos locais;
- [`deploy-vm.md`](deploy-vm.md) — produção: VM na Oracle Cloud com Coolify, CI/CD, variáveis, DNS, e-mail, backup, acesso operacional e pendências;
- [`testes-da-ia.md`](testes-da-ia.md) — como a IA é testada, o estado atual dos testes e como retomar a bateria com o modelo de verdade;
- [`plano-fidelidade-etapa-1.md`](plano-fidelidade-etapa-1.md) — proposta, ainda não implementada: cartão fidelidade, área da cliente e tela da profissional.

Decisão nova entra em `DECISIONS.md`, como a próxima `D-NNN`. Se ela muda o que um documento daqui descreve, atualize o documento no mesmo commit. A decisão substituída continua no registro, dizendo qual a substituiu. Siga a política de [`../AI_WORKFLOW.md`](../AI_WORKFLOW.md).
