# AI Orchestrator

Executa conversas, decisões da IA, ferramentas e handoff. Também entrega ao WhatsApp tudo o que a plataforma manda à cliente: respostas, lembretes, avisos, retorno e cobranças.

Para regras vigentes, consulte:

- `../../docs/product-vault/01-Regras/03-IA-e-Conversas.md`
- `../../docs/product-vault/01-Regras/04-Clientes-e-Memoria.md`
- `../../docs/product-vault/01-Regras/05-WhatsApp.md`
- `../../docs/product-vault/02-Fluxos/03-Fluxos-de-Agendamento.md`
- `../../docs/product-vault/02-Fluxos/04-Handoff-e-Atendimento-Humano.md`
- `../../docs/product-vault/02-Fluxos/06-Retorno-de-Clientes.md`
- `../../docs/product-vault/02-Fluxos/07-Cobrancas.md`

Leia também [`AGENTS.md`](AGENTS.md) para os guardrails locais e [`../../docs/architecture/testes-da-ia.md`](../../docs/architecture/testes-da-ia.md) antes de mexer em prompt, ferramenta ou conferência de resposta.

## Modelo

- Principal: OpenAI, em `OPENAI_MODEL`. O padrão do código é `gpt-5.4-mini`; local e produção usam `gpt-6-luna`, com o raciocínio desligado (D-233).
- Reserva, só quando falta crédito na OpenAI: um modelo local pelo Ollama, se `OLLAMA_MODEL` e `OLLAMA_BASE_URL` estiverem preenchidos (D-232). Produção não tem reserva.
- Áudio: `gpt-transcribe`. Busca no conhecimento: `text-embedding-3-small`.

Os valores `PROFESSIONAL_OBJECTIVE` e `LIGHT_CLOSE` do enum `AiTone` são apelidos legados de `PROFESSIONAL` e `BALANCED`; nenhuma linha nova nasce com eles.
