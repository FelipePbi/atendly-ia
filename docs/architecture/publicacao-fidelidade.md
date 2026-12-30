# Publicar a Fidelidade

Roteiro de 2026-12-30, para os commits que levam a Fidelidade (D-247 a D-256), as funções por conta, os textos legais e a leitura de datas da IA. Apague este arquivo quando o teste estiver no ar.

**Push na `main` publica sozinho** se o CI passar, em 25 a 30 minutos. Não há botão de confirmar depois.

## O que muda para quem já usa

- **Nada da Fidelidade aparece** até a administração ligar as funções da conta.
- **A IA muda para todas as contas:** data sem ano vale a próxima vez que o dia acontece (D-251).
- **Termos e Privacidade mudam** para todos (versão 0.2).
- **Banco:** dez migrações, todas de acréscimo. Nenhuma tabela ou coluna antiga sai. Rodam sozinhas quando o BFF e a agenda sobem.
- **Variáveis novas:** nenhuma a preencher. `APP_PUBLIC_URL` sai de `APP_URL`, e a varredura dos selos já vem ligada no compose.

## Antes

1. **Data de vigência.** Em `packages/legal-contract/index.js` e `index.d.ts`, as quatro datas passam a ser o dia da publicação.
2. **Textos ainda sem advogado.** No Coolify, `AVENLY_LEGAL_REVIEW_APPROVED` e `AVENLY_LEGAL_INDEXABLE` em `false`. As páginas continuam abrindo e não entram no Google. Não bloqueia a build: a imagem roda `npm run build`, e não `build:release`.
3. **Espaço em disco** acima de 10 GB livres.
4. **Backup na hora**, com o resultado conferido.
5. **Horário calmo.** Os serviços reiniciam juntos, e o WhatsApp reconecta sozinho.

```bash
ssh -i ~/.ssh/avenly_oracle ubuntu@157.151.0.243 'df -h / | tail -1; sudo systemctl start avenly-db-backup.service; sudo journalctl -u avenly-db-backup.service -n 5 --no-pager'
```

## Publicar

1. `git push origin main`.
2. Esperar os três jobs do CI e o `deploy`.
3. O `deploy` verde só diz que o Coolify aceitou. Confira a implantação no painel até ela terminar.

## Logo depois

1. `https://app.avenly.com.br/c` abre com "Este link não abre mais". Antes desta versão, era página não encontrada.
2. Migrações: a última do BFF é `20261231170000_loyalty_appearance`, e a da agenda, `20261231150000_loyalty_corrections`.

   ```bash
   ssh -i ~/.ssh/avenly_oracle ubuntu@157.151.0.243 'for b in avenly_bff avenly_scheduling; do sudo docker exec $(sudo docker ps -q --filter name=^postgres-) psql -U postgres -d $b -Atc "select migration_name from _prisma_migrations where finished_at is not null order by migration_name desc limit 1"; done'
   ```

3. Entrar no app com a conta de sempre: Início, Agenda, Clientes e Conversas abrem, e o menu ainda diz "Retorno".
4. Administração: Funções mostra "Cartão fidelidade" e "Indique e ganhe", desligadas para todos. Saúde está toda verde.
5. WhatsApp conectado, e uma mensagem do número do dono recebe resposta.

## Ensaio na conta do dono

Antes da conta do teste, porque é a primeira vez com o modelo de produção, o WhatsApp de verdade e o Safari.

1. Ligar as duas funções na conta do dono e esperar o menu virar "Fidelidade", em até 45 segundos.
2. Montar o cartão, escolher o visual e ligar o indique e ganhe.
3. Abrir o link da área de uma cliente de teste **num iPhone**: rolagem, luz do cartão, texturas e letras.
4. Enviar uma logo e uma capa da galeria do iPhone.
5. Pela conversa: perguntar dos selos, pedir o convite, marcar "dia 02/01 às 10h" e pedir para sair.
6. Concluir um atendimento. O selo sai no dia seguinte.

## Ligar para a conta do teste

1. **Liberar a IA.** Hoje `AI_REPLY_ONLY_PHONES` limita as respostas ao número do dono e ao oficial. Com isso, as clientes dela não recebem nada da IA, e o teste não acontece. Esvaziar vale para **todas** as contas: confira antes quem tem a IA ligada e a fila de lembretes, e só então publique de novo.
2. Desligar o modo sandbox da conta dela, em Configurações › IA.
3. Ligar as duas funções na conta dela. Ela recebe o aviso no app.
4. Ela monta o cartão. **O dia em que liga é o começo dos 4 meses.**
5. Avisar dos Termos novos quem já tem conta: o app não pede novo aceite.

## Se algo der errado

1. **Problema só na Fidelidade:** desligar as funções na administração. Some do app, da IA e da página da cliente, sem publicar nada, e os selos ficam guardados.
2. **Problema geral:** voltar para `5621c0e2`, a versão de hoje no ar. As duas versões já usam o isolamento por negócio, então não é preciso mexer nos papéis do banco, e as tabelas novas não atrapalham a antiga. **Antes**, apague os avisos de função, que a versão antiga não sabe ler e que derrubariam a central de notificações:

   ```sql
   DELETE FROM "TenantNotification" WHERE kind IN ('FEATURE_ENABLED', 'FEATURE_DISABLED');
   ```

3. **Banco estragado:** restaurar o backup do passo 4 (`deploy-vm.md`, seção Backup). Perde o que entrou depois dele.
