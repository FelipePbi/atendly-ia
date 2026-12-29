# Avenly Admin

Área administrativa da plataforma: usuários, consumo da IA, saúde dos serviços e o número oficial do WhatsApp. É um site à parte do app da profissional e fala só com o BFF, em `/v1/admin/*`.

## Rodar

```bash
npm ci
npm run dev        # http://localhost:3004
```

No `apps/bff/.env`, preencha `ADMIN_EMAILS` com o seu e-mail e reinicie o BFF. Para criar a senha sem e-mail configurado, em `apps/bff`:

```bash
npm run admin:access-link -- voce@exemplo.com
```

`npm test`, `npm run lint` e `npm run typecheck` conferem o app. `ADMIN_MONITOR_ENABLED=true` no BFF liga o histórico de saúde.

## Visual

O visual é o do app, sem cópia no repositório: `src/app/globals.css` importa as folhas de `apps/frontend/src/shared/styles`, e `scripts/copy-assets.mjs` traz marca, ícones e fontes para `public/` antes de cada `dev` e `build`. Aqui só vive `src/app/admin.css`, com prefixo `adm-`. Componente React não é importado de lá: seriam duas cópias do React.

Gráfico é `src/ui/Chart.tsx`, sem biblioteca. As três cores de série foram conferidas para daltonismo e contraste nos dois temas.

## Referências

- O que cada tela responde: [`../../docs/product-vault/00-Produto/06-Area-Administrativa.md`](../../docs/product-vault/00-Produto/06-Area-Administrativa.md)
- Rotas: [`../bff/PUBLIC_API_V1.md`](../bff/PUBLIC_API_V1.md)
- Ligar em produção: [`../../docs/architecture/deploy-vm.md`](../../docs/architecture/deploy-vm.md)
- Guardrails: [`AGENTS.md`](AGENTS.md)
