# Visão geral da arquitetura

Como o Avenly está montado hoje. Conferido no código em 2026-12-29. Regra de produto fica no [vault](../product-vault/00-HOME.md); o porquê de cada escolha, em [`DECISIONS.md`](../migration/DECISIONS.md); produção, em [`deploy-vm.md`](deploy-vm.md).

## Serviços

```mermaid
flowchart LR
  UI[frontend<br/>Next.js] -->|/v1, cookie + CSRF| BFF[bff<br/>Fastify]
  ADM[admin<br/>Next.js] -->|/v1/admin, cookie próprio| BFF
  BFF -->|interno| SCH[scheduling-service<br/>Fastify]
  BFF -->|interno| AI[ai-orchestrator<br/>Fastify + LangGraph]
  BFF -->|conexão e QR| EVO[evolution-go<br/>WhatsApp]
  AI -->|ferramentas| SCH
  AI -->|envio| EVO
  EVO -->|webhook| AI
  AI --> LLM[OpenAI]
```

| Serviço | Dono de | Banco |
| --- | --- | --- |
| `frontend` | telas; não guarda dado de negócio | — |
| `admin` | telas da administração da plataforma (D-245); não guarda dado | — |
| `bff` | administradores e vigia da plataforma, conta, sessão, onboarding, vínculo do WhatsApp, notificações, preferências, retenção e exclusão da conta | `avenly_bff` |
| `scheduling-service` | agenda, clientes, serviços, lembretes, faturamento, cobranças, retorno, liberação de horário e importação | `avenly_scheduling` |
| `ai-orchestrator` | conversas, mensagens, IA, conhecimento, memória da cliente, perguntas à profissional, modo sandbox e todo envio à cliente | `avenly_ai` (pgvector) |
| `evolution-go` | sessão do WhatsApp e histórico de conexão | `evogo_auth`, `evogo_users` |

Só o frontend, o admin e o BFF são públicos. Cada serviço escreve apenas no próprio banco. Quem precisa de dado de outro pede pela rota interna; não há consulta cruzada entre bancos nem fila externa.

`packages/public-api-contract` guarda, em Zod, o contrato entre o BFF e as duas telas: a tabela de rotas (a do app e a da administração) e o formato de cada resposta. O BFF confere as próprias respostas com ele. `packages/legal-contract` guarda as versões dos textos legais.

## Autenticação

Quem alcança cada rota, isolamento no banco e limites de abuso: [`seguranca.md`](seguranca.md).

- **Navegador e BFF:** cookie de sessão revogável e token de CSRF nas mutações. O negócio vem sempre da sessão, nunca do corpo ou da query.
- **Administração e BFF:** identidade à parte (`PlatformAdmin`), com cookie, origem e CSRF próprios. Só entra quem está em `ADMIN_EMAILS`, conferido a cada requisição. A sessão do app não abre `/v1/admin`, nem o contrário.
- **Entre serviços:** cada par (quem chama, quem recebe, para quê) tem o próprio token, derivado por HMAC de `INTERNAL_SERVICE_TOKEN`. Na IA, cada rota exige um escopo; rota sem escopo declarado é recusada.
- **Todos os negócios de uma vez:** só as rotas `/internal/platform/*`, com a credencial de uso `platform`, que não abre nenhuma outra. Elas devolvem contagens, nunca conteúdo.
- **Pessoa ou IA:** o Scheduling sabe quem chamou pela credencial. O BFF fala por uma pessoa; a IA, por ela mesma. Bloqueio, exceção, liberação de horário, retorno e cobrança recusam a credencial da IA (`requireHumanCaller`).
- **Credencial do WhatsApp:** cifrada no banco do BFF e no da IA, nunca devolvida ao navegador.

## Caminho de uma mensagem

1. A Evolution Go entrega o webhook à IA, que grava o evento antes de responder.
2. O `InboxWorker` junta as mensagens seguidas da mesma cliente (espera de 8 a 18 segundos, no máximo 60) e abre uma execução por conversa.
3. Travas antes do modelo: contato ignorado, conversa pessoal, atendimento humano, IA desligada, canal, status e lista de transmissão.
4. O modelo propõe e chama ferramentas; o Scheduling valida e grava. A IA nunca escreve na agenda por outro caminho. Cada chamada ao modelo registra tokens, tempo e custo em `AiUsageEvent`.
5. O servidor confere a resposta contra o que as ferramentas devolveram (D-216) e a corrige ou troca por um texto seguro.
6. A mensagem é gravada como pendente e só então enviada, com identificador próprio: repetir não duplica. O modo sandbox e a conta inativada pelo administrador são consultados a cada envio.

