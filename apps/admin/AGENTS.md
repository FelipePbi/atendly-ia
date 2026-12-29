# AGENTS.md — Admin

- Fale só com o BFF, em `/v1/admin/*`, por `src/lib/api.ts`. Rota nova entra em `packages/public-api-contract/src/admin.ts` antes.
- Nunca mostre texto de conversa, nome ou telefone de cliente, nem valor faturado pelo negócio. Faltando um dado assim, a resposta é não mostrar.
- Quem tem conta é **usuário**; quem ele atende é **cliente**.
- Todo número diz de quando é: do período filtrado, ou "agora"/"hoje".
- Número que não se sabe não vira zero: custo sem preço, saldo sem leitura e serviço que não respondeu aparecem como tais.
- Ação sobre usuário pede confirmação, diz o efeito e entra no registro.
- Cor de tema sai dos tokens do app. Cor de série é a do `admin.css`; mudou, confira daltonismo e contraste nos dois temas.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