Lembrete, aviso de alteração, retorno, resposta a uma pergunta da IA e cobrança usam o mesmo envio, sem passar pelo modelo.

## Rotinas em segundo plano

| Rotina | Serviço | O que faz | Ritmo |
| --- | --- | --- | --- |
| `InboxWorker` | IA | processa o que chegou, com nova tentativa | 1 s |
| `NotificationDeliveryWorker` | IA | envia lembretes e avisos de alteração | 15 s |
| `ReturnDeliveryWorker` | IA | envia o retorno aprovado, no ritmo do negócio | 60 s |
| `PlatformConnectionWatch` | IA | confere a sessão do número oficial | 5 min |
| Contagem de uso | IA | soma mensagens por conversa e hora, antes que a retenção as apague | 15 min e a cada leitura da administração |
| Vigia da plataforma | BFF | confere os serviços, guarda disponibilidade por hora, abre e fecha problemas e avisa por e-mail | 1 min |
| Conclusão automática | Scheduling | conclui atendimento 30 min depois do fim previsto, em lotes | 60 s |
| Importação | Scheduling | análise e execução continuam depois da resposta, com lease | sob demanda |
| Varredura de retenção | BFF | apaga conteúdo de conversa vencido | 15 min |
| Exclusão de contas | BFF | apaga o negócio nos três bancos depois de 7 dias | 15 min |
| Supervisor de conexão | Evolution Go | reconecta número pareado, sem desistir | 15 s |

Cada uma reivindica o trabalho com prazo (lease): se o processo cair, outro retoma. A central de notificações não tem rotina: ela se acerta quando a tela lê o estado, no máximo uma vez por minuto.

A tela também não recebe nada por push: relê a cada 15 a 60 segundos e ao voltar para a aba.

## Dados principais

- **BFF:** `User`, `UserSession`, `Tenant`, `TenantFeature`, `BusinessProfile`, `WhatsAppInstance`, `AiSettings`, `TenantNotification`, `RetentionSettings`, `AccountDeletion`, `AppearancePreference`, `AgendaViewPreference`, `UserActivityHour`. Da administração: `PlatformAdmin` (com sessão, link e registro de ações), `AiBalanceReading`, `ServiceHealthHour`, `PlatformIncident`.
- **Scheduling:** `Customer`, `Service`, `Appointment` com `AppointmentItem` e `AppointmentEvent`, `AppointmentHold`, `TimeBlock`, `AvailabilityRule`, `AvailabilityException`, `AppointmentNotificationIntent`, `ReturnCampaign`, `BookingGrant`, `Charge`, `ImportSession`.
- **IA:** `Conversation`, `ConversationSession`, `Message`, `Contact`, `AiRun`, `AiToolCall`, `Handoff`, `HumanTakeover`, `OwnerQuestion`, `ReturnInvitation`, `KnowledgeDocument`, `CustomerMemory`, `AiTenantConfig`, `AiUsageEvent`, `ConversationUsageHour`.
- **Registro de atividade:** `ActivityLog` existe nos três, gravado na mesma transação da mudança; o BFF intercala na leitura.

`status` `CONFIRMED` no `Appointment` quer dizer horário marcado. A confirmação da cliente é `presenceConfirmedAt`, e é dela que sai o "Confirmado" da tela (D-242).

Tabela nova com `tenantId` entra na exclusão da conta do serviço dono; um teste com banco real cobra isso.

## Modelos de IA

| Uso | Modelo |
| --- | --- |
| Conversa | `gpt-6-luna` em produção (`OPENAI_MODEL`), com o raciocínio desligado |
| Áudio | `gpt-transcribe` |
| Busca no conhecimento | `text-embedding-3-small` |
| Reserva sem crédito | modelo local pelo Ollama, só onde `OLLAMA_MODEL` e `OLLAMA_BASE_URL` existem; produção não tem |

Preço de cada modelo: `apps/ai-orchestrator/src/modules/platform/model-prices.ts`. Modelo novo precisa entrar lá, senão o custo aparece como "sem preço".

## Verificação

- `npm run validate:core`: build, testes e auditoria estática, sem banco.
- `npm run validate:integration`: serviços de verdade, com PostgreSQL descartável, e as telas logadas em cinco larguras.
- `npm run validate:ui`: telas públicas. Roda à mão; não está no CI.

O CI roda os dois primeiros e os testes da Evolution Go no Windows em push na `main` e em PR. Na `main`, com tudo verde, publica em produção. Os testes da IA estão em [`testes-da-ia.md`](testes-da-ia.md).
