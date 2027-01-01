# BFF Public API V1 — inventário do runtime

Este arquivo registra as rotas atualmente montadas por `apps/bff/src/app.ts` e consumidas pelo frontend e pela área administrativa. Ele descreve o contrato existente; não define direção de produto nem propõe uma API nova.

Para comportamento vigente, prevalece [`../../docs/product-vault/00-HOME.md`](../../docs/product-vault/00-HOME.md).

## Rotas registradas

| Área | Rotas |
| --- | --- |
| Saúde | `GET /health`; `GET /health/dependencies` |
| Autenticação | `POST /v1/auth/register`; `POST /v1/auth/login`; `POST /v1/auth/logout`; `POST /v1/auth/logout-all` (Goal024/WU-05); `GET /v1/auth/session`; `PATCH /v1/auth/password`; `POST /v1/auth/forgot-password`; `POST /v1/auth/reset-password` |
| Onboarding | `GET /v1/onboarding`; `PATCH /v1/onboarding`; `POST /v1/onboarding/complete` |
| Home | `GET /v1/dashboard`; `GET /v1/status` (Goal014) |
| Conversas | `GET /v1/conversations`; `GET /v1/conversations/:id`; `GET /v1/conversations/:id/messages`; `GET /v1/conversations/:id/events` (Goal070); `GET /v1/conversations/ignored-contacts` (Goal139); `GET /v1/conversations/unread-summary` (D-195); `POST /v1/conversations/:id/read` (D-195); `POST /v1/conversations/:id/messages`; `POST /v1/conversations/:id/takeover`; `POST /v1/conversations/:id/release`; `POST /v1/conversations/:id/resolve`; `PUT /v1/conversations/:id/category`; `PUT /v1/conversations/:id/ignore`; `POST /v1/conversations/:id/suggestions` (Goal012) |
| Agendamentos | `GET /v1/appointments`; `GET /v1/appointments/:id`; `POST /v1/appointments`; `POST /v1/appointments/:id/reschedule`; `POST /v1/appointments/:id/duration`; `POST /v1/appointments/:id/edit`; `POST /v1/appointments/:id/cancel` |
| Ciclo de vida do atendimento | `POST /v1/appointments/:id/complete`; `POST /v1/appointments/:id/no-show`; `POST /v1/appointments/:id/final-value`; `POST /v1/appointments/:id/presence`; `GET /v1/appointments/:id/events`; `GET /v1/appointments/:id/notifications` (Goal021) |
| Reserva temporária (hold) | `POST /v1/holds`; `GET /v1/holds`; `DELETE /v1/holds/:id` |
| Série de atendimento (Goal009) | `POST /v1/appointments/series/preview`; `POST /v1/appointments/series/confirm` |
| Disponibilidade e bloqueios | `GET /v1/availability`; `GET /v1/time-blocks`; `POST /v1/time-blocks`; `DELETE /v1/time-blocks/:id`; `DELETE /v1/time-blocks/:id/occurrence`; `PATCH /v1/time-blocks/:id/occurrence` |
| Exceções de disponibilidade (Goal009) | `GET /v1/availability-exceptions`; `POST /v1/availability-exceptions/extra`; `POST /v1/availability-exceptions/unavailable`; `DELETE /v1/availability-exceptions/:id` |
| Séries de bloqueio/compromisso (Goal009) | `POST /v1/block-series`; `PATCH /v1/block-series/:id/from-date`; `DELETE /v1/block-series/:id` |
| Importação única (Goal010, Goal020, Goal061) | `GET /v1/calendar/imports`; `POST /v1/calendar/imports`; `POST /v1/calendar/imports/:sessionId/analyze`; `GET /v1/calendar/imports/:sessionId/preview`; `GET /v1/calendar/imports/:sessionId/categories/:category/items`; `POST /v1/calendar/imports/:sessionId/categories/:category/selection`; `POST /v1/calendar/imports/:sessionId/items/:itemId/decision`; `POST /v1/calendar/imports/:sessionId/execute`; `GET /v1/calendar/imports/:sessionId/progress`; `POST /v1/calendar/imports/:sessionId/complete` |
| Clientes | `GET /v1/customers`; `GET /v1/customers/inactivity-candidates` e `POST /v1/customers/deactivate` (D-185); `GET /v1/customers/:id`; `GET /v1/customers/:id/avatar`; `POST /v1/customers`; `PATCH /v1/customers/:id`; `PUT /v1/customers/:id/primary-guardian`; `POST /v1/customers/:id/primary-guardian/confirm`; `DELETE /v1/customers/:id/primary-guardian`; `POST /v1/customers/:id/notes`; `PATCH /v1/customers/:id/notes/:noteId`; `DELETE /v1/customers/:id/notes/:noteId`; `POST /v1/customers/:id/tags`; `PATCH /v1/customers/:id/tags/:tagId`; `DELETE /v1/customers/:id/tags/:tagId`; `GET/POST /v1/customers/:id/memory`; `PATCH/DELETE /v1/customers/:id/memory/:memoryId`; `POST /v1/customers/:id/summary` (Goal012) |
| Conhecimento do negócio (Goal012) | `GET/POST /v1/knowledge/documents`; `GET/PUT/DELETE /v1/knowledge/documents/:id`; `GET/PUT /v1/knowledge/other-info` |
| Serviços | `GET /v1/services`; `POST /v1/services`; `PATCH /v1/services/:id`; `GET/PUT /v1/services/:id/ai-instruction` (Goal078) |
| Configurações | `GET /v1/settings`; `PATCH /v1/settings/business`; `PATCH /v1/settings/ai`; `PATCH /v1/settings/availability`; `GET /v1/settings/reminders`; `PATCH /v1/settings/reminders` (Goal021); `GET/PATCH /v1/settings/retention` (Goal023/WU-01); `GET/PATCH /v1/settings/agenda-view` (Goal073/WU-03); `GET/PATCH /v1/settings/appearance` (D-181); `GET/PATCH /v1/settings/ai/sandbox` (D-199) |
| WhatsApp | `GET /v1/whatsapp`; `GET /v1/whatsapp/qr` (Goal071/WU-01); `GET /v1/whatsapp/contacts`; `POST /v1/whatsapp/connect`; `POST /v1/whatsapp/reconnect`; `DELETE /v1/whatsapp` |
| Teste real de ativação (Goal019/WU-05) | `GET /v1/activation-test`; `POST /v1/activation-test`; `POST /v1/activation-test/restart` |
| Faturamento (D-177, D-179) | `GET /v1/revenue`; `GET /v1/revenue/customers`; `GET /v1/revenue/appointments` |
| Funções da conta (D-248) | `GET /v1/features` |
| Fidelidade (D-247) | `GET/PUT/DELETE /v1/loyalty/program`; `GET/PUT/DELETE /v1/loyalty/logo`; `GET/PUT /v1/loyalty/appearance`; `PUT/DELETE /v1/loyalty/cover`; `GET /v1/loyalty/overview`; `GET /v1/loyalty/customers/:id`; `POST /v1/loyalty/customers/:id/adjustments`; `PUT /v1/loyalty/customers/:id/participation`; `POST /v1/loyalty/rewards/:id/use`; `POST /v1/loyalty/rewards/:id/undo`; `GET /v1/loyalty/appointments`; `POST /v1/loyalty/customers/:id/area-link`; `GET /v1/loyalty/area-visits`; `GET /v1/loyalty/customers/:id/area-visits`; `POST /v1/customer-area/visit` (pública); `POST /v1/customer-area` (pública); `/v1/loyalty/referral*` e `POST /v1/referral-invite` (pública), do indique e ganhe |
| Cobranças (D-244) | `GET/POST /v1/charges`; `PATCH /v1/charges/:id`; `POST /v1/charges/:id/payments`; `POST /v1/charges/:id/cancel`; `POST /v1/charges/:id/message` |
| Pergunta da IA à profissional (D-237) | `GET /v1/owner-questions`; `POST /v1/owner-questions/:id/answer` |
| Central de notificações (Goal022/WU-04) | `GET /v1/notifications`; `GET /v1/notifications/summary`; `POST /v1/notifications/read`; `GET/PATCH /v1/notifications/preferences` |
| Ciclo de vida da conta (Goal025/WU-03) | `POST /v1/account/deletion`; `DELETE /v1/account/deletion` |
| Perfil da conta (Goal067) | `PATCH /v1/account/profile` |
| Registro de atividade (D-176) | `GET /v1/activity` |
| Endereço pelo CEP (D-215) | `GET /v1/address/postal-code/:postalCode` |
| Retorno de clientes (D-206) | `GET/PATCH /v1/customer-return/settings`; `GET /v1/customer-return/candidates`; `POST /v1/customer-return/plan`; `GET /v1/customer-return/overview`; `GET/POST /v1/customer-return/campaigns`; `GET /v1/customer-return/campaigns/:id`; `POST /v1/customer-return/campaigns/:id/:action` (`pause`, `resume`, `cancel`); `POST /v1/customer-return/campaigns/:id/targets/:targetId/skip`; `GET/PUT /v1/customers/:id/return-messages` |
| Área administrativa (D-245) | `POST /v1/admin/auth/login`; `POST /v1/admin/auth/logout`; `GET /v1/admin/features`; `POST /v1/admin/features/:id`; `GET /v1/admin/auth/session`; `POST /v1/admin/auth/request-access`; `POST /v1/admin/auth/set-password`; `GET /v1/admin/overview`; `GET /v1/admin/ai-usage`; `POST /v1/admin/ai-check`; `POST /v1/admin/ai-balance`; `GET /v1/admin/health`; `GET /v1/admin/whatsapp`; `POST /v1/admin/whatsapp/platform/qr`; `GET /v1/admin/users`; `GET /v1/admin/users/:id`; `POST /v1/admin/users/:id/suspend`; `POST /v1/admin/users/:id/reactivate`; `POST /v1/admin/users/:id/sign-out`; `POST /v1/admin/users/:id/support-password`; `GET /v1/admin/actions` |

As rotas autenticadas resolvem o negócio a partir da sessão; `tenantId` enviado isoladamente pelo browser não concede autorização.

## Sessão, CSRF e origem

O portador continua sendo o JWT, no cookie de sessão ou em `Authorization: Bearer`. O que mudou é que ele carrega uma identidade de sessão (`sid`) verificada no servidor a cada requisição:

- sessão inexistente, expirada ou revogada devolve `401 UNAUTHORIZED`, mesmo com o JWT ainda dentro da validade;
- um JWT emitido antes desta identidade não tem `sid` e devolve `401 SESSION_REAUTH_REQUIRED`: é preciso autenticar de novo, e nenhuma sessão é criada a partir dele;
- `POST /v1/auth/logout` revoga a sessão no servidor; `PATCH /v1/auth/password` e `POST /v1/auth/reset-password` revogam **todas** as sessões do usuário, cookie e Bearer.

### Nomes dos cookies

O cookie de sessão se chama `avenly_session` e o cookie legível de CSRF, `avenly_csrf` (padrões de `SESSION_COOKIE_NAME` e `CSRF_COOKIE_NAME`). Os nomes anteriores, `atendly_session` e `atendly_csrf`, continuam reconhecidos durante a troca de marca, como constantes fixas e não configuráveis:

- o BFF lê a sessão pelo nome configurado e, na falta dele, por `atendly_session`; com os dois presentes, vale o configurado. Uma sessão aberta antes da troca continua válida até expirar ou ser revogada, sem login novo, e passa pelas mesmas verificações de sessão e de CSRF;
- nenhuma leitura comum devolve `Set-Cookie` por causa do nome: o cookie antigo não é reemitido com o nome novo;
- quem estabelece sessão (register, login, troca de senha) grava só os nomes novos e apaga `atendly_session` e `atendly_csrf`; `POST /v1/auth/logout` e `POST /v1/auth/logout-all` apagam os quatro.

Mutações autenticadas por cookie exigem duas provas, ambas verificadas antes de qualquer efeito:

| Prova | Como é enviada | Recusa |
| --- | --- | --- |
| Origem | `Origin` (ou origem de `Referer`) na allowlist de `FRONTEND_ORIGIN` | `403 CSRF_ORIGIN_REJECTED` |
| Token de CSRF | header `x-csrf-token` da requisição | `403 CSRF_TOKEN_REJECTED` |

O token de CSRF é emitido junto com a sessão e conferido contra o valor guardado **naquela** sessão: o token de outra sessão não passa. Requisições autenticadas por Bearer não usam credencial ambiente e não exigem CSRF; a distinção vem da credencial efetivamente verificada, não de um header declarado.

### Como o cliente obtém o token

O BFF devolve o token vigente em **duas** formas, com o mesmo valor:

| Canal | Quando | Para quem serve |
| --- | --- | --- |
| Cookie legível `avenly_csrf` | ao estabelecer sessão (register, login, troca de senha) | cliente na mesma origem do BFF |
| Header de resposta `x-csrf-token` | ao estabelecer sessão **e** em toda resposta autenticada por cookie, inclusive de erro | cliente em outra origem, que é o caso do ambiente publicado |

O header existe porque o cookie legível é gravado no host do BFF. Quando frontend e BFF estão em hosts distintos sob um sufixo público, `document.cookie` do frontend nunca enxerga esse cookie e ler dali devolveria sempre vazio — toda mutação por cookie cairia em `403 CSRF_TOKEN_REJECTED`, inclusive `POST /v1/auth/logout`. O header é exposto no CORS apenas para `FRONTEND_ORIGIN`; uma página de outra origem não consegue lê-lo, exatamente como não consegue ler o corpo da resposta.

O token é estável enquanto a sessão viver, então uma segunda aba ou um reload recuperam o mesmo valor na primeira leitura autenticada. Requisições anônimas e autenticadas por Bearer não recebem o header.

`POST /v1/auth/register`, `POST /v1/auth/login`, `POST /v1/auth/logout`, `POST /v1/auth/forgot-password` e `POST /v1/auth/reset-password` exigem origem permitida mesmo sem sessão estabelecida.

## Nome da conta e regra de senha (Goal064/WU-01)

Limites de tentativa (D-246): cadastro, login, recuperação, redefinição e troca de senha respondem `429 RATE_LIMITED` por IP e, no login e na troca de senha, também por conta, por até 15 minutos. A recuperação de senha responde sempre `200` com o mesmo texto, também quando a cota de e-mails da conta acabou. Tabela em [`seguranca.md`](../../docs/architecture/seguranca.md#entrada-e-abuso).

`POST /v1/auth/register` exige `name`: texto aparado, de 1 a 120 caracteres. Ausente, vazio ou só espaço é `400 VALIDATION_ERROR` no campo `name`, antes de qualquer escrita — nenhuma linha de `User`, `Tenant` ou `LegalAcceptance` nasce. `confirmPassword` saiu do corpo de `register` e de `reset-password`; um corpo antigo que ainda o traga continua aceito, com o campo ignorado. `User.name` é nulável: conta cadastrada antes deste Goal tem `name: null`, que significa "não informado", nunca um nome inventado. `userDto` devolve `name` (texto ou `null`) em `register`, `login` e `GET /v1/auth/session`.

A regra de senha (U-10 em [DECISIONS](../../docs/migration/DECISIONS.md)) — mínimo de 8 caracteres, pelo menos uma letra e pelo menos um número, máximo de 200 — é escrita uma vez em `packages/public-api-contract/src/password-policy.ts` (`passwordPolicySchema`) e usada por `POST /v1/auth/register`, `POST /v1/auth/reset-password` e `PATCH /v1/auth/password`. Recusa fora da regra é `400 VALIDATION_ERROR` com o campo da senha, no mesmo formato de `details` das demais validações. **Não** vale para `POST /v1/auth/login`: uma conta com senha gravada antes desta regra continua entrando com ela.

`POST /v1/auth/reset-password` aceita só `token` e `newPassword`. Token ausente do banco, já usado ou vencido é `400` com o código próprio `PASSWORD_RESET_TOKEN_INVALID`, distinto de `VALIDATION_ERROR`. Nova senha igual à atual é `400 VALIDATION_ERROR` no campo `newPassword`, conferida contra o hash atual **antes** de consumir o token — o link continua válido para uma nova tentativa até vencer. O resto da rota não muda: consumo atômico do token, remoção dos demais tokens do usuário e revogação de todas as sessões. `POST /v1/auth/forgot-password` não muda de contrato: sem entrega configurada (`RESEND_API_KEY` e `EMAIL_FROM` do Resend) responde `503 CONFIGURATION_ERROR` sem gravar nenhum `PasswordResetToken`.

## Contratos legados ainda ativos

As rotas abaixo também estão registradas e possuem consumidores no frontend atual:

| Conceito legado | Rotas atuais |
| --- | --- |
| Estado/fonte de calendário | `GET /v1/calendar` |
| Conexão da origem de importação (antes: conexão operacional de agenda externa) | `POST /v1/calendar/integration/connect`; `POST /v1/calendar/integration/reconnect`; `DELETE /v1/calendar/integration` |

Essas três rotas foram reescopadas pelo Goal010 e continuam com o mesmo contrato: elas guardam, testam e removem a **credencial da origem de importação** e nada mais. Conectar não muda a fonte da agenda operacional e não exige que ela seja externa — exigir isso deixaria a importação inalcançável depois do corte do writer remoto. Desde o Goal060, `POST /v1/calendar/integration/connect` aceita só `{ email, password }`; um corpo no formato anterior (`credentials`/`configuration`, incluindo qualquer declaração de escrita) é recusado com `400 VALIDATION_ERROR`, antes de qualquer chamada à origem — este contrato não usa mais `409 INTEGRATION_WRITES_NOT_SUPPORTED` (ver "Conexão da origem: só e-mail e senha" abaixo). Desconectar remove a credencial e **nunca** desativa a Agenda Avenly.

Pela regra de produto vigente:

- Agenda Avenly é a única agenda operacional;
- Minha Agenda só pode participar da importação única;
- não existe conexão operacional, troca de fonte ou migração reversa.

### Retirada do protocolo de migração pré-Goal010 (Goal026, 2026-09-19)

As três rotas do protocolo de migração bidirecional pré-Goal010 — `POST /v1/calendar/migrations/diagnose`, `POST /v1/calendar/migrations`, `GET /v1/calendar/migrations/:id` — saíram deste contrato. É a **primeira remoção subtrativa de rota pública** desta migração: até aqui, toda mudança de contrato tinha sido aditiva, reescopo de rota existente ou troca de vocabulário, nunca a retirada de uma rota do ar. Elas não tinham consumidor de frontend desde o fechamento do Goal010 (2026-09-12, quando esta seção passou a registrar essa ausência) e o writer remoto que as sustentava foi removido do código no mesmo Goal026 (D-042). O que a importação única precisa da origem continua servido pelas três rotas de "Conexão da origem de importação" acima; nenhuma capacidade de leitura da origem foi perdida.

### `calendar.source` perde `EXTERNAL` (Goal027, 2026-09-19)

**Segunda remoção subtrativa do contrato público**, no mesmo sentido da anterior — não a retirada de uma rota, mas a redução do domínio de um campo que continua existindo. `calendar.source`, em toda rota que o expõe (`GET/PATCH /v1/onboarding`, `GET /v1/calendar`, `GET/PATCH /v1/settings`, `GET /v1/dashboard`), é agora `"ATENDLY" | null`; `EXTERNAL` não é mais um valor possível de leitura. Em `PATCH /v1/onboarding`, `calendar.source` continua aceito na escrita, mas só `"ATENDLY"` é válido — qualquer outro valor é recusado com `400`. O campo não desapareceu: o domínio dele encolheu, porque a agenda externa deixou de ser fonte operacional (D-043).

### `calendar.source` passa a `"AVENLY"` (Goal109, 2026-10-03)

O único valor de `calendar.source` é agora `"AVENLY" | null`, em toda rota que o expõe (`GET/PATCH /v1/onboarding`, `GET /v1/calendar`, `GET/PATCH /v1/settings`, `GET /v1/dashboard`) e em `source` de `GET /v1/services` e `GET /v1/customers`. Em `PATCH /v1/onboarding`, `calendar.source` aceita `"AVENLY"` e `"ATENDLY"` (valor anterior à troca de marca) e ambos chegam ao Scheduling como `AVENLY`; qualquer outro valor segue recusado com `400`. A resposta nunca devolve `"ATENDLY"`, mesmo que o Scheduling responda com ele durante a transição. O trecho do Goal027 acima descreve o domínio da época (`"ATENDLY" | null`) e fica como histórico.

### `calendar.timezone` e `availability.timezone` seguem `business.timezone` (Goal029, 2026-09-20)

**Terceira redução de domínio do contrato público**, mesmo padrão do `calendar.source` acima: os campos continuam existindo, mas deixam de aceitar um fuso independente do fuso do negócio. Em `PATCH /v1/onboarding` (seções `calendar` e `availability`) e em `PATCH /v1/settings/availability`, o campo `timezone` passa a ser opcional na escrita: ausente resolve para `business.timezone` já gravado; presente e diferente de `business.timezone` é recusado com `400 VALIDATION_ERROR` e mensagem própria (`"calendar.timezone must match the business timezone."` / `"availability.timezone must match the business timezone."`). Fuso IANA inválido continua recusado como sempre, antes da comparação com o negócio. `BusinessProfile.timezone` é o único dono do fuso (D-010); `CalendarSettings.timezone` no Scheduling é réplica derivada, reconciliada por `reconcileBusinessTimezone` a cada gravação de `business.timezone` (Goal029).

`GET /v1/settings` e `GET /v1/calendar` reconciliam as duas cópias na própria requisição, sem laço de fundo e sem consulta nova ao Scheduling: um tenant já gravado com divergência converge na próxima leitura, e o `timezone` devolvido é o de `business.timezone`. A reconciliação nunca transforma a leitura em erro: com a **escrita de convergência** recusada pelo Scheduling, a resposta sai `200` com o fuso que continua gravado lá, e a divergência fica legível em `calendar.timezone` ao lado de `business.timezone`. Nenhuma leitura afirma convergência que não aconteceu.

O que **não** mudou é o tratamento da leitura do próprio calendário: ela continua sendo dado da requisição, e o Scheduling indisponível continua respondendo `502 UPSTREAM_ERROR` nas rotas que o leem, exatamente como antes deste Goal. Um calendário vazio (`source: null`, `timezone: null`, `capabilities` todas `false`) é um estado de produto que existe — negócio sem agenda operacional — e por isso nunca é devolvido no lugar de uma leitura que falhou: seria a tela afirmar o que não sabe.

Quando o negócio ainda não tem `timezone` gravado — nem nesta requisição (sem a seção `business`) nem em nenhuma anterior —, `calendar.timezone` e `availability.timezone` não têm contra o que resolver nem comparar: a requisição é recusada com `400 VALIDATION_ERROR` (`"Business timezone must be set before calendar.timezone/availability.timezone can be resolved."`), campo presente ou ausente. Nenhum dos dois passa a ser o dono do fuso do negócio por um caminho que não seja `business.timezone`.

## Estilo de conversa da IA: três valores (Goal011)

`tone` em `PATCH /v1/settings/ai` e em `ai.tone` de `PATCH /v1/onboarding` aceita os três estilos do produto — `PROFESSIONAL`, `BALANCED` (equilibrado) e `CASUAL` — e, como alias de entrada declarado, os dois valores antigos: `PROFESSIONAL_OBJECTIVE` (alias de `PROFESSIONAL`) e `LIGHT_CLOSE` (alias de `BALANCED`). `CASUAL` é estilo novo, sem alias.

A entrada aceita qualquer um dos cinco valores; a saída — em `GET/PATCH /v1/settings` (`ai.tone`) e `GET/PATCH /v1/onboarding` (`ai.tone`) — devolve **sempre** o vocabulário novo, mesmo para um tenant cuja linha ainda guarda o valor antigo gravado antes desta versão. Um valor fora desses cinco é recusado com `400 AI_CONVERSATION_STYLE_UNKNOWN`, sem gravar nada; a resposta inclui `error.details.accepted` (os três valores novos) e `error.details.legacyAliases` (os dois antigos ainda aceitos).

`tone` ausente é distinto de `tone` escolhido: `ai.tone` vem `null` enquanto o negócio não passou por `PATCH /v1/settings/ai` nem por `PATCH /v1/onboarding` com `ai`, e `POST /v1/onboarding/complete` recusa com `AI_TONE_NOT_SELECTED` enquanto isso for verdade. A projeção enviada à IA (interna, não neste contrato) sempre carrega um valor concreto no vocabulário novo — o equilibrado quando o negócio ainda não escolheu —, mas isso nunca é gravado como se fosse a escolha do negócio.

Os dois valores antigos saem do vocabulário aceito no Goal024.

## Negócio: modalidades de atendimento, endereço e versão do contexto (Goal018/WU-01)

`GET/PATCH /v1/settings/business` e a seção `business` de `GET/PATCH /v1/onboarding` ganharam três campos aditivos, sempre presentes na leitura e opcionais na escrita:

| Campo | Valores | Significado |
| --- | --- | --- |
| `modalities` | array de `ON_SITE`, `AT_HOME`, `ONLINE` (seleção múltipla) | modalidades de atendimento do negócio; `[]` significa "ainda não escolheu" — `POST /v1/onboarding/complete` recusa com `BUSINESS_MODALITY_NOT_SELECTED` enquanto isso for verdade |
| `address` | texto ou `null` | endereço do local próprio; `null` enquanto o negócio não tem `ON_SITE`. Quando há `addressParts`, é montado pelo BFF a partir delas (ex.: `Avenida Paulista, 1000, Sala 12 - Bela Vista, São Paulo - SP, CEP 01310-100`; sem número vira `s/n`) e é o texto que a IA lê |
| `addressParts` | objeto ou `null` | endereço em partes: `postalCode` (8 dígitos; aceita com hífen na entrada), `state` (UF, 2 letras), `city`, `district`, `street` (obrigatórios), `number` (`null` = sem número), `complement` (`null` = sem complemento). `null` em endereço gravado antes do formulário dividido |
| `contextVersion` | inteiro, começa em `1` | contador incrementado a cada gravação de negócio (nome, categoria, timezone, modalidade, endereço); nunca timestamp, só leitura pelo contrato público |

`category` continua sendo o único campo de segmento — os três campos acima não criam uma segunda forma de classificar o negócio.

Regra de gravação, igual nas duas rotas: `modalities` ausente no corpo preserva o que já está gravado, e nunca grava conjunto vazio só por omissão — um array vazio só é gravado quando enviado explicitamente. `address` segue a mesma distinção: chave ausente preserva o valor gravado; `null` ou uma string apagam/substituem. `ON_SITE` presente em `modalities` (seja o valor enviado, seja o já gravado quando `modalities` está ausente) exige `address` não vazio; corpo que viole isso é recusado com `400 BUSINESS_ADDRESS_REQUIRED` e `error.details.field: "address"`, sem gravar nada. Retirar `ON_SITE` de um perfil que já tem endereço não apaga o endereço — só um corpo que envie `address` ou `addressParts` explicitamente muda o que está gravado. `addressParts` tem precedência: quando presente, grava as partes e substitui `address` pelo texto montado; `address` enviado sem `addressParts` grava o texto e limpa as partes, que deixariam de descrevê-lo. Partes inválidas (CEP sem 8 dígitos, UF fora do formato, obrigatório em branco) são `400 VALIDATION_ERROR`.

A migration que introduziu essas colunas é aditiva: nenhuma linha existente teve modalidade, endereço, nome ou categoria fabricados a partir de dado já gravado. Toda linha — nova ou pré-existente — nasce com `modalities: []`, `address: null` e a versão do contexto ainda não projetada para a IA.

**Textos opcionais do negócio (2026-12-26).** `PATCH /v1/settings/business` aceita, e `GET /v1/settings` devolve em `business`, `directions` (como chegar), `parking`, `accessibility`, `paymentMethods` (formas e parcelamento num texto só), com até 300 letras, e `instagram` (até 30 caracteres `A-Za-z0-9._`, guardado sem `@` e sem URL; a entrada aceita `@nome` ou o link do perfil). Campo ausente preserva o gravado; texto vazio ou `null` apaga. Só os preenchidos são projetados para a IA.

Nenhum dos três campos é enviado ao Scheduling: o negócio (`BusinessProfile`) e a agenda operacional continuam sem esse acoplamento.

### Estado de projeção do contexto para a IA (Goal018/WU-03)

O objeto `business` em `GET/PATCH /v1/settings` e na seção `business` de `GET/PATCH /v1/onboarding` traz mais dois campos, só leitura:

| Campo | Valores | Significado |
| --- | --- | --- |
| `contextProjectedVersion` | inteiro, começa em `0` | última `contextVersion` que a IA efetivamente confirmou ter recebido |
| `contextProjectionStatus` | `PROJECTED`, `PENDING` | `PROJECTED` quando `contextProjectedVersion === contextVersion`; `PENDING` quando a versão gravada é mais nova que a última projetada com sucesso |

A projeção acontece nos mesmos pontos que já enviam configuração para a IA (gravação de negócio ou de IA em `/v1/settings`; seção `ai` de `PATCH /v1/onboarding`). Uma tentativa de projeção que falhe **não** vira erro da requisição: o dado do negócio já foi gravado antes dessa chamada, a resposta continua `200`/`201` com `contextProjectionStatus: "PENDING"` como aviso explícito, e nada é retentado automaticamente — só uma gravação de negócio ou de IA subsequente tenta projetar de novo.

## Onboarding: conclusão não exige mais WhatsApp (Goal018/WU-04)

**Mudança subtrativa:** até esta versão, `POST /v1/onboarding/complete` consultava `WhatsAppInstance` e o status do Evolution nesta própria requisição, recusando com `WHATSAPP_NOT_CONFIGURED` (sem instância vinculada) ou `WHATSAPP_NOT_CONNECTED` (vinculada mas não conectada). Essa exigência foi **removida**: os dois códigos não existem mais e concluir o onboarding não olha para WhatsApp em nenhuma forma. Concluir também não conecta, não liga IA e não projeta nada — só registra `onboardingCompletedAt`. WhatsApp continua configurável por `GET/POST/DELETE /v1/whatsapp`, e se a IA está de fato ativa continua sendo o que `GET /v1/status` responde (ver "Status honesto do WhatsApp e da IA", Goal014), não o que `complete` decide.

`error.details.issues` (array de códigos, resposta `409 CONFLICT`) hoje pode trazer qualquer um destes, em qualquer combinação:

| Código | Significado | Como se resolve |
| --- | --- | --- |
| `BUSINESS_PROFILE_INCOMPLETE` | nome ou categoria do negócio ainda vazios | gravar `name`/`category` (`PATCH /v1/settings/business` ou seção `business` de `PATCH /v1/onboarding`) |
| `BUSINESS_MODALITY_NOT_SELECTED` | `modalities` do negócio ainda é `[]` (Goal018/WU-01) | gravar ao menos uma modalidade em `modalities` |
| `BUSINESS_ADDRESS_REQUIRED` | `modalities` inclui `ON_SITE` sem `address` preenchido (Goal018/WU-01) | gravar `address` |
| `CALENDAR_NOT_SELECTED` | negócio ainda não escolheu fonte de agenda | escolher `calendar.source` em `PATCH /v1/onboarding` |
| `AI_TONE_NOT_SELECTED` | `ai.tone` ainda é `null` | gravar `tone` (`PATCH /v1/settings/ai` ou seção `ai` de `PATCH /v1/onboarding`) |
| `ACTIVE_SERVICE_REQUIRED` | catálogo sem nenhum serviço `active`; só avaliado com fonte já escolhida | ativar ou cadastrar serviço em `POST/PATCH /v1/services` |
| `AVAILABILITY_REQUIRED` | fonte já escolhida sem nenhuma regra de disponibilidade ativa | gravar regra em `PATCH /v1/settings/availability` |

`ACTIVE_SERVICE_REQUIRED` e `AVAILABILITY_REQUIRED` só entram depois que uma fonte foi escolhida — sem fonte, a área de agenda aparece só como `CALENDAR_NOT_SELECTED`. `AVAILABILITY_REQUIRED` vale para toda fonte escolhida (Goal027) — `CALENDAR_INTEGRATION_NOT_CONNECTED` saiu do vocabulário porque não existe mais fonte cuja disponibilidade dependa de uma integração conectada. Nenhuma avaliação tem efeito colateral no banco — a rota só grava algo depois que a lista de `issues` está vazia.

## Clientes: identidade por ID

O cliente é uma **pessoa**, identificada pelo ID dentro do negócio. O telefone é contato, não identidade:

- `phone` é opcional na criação e na resposta. Um cliente pode existir só com nome — criança, pessoa agendada presencialmente. O que a criação recusa é um cadastro sem nome **e** sem telefone.
- o mesmo número pode pertencer a mais de uma pessoa do mesmo negócio. `GET /v1/customers?phone=...` devolve **candidatos** (zero, um ou vários) e marca a resposta com `filteredByPhone: true`; nenhuma rota resolve identidade a partir do número.
- nome e telefone só mudam por `PATCH /v1/customers/:id`. Nenhuma outra rota renomeia, funde ou deduplica pessoas.
- em `POST` e `PATCH`, `phone` só aceita número do Brasil com DDD (com ou sem `+55` e máscara); outro valor é `400 VALIDATION_ERROR`. Número que chega pelo WhatsApp, pela confirmação de agendamento ou pela importação não passa por esta regra.
- `GET /v1/customers/:id` devolve, além dos dados básicos, `primaryGuardian`, `notes` e `tags`. Consumidores que só conhecem o contrato anterior continuam válidos: os campos novos são adicionais.

### Próximo e último atendimento, e números do histórico (Goal075)

`GET /v1/customers` traz, por item, `nextAppointment` e `lastAppointment` — cada um `{ date, startTime, status }` ou `null`. `nextAppointment` é o atendimento `CONFIRMED`/`SCHEDULED` de início mais cedo a partir de agora; `lastAppointment` é o não cancelado de início mais recente até agora. Os dois são calculados no fuso do calendário do negócio, nunca do cliente. Campos opcionais: resposta anterior a este Goal continua válida sem eles.

`GET /v1/customers/:id` traz os mesmos `nextAppointment` e `lastAppointment`, pelas mesmas regras. No detalhe, `nextAppointment` vem também com `serviceNames` (nomes dos serviços do acordo, na ordem), `title` (atendimento sem serviço), `durationMinutes`, `totalPrice` e `totalPriceType` (`FIXED`, `STARTING_AT` ou `NONE`; item sob consulta ou sem preço dá `NONE` e `totalPrice` nulo) e `source` (`AI`, `USER` ou `INTEGRATION`), todos opcionais (2026-10-16, D-174). Traz ainda `appointmentStats`, também opcional: `{ completed, noShows, cancelled, averageIntervalDays, firstAppointmentDate }`, contados sobre o histórico inteiro da pessoa nesse negócio. `averageIntervalDays` é a média de dias entre atendimentos `COMPLETED` consecutivos, `null` com menos de dois; `firstAppointmentDate` é a data do primeiro atendimento de qualquer estado, `null` sem nenhum.

`POST /v1/appointments` aceita `customerId` para uma pessoa já resolvida ou `customerName`/`customerPhone` para criar o cadastro **na confirmação** — a criação acontece dentro da transação do agendamento, depois de o horário ser validado. Consultar preço ou disponibilidade não cria ninguém, e uma confirmação que falha no horário também não. `GET /v1/appointments` aceita `customerId` (a pessoa) e `customerPhone` (todos os candidatos do número).

### Quem agenda por quem na lista (Goal149)

`GET /v1/customers`, com ou sem `?phone=`, traz por item `guardian` e `dependents`, para a lista e a busca mostrarem quem agenda por quem sem uma chamada por cliente:

- `guardian` é `{ id, name }` do responsável principal **`CONFIRMED`** do cliente, ou `null` sem vínculo confirmado. Uma relação apenas `PROPOSED` não aparece, como não é afirmada para a IA.
- `dependents` é a lista de `{ id, name }` dos clientes dos quais o cliente é responsável principal `CONFIRMED`; vazia quando não é responsável por ninguém.

Os dois campos existem só na lista. `GET /v1/customers/:id` segue trazendo `primaryGuardian` completo, e a criação e a edição não mudam. Campos opcionais: resposta anterior a este Goal continua válida sem eles.

### Lista paginada e busca no servidor

`GET /v1/customers` aceita `limit` (1 a 100), `cursor` e `q`, para a tela de clientes carregar sob demanda (scroll infinito):

- com `limit` ou `cursor`, a resposta é uma página. `nextCursor` é a continuação opaca (passe-a de volta em `cursor`, com o mesmo `q`) ou `null` no fim. Sem `limit`, uma página tem 50 itens. Um `cursor` que não veio desta lista é recusado com `400`.
- sem `limit` e sem `cursor`, a lista sai inteira, como antes. Quem depende dela inteira (seletores de cliente) continua válido.
- a ordem é a mesma nos dois modos: nome, sem nome por último, depois data do cadastro e `id`. O cursor guarda a chave da última pessoa entregue, não um deslocamento: cadastro criado ou removido entre páginas não repete nem pula ninguém.
- `q` busca no negócio inteiro, não só no que já foi carregado: o nome, sem diferenciar maiúscula, acento nem apóstrofo, com cada palavra em qualquer ordem (com número no texto, o trecho inteiro), ou, quando não tem letra, trecho dos dígitos do telefone. `%` e `_` são texto. A tela de Clientes busca sem `status`, para achar também quem está inativa.
- `total` conta tudo o que o filtro casa (`q` e `phone`), não só a página. Sem filtro, é o número de clientes do negócio.

`total` e `nextCursor` são opcionais no contrato: resposta anterior a esta mudança continua válida sem eles.

**Ativos, inativos e ordem (2026-10-18).** A lista aceita `status=active|inactive` (as abas da tela de Clientes) e `sort=name|last|frequency|next` (nome, último atendimento mais recente primeiro, mais atendimentos concluídos primeiro, ou próximo atendimento marcado mais perto primeiro; sem atendimento, a ordem de nome desempata). Sem `status`, a lista traz todos — a agenda, os formulários e a IA nunca escondem uma cliente desativada. Com `sort` diferente de `name`, o `cursor` vale só para a mesma ordem; trocar a ordem recomeça do início. Cada cliente traz `active`; `PATCH /v1/customers/:id` com `{ "active": false }` desativa (registro de atividade `customer.deactivated`) e com `true` reativa (`customer.reactivated`).

**Desativar em massa (D-185).** `GET /v1/customers/inactivity-candidates?months=6` (1 a 60; padrão 6) lista quem não vem há esse tempo, ou nunca veio e foi cadastrada antes disso, e não tem nada marcado: `{ months, items: [{ id, name, phone, lastVisitAt }] }`. `POST /v1/customers/deactivate` recebe `{ customerIds }` (1 a 1.000), desativa numa transação e responde `{ deactivated }`.

### Responsável principal

`PUT /v1/customers/:id/primary-guardian` grava a relação com proveniência (`proposedBy`) e estado (`status`). A relação nasce `PROPOSED` e só vira `CONFIRMED` com confirmação explícita — no corpo do `PUT` ou por `POST .../primary-guardian/confirm`. Uma relação apenas proposta não é afirmada para a IA. No MVP existe no máximo um responsável principal por cliente.

### Observações e tags: autorização de uso pela IA

`aiAuthorized` é atributo do **registro**, não do prompt, e nasce `false`. A IA lê o cliente por um recorte próprio no Scheduling que carrega apenas notas e tags autorizadas; retirar a autorização (`PATCH` com `aiAuthorized: false`) volta a escondê-las. A interface de cadastro completo é do Goal015.

`actor` nunca vem do corpo destas rotas: a proveniência (`createdBy`/`authorizedBy`/`proposedByActor`/`confirmedByActor`) é sempre derivada da sessão autenticada.

## Catálogo: quatro semânticas de preço e acordo comercial (Goal007)

`priceType` em `GET/POST /v1/services` e `PATCH /v1/services/:id` admite quatro valores: `FIXED` (preço fixo), `STARTING_AT` ("a partir de"), `ON_REQUEST` (sob consulta) e `NOT_INFORMED` (não informado). `FIXED` e `ON_REQUEST` preservam o significado anterior ao Goal007; nenhum serviço existente foi reclassificado. `price` é obrigatório apenas em `FIXED`/`STARTING_AT` e proibido nos outros dois — a aplicação e uma constraint SQL recusam a combinação inválida. Preço ausente nunca é serializado como zero.

A seção `service` de `PATCH /v1/onboarding` admite os mesmos quatro valores desde o Goal065/WU-01 (antes, só `FIXED`/`ON_REQUEST`). A mesma regra de `price` obrigatório/proibido é aplicada no BFF, antes de chamar o Scheduling: `STARTING_AT`/`FIXED` sem `price` (ou com `price` negativo) é recusado com `400 VALIDATION_ERROR` no campo `service`, sem gravar nada; `ON_REQUEST`/`NOT_INFORMED` sempre gravam `price: null`, mesmo que o corpo traga um valor.

`durationMinutes` é opcional: ausente é a única forma de um serviço entrar em `needsReview: true` (`Precisa de revisão`), estado distinto de `active`. Serviço em revisão continua listável e editável no catálogo, mas não aparece em `/internal/services` (o que a IA pode oferecer), não entra em `POST /v1/appointments` e não conta para `calendar.capabilities.aiActivationReady` (usada por `PATCH /v1/settings/ai` para recusar `enabled: true` com `409 CONFLICT` sem nenhum serviço operacional). Corrigir a duração retira a pendência automaticamente.

Atributos adicionais do catálogo: `description` (texto livre opcional), `colorToken` (uma das seis cores sugeridas — `ROSE | AMBER | EMERALD | SKY | VIOLET | SLATE`), `colorHex` (cor personalizada `#rrggbb`, escolhida no seletor de cores; exclusiva com `colorToken`), `bufferBeforeMinutes`/`bufferAfterMinutes` (minutos, default `0` — com efeito operacional na ocupação desde o Goal009, ver abaixo) e `recurrenceIntervalDays` (intervalo em dias; uso pela IA para propor recorrência proativamente é do Goal011, mas a série já pode ser criada via `POST /v1/appointments/series/preview`/`confirm` desde já).

**Nome e limites (2026-12-25).** Criar, renomear ou reativar um serviço com o nome de outro serviço ativo (sem diferenciar maiúsculas nem espaços sobrando) responde `409 SERVICE_NAME_ALREADY_EXISTS` e não grava; nomes repetidos que vieram da importação continuam editáveis. `price` vai até `999999.99`. No `PATCH`, `active` ausente não muda a situação do serviço.

**Uso do serviço (D-170, 2026-10-12).** Cada item de `GET /v1/services` traz `usageCount`: em quantos atendimentos não cancelados dos últimos 90 dias (até agora) o serviço aparece, contado uma vez por atendimento. É lido pelo novo agendamento para mostrar primeiro os 5 mais usados. O campo é opcional no contrato (o Scheduling anterior não o envia) e não existe nas respostas de `POST`/`PATCH`.

**Cor obrigatória (decisão de 2026-10-12, cor personalizada em 2026-10-18).** `POST /v1/services` exige exatamente uma cor: `colorToken` da paleta ou `colorHex` no formato `#rrggbb` (gravado em minúsculas). Nenhuma das duas, as duas juntas, token fora da paleta ou hex malformado respondem `400 VALIDATION_ERROR` sem chamar o Scheduling. Em `PATCH` mandar uma das duas troca a cor e apaga a outra; mandar as duas é recusado. Em `PATCH /v1/services/:id` a cor continua opcional no corpo e pode ser trocada, mas `colorToken: null` ou `colorHex: null` (remover a cor) é recusado com `400`. A seção `service` de `PATCH /v1/onboarding` não aceita cor: o serviço criado pelo onboarding (inclusive os "Serviços adicionais", que passaram a usar esta rota sem `id`) recebe uma cor aleatória da paleta no Scheduling, que prefere as cores ainda não usadas pelo negócio. O mesmo vale para serviços importados do Minha Agenda. Na resposta, `colorToken` continua declarado como anulável no contrato por compatibilidade, mas os serviços existentes sem cor receberam uma no backfill da migration `20261012120000_service_color_backfill` do Scheduling.

`GET/POST /v1/appointments` (e o `services[]` de cada agendamento) carregam as mesmas quatro semânticas nos itens do acordo, junto de `totalPrice`/`totalPriceType`. A regra do total é única e usada pelo Scheduling e pela IA: soma quando todos os itens são `FIXED`; `STARTING_AT` quando há algum "a partir de" e nenhum `ON_REQUEST`/`NOT_INFORMED`; `NONE` (sem total) nos demais casos. Editar o catálogo depois da confirmação não altera snapshots existentes.

### Instrução privada por serviço (Goal078)

`GET/PUT /v1/services/:id/ai-instruction` lê e grava um texto por serviço que o modelo usa como orientação interna de atendimento — nunca repetido nem revelado ao cliente. Resposta `{ "content": string }` nas duas rotas, vazio (`""`) quando o negócio nunca salvou nada para o serviço — não é erro. `PUT` com `content` vazio remove a instrução vigente. O corpo aceita só `content`, com no máximo 2000 caracteres; corpo maior ou com campo a mais é recusado com `400 VALIDATION_ERROR` antes de chamar a IA.

Antes de repassar à IA, o BFF confere a posse do serviço por `GET /v1/services` (o mesmo catálogo do Scheduling): serviço de outro negócio ou inexistente responde `404 SERVICE_NOT_FOUND` sem a IA chegar a ser chamada. Serviço inativo continua sendo do negócio e responde normalmente.

## Agenda: hold, estados do atendimento e histórico (Goal008)

### Estados do atendimento

`status` do agendamento passou a ser um dos quatro estados do produto: `CONFIRMED`, `COMPLETED`, `CANCELLED` e `NO_SHOW`. O valor legado `SCHEDULED` foi normalizado para `CONFIRMED` na migração, com o texto original preservado no lado do Scheduling para auditoria.

O campo continua tipado como texto livre no contrato, de propósito: um replay de idempotência gravado antes da normalização ainda devolve `SCHEDULED`, e recusar essa resposta mudaria o resultado de uma chave já respondida. **Consumidores devem tratar `SCHEDULED` como equivalente a `CONFIRMED`** e nunca assumir que a lista de estados é fechada.

O DTO de agendamento ganhou `title`: título do atendimento manual excepcional sem serviço cadastrado, `null` quando o atendimento tem itens de catálogo — que já descrevem o que será feito. O campo é adicional; consumidores do contrato anterior continuam válidos.

### Reserva temporária (hold)

Um hold segura um horário enquanto a confirmação acontece — cinco minutos por padrão, contados pelo relógio do banco. Enquanto vigente, ele **ocupa** a agenda para todo mundo, exceto para a confirmação que o consome.

| Rota | O que faz |
| --- | --- |
| `POST /v1/holds` | reserva o horário; exige `Idempotency-Key` (reservar ocupa tempo) |
| `GET /v1/holds` | lista apenas os holds vigentes (não consumidos, não liberados, dentro do TTL) |
| `DELETE /v1/holds/:id` | libera; liberar de novo devolve o mesmo hold, sem segundo efeito |

`POST /v1/appointments` e `POST /v1/appointments/:id/reschedule` aceitam `holdId` opcional. Se o hold não serve mais — vencido, já consumido, liberado ou de outro horário — a mutação **não acontece** e a resposta é `409 APPOINTMENT_HOLD_EXPIRED`, com `details.slotStillAvailable` dizendo se o horário continua livre depois da revalidação. Não existe caminho em que um hold vencido vire confirmação silenciosa.

Na remarcação, o hold é do horário **novo**; o original continua ocupado pelo próprio atendimento até a remarcação commitar.

Holds só existem na Agenda Avenly, a única agenda operacional (Goal027).

### Sobreposição e atendimento manual: só por decisão humana

`POST /v1/appointments` e `.../reschedule` aceitam `overlapOverride: true`, com `overlapOverrideReason` opcional (D-257). Estas rotas sempre enviam `source: USER` — o override é uma decisão de quem está autenticado, registrada no histórico com a observação, quando houver. A IA não tem esse campo em nenhum contrato dela, e um override vindo de origem `AI` é recusado com `403 OVERLAP_OVERRIDE_NOT_ALLOWED`.

`serviceIds` pode vir vazio **apenas** para o atendimento manual excepcional sem serviço cadastrado, que exige `title` e `durationMinutes`. Ele nasce sem itens e, por consequência da regra única do acordo, sem total (`totalPriceType: NONE`) — nada de preço fabricado. Pela IA, é recusado com `403 MANUAL_APPOINTMENT_NOT_ALLOWED`.

### Editar um atendimento (D-236, D-257)

`POST /v1/appointments/:id/edit`, com `Idempotency-Key`, descreve o atendimento inteiro como deve ficar: `{ date, startTime, services: [{ serviceId, durationMinutes? }], title?, durationMinutes?, finalValue?, notifyCustomer?, overlapOverride?, overlapOverrideReason? }`. Serviço que já estava mantém o preço combinado; o que entra vem do catálogo.

- **Estados:** `CONFIRMED` e `COMPLETED`. Cancelado ou falta responde `409 APPOINTMENT_EDIT_INVALID` (`details.status`).
- **Já começou:** é registro, não marcação. Expediente, grade e antecedência não valem; `409 SLOT_UNAVAILABLE` só quando outro compromisso ocupa o horário. `notifyCustomer` é ignorado.
- **Concluído:** continua `COMPLETED` e no mesmo dia; outra data ou início no futuro responde `409 APPOINTMENT_COMPLETED_DATE_LOCKED`.
- **`finalValue`:** grava o valor cobrado no mesmo ato (`FINAL_VALUE_SET`); ausente mantém o que estava.

### Duração do serviço por atendimento (D-207)

Um serviço que leva 40 min por padrão pode levar 60 num atendimento específico. O ajuste vale só para aquele atendimento: o catálogo não muda.

- **Na criação:** `POST /v1/appointments`, `POST /v1/holds` e `POST /v1/appointments/series/preview` aceitam `serviceDurations: [{ serviceId, durationMinutes }]` (opcional, até 10, `durationMinutes` inteiro de 1 a 1440), só para serviços do próprio `serviceIds`; o serviço que não aparece usa o padrão do catálogo. `GET /v1/availability` aceita o mesmo ajuste como `serviceDurations=servico:minutos,servico:minutos`, e procura horários do tamanho ajustado. O hold guarda o ajuste, e a confirmação da série cria cada item com ele. A confirmação com `holdId` precisa do mesmo ajuste do hold: um intervalo maior do que o reservado responde `409 APPOINTMENT_HOLD_EXPIRED` (`SLOT_MISMATCH`).
- **Depois de marcado:** `POST /v1/appointments/:id/duration` com `{ "services": [{ serviceId, durationMinutes }], "overlapOverride"?, "overlapOverrideReason"? }` e `Idempotency-Key`. Todo serviço do atendimento vem na lista, uma vez, e nenhum de fora (`400 SERVICE_DURATION_SERVICE_MISMATCH`). O início fica; o fim passa a ser o início mais a soma. Aumentar passa pela mesma validação da remarcação para o mesmo horário (expediente, grade, antecedência e ocupação, fora o próprio atendimento): recusa é `409 SLOT_UNAVAILABLE`, e o encaixe é a saída, como na remarcação. Diminuir não ocupa tempo novo e não é revalidado. Só atendimento `CONFIRMED` com serviço do catálogo: cancelado responde `409 APPOINTMENT_CANCELLED`, concluído ou falta `409 APPOINTMENT_DURATION_CHANGE_INVALID`, manual sem serviço `409 APPOINTMENT_WITHOUT_SERVICES`. Pedir a duração que já está gravada não é um segundo efeito.
- **Resposta:** cada item de `services` traz `durationMinutes` (a duração deste atendimento) e `defaultDurationMinutes` (o padrão do catálogo quando o serviço entrou no atendimento; `null` quando desconhecido ou em resposta anterior). Diferentes, a duração foi ajustada.
- **Cliente:** o ajuste depois de marcado não avisa o cliente e não mexe nos lembretes — o lembrete fala do dia, da hora de início e dos serviços, e nenhum deles muda. A rota não tem `notifyCustomer`.
- **IA:** marca sempre com o padrão do catálogo. Ajuste vindo de origem `AI` é recusado com `403 SERVICE_DURATION_OVERRIDE_NOT_ALLOWED`.

O histórico ganha o evento `DURATION_CHANGED` (`before`/`after` com `durationMinutes`, `endTime` e a duração de cada serviço), e a Atividade, `appointment.duration_changed` com a linha `durationMinutes` antes e depois (a duração total).

### Ciclo de vida: conclusão, falta, presença e valor final

| Rota | Corpo | Efeito |
| --- | --- | --- |
| `POST /v1/appointments/:id/complete` | — | marca `COMPLETED` com origem `MANUAL`; repetir não é um segundo efeito |
| `POST /v1/appointments/:id/no-show` | `{ "note"?: string }` | marca `NO_SHOW`; aceito a partir de `CONFIRMED` (falta direta) ou `COMPLETED` (correção) |
| `POST /v1/appointments/:id/final-value` | `{ "amount": number }` | registra o valor final com data e ator |
| `POST /v1/appointments/:id/presence` | — | confirma presença; campo separado da conclusão |
| `POST /v1/appointments/:id/comments` | `{ "comments": string }` (até 2.000; vazio apaga) | troca a observação interna, em qualquer estado; devolve `{ id, comments }`, grava `COMMENTS_CHANGED` no histórico, não avisa a cliente nem muda lembrete |

Estas rotas **não** usam `Idempotency-Key`: elas não ocupam nem liberam horário, e a idempotência é a própria transição. Como toda mutação por cookie, exigem CSRF e resolvem o negócio pela sessão.

Transições inválidas devolvem `409` com código próprio: `APPOINTMENT_COMPLETION_INVALID` (concluir cancelado), `APPOINTMENT_NO_SHOW_INVALID` (falta em cancelado), `APPOINTMENT_RESCHEDULE_INVALID` (remarcar concluído ou falta) e `APPOINTMENT_CANCEL_INVALID` (cancelar concluído ou falta).

Valor final é dado **separado** do acordo comercial: nunca é inferido do preço previsto, não altera `totalPrice`/`totalPriceType` e não toca os itens do agendamento.

Conclusão automática: o Scheduling marca `COMPLETED` com origem `AUTO` os atendimentos confirmados cujo término venceu há trinta minutos (configurável), avaliado pelo relógio do banco. Nunca toca cancelados nem faltas, e a correção posterior para falta continua permitida.

### Ciclo de vida na listagem e na leitura do agendamento (Goal103)

`GET /v1/appointments` e `GET /v1/appointments/:id` devolvem, em cada agendamento, os seis campos de ciclo de vida com o valor gravado, os mesmos que as rotas de ciclo de vida acima devolvem para o mesmo agendamento:

| Campo | Tipo | `null` quando |
| --- | --- | --- |
| `completedAt` | string ISO | não há conclusão gravada |
| `completionOrigin` | `"MANUAL"` ou `"AUTO"` | não há conclusão gravada |
| `noShowAt` | string ISO | não há falta gravada |
| `noShowNote` | string | não há falta gravada, ou ela não tem nota |
| `presenceConfirmedAt` | string ISO | a presença não foi confirmada |
| `finalValue` | número (149,90 sai como `149.9`) | nenhum valor final foi registrado |

`null` quer dizer "não aconteceu" ou resposta gravada antes do Goal103: um replay de `Idempotency-Key` guardado antes não tem os campos e decodifica com `null` nos seis. Não quer dizer "valor zero": `finalValue: null` é "sem valor registrado", e nunca é inferido do preço previsto. `finalValueSetAt`, `finalValueSetBy` e `completedBy` **não** saem aqui, só nas rotas de ciclo de vida. O mesmo vale para o agendamento devolvido pela série e pelo resumo da Home. A IA não recebe nenhum destes campos.

### Histórico operacional

`GET /v1/appointments/:id/events` devolve, em ordem cronológica, um evento por mutação — cada um gravado na **mesma transação** do efeito que descreve:

| Campo | Valores |
| --- | --- |
| `type` | `CREATED`, `RESCHEDULED`, `CANCELLED`, `COMPLETED`, `NO_SHOW`, `FINAL_VALUE_SET`, `PRESENCE_CONFIRMED`, `HOLD_CONSUMED`, `OVERLAP_OVERRIDE`, `DURATION_CHANGED` (D-207) |
| `source` | `AI`, `USER`, `SYSTEM`, `INTEGRATION` |
| `actor`, `reason` | quem fez e por quê (`null` para a conclusão automática) |
| `before`, `after` | horário, status e valores antes/depois |
| `occurredAt`, `sequence` | instante e desempate determinístico |

`sequence` existe porque `occurredAt` é o instante de início da transação: eventos gravados juntos pela mesma mutação compartilham o instante, e a ordem entre eles vem da sequência. Ordene por `occurredAt` **e depois** por `sequence`.

O histórico nunca é apagado nem reescrito. Eventos de criação **não** foram fabricados retroativamente para atendimentos anteriores a este Goal: a ausência de `CREATED` no início da lista é esperada para essas linhas.

`POST /v1/appointments/:id/cancel` aceita `reason` (o nome anterior, `comments`, continua aceito): o motivo vai para o evento de cancelamento.

Ciclo de vida e histórico só existem na Agenda Avenly, a única agenda operacional (Goal027).

### Agenda disputada

Toda escrita da agenda roda em transação `Serializable` com lock por dia. Abortos de serialização são repetidos um número limitado de vezes; excedido o limite, a resposta é `409 CALENDAR_WRITE_RETRY_EXCEEDED` — "a agenda estava disputada demais agora", não "o pedido era inválido". Repetir a mesma requisição com a mesma `Idempotency-Key` é seguro.

## Agenda: regras de oferta, buffers, exceções e séries (Goal009)

### Regras de oferta e granularidade

`PATCH /v1/settings/availability` ganhou, de forma aditiva ao corpo existente (`timezone` + `rules`), `minLeadMinutes` (antecedência mínima, minutos), `maxLeadDays` (antecedência máxima, dias) e `granularityMinutes` (passo da grade, múltiplo de 5 entre 5 e 120). Ausentes preservam o valor já gravado. `GET /v1/settings` devolve os três dentro de `availability`.

`customerChangeMinNoticeMinutes` (Goal073/WU-03) é o quarto campo aditivo do mesmo corpo: antecedência mínima, em minutos (0 a 10080, sete dias), para o **cliente** — via IA — cancelar ou remarcar o próprio atendimento. Ausente preserva o valor já gravado; o default do produto é `0` (sem restrição, o comportamento anterior a este Goal). Fora do intervalo é `400 VALIDATION_ERROR`, sem gravar nada. A aplicação da regra na IA — quem ela restringe, o que exime — é do Scheduling e da IA, fora deste contrato; aqui só o campo é gravado e devolvido.

`rules` é opcional no `PATCH` desde 2026-12-25: ausente mantém os dias e horários gravados (`[]` continua sendo "nenhum dia"). A resposta do `PATCH` traz `confirmedOnClosedDays`: quantos atendimentos confirmados e futuros caem nos dias da semana que esta gravação fechou. Eles não são alterados; o campo não aparece em `GET /v1/settings`. O último dia de `maxLeadDays` vale inteiro, no fuso do negócio.

A recusa que a IA vê quando a cliente tenta mudar o próprio atendimento fora desse prazo é `CUSTOMER_CHANGE_OUTSIDE_POLICY` (D-086), devolvida pelo Scheduling e tratada pela ferramenta de agenda da IA — **nunca** uma resposta de rota pública deste contrato: nenhuma das rotas acima devolve esse código para o cliente do BFF.

O motor de disponibilidade aplica as três a **toda** oferta — nenhum slot antes da antecedência mínima nem depois da máxima, passo sempre igual à granularidade do negócio. Para quem marca pelo app o passo é de 15 minutos (D-236); a granularidade do negócio vale para a IA. `GET /v1/availability` não aceita mais `stepMinutes`: quem decide o passo é sempre o negócio, nunca quem chama. A confirmação (`POST /v1/appointments`, `.../reschedule`, `POST /v1/holds`) continua aceitando `stepMinutes` no corpo por compatibilidade, mas o valor é ignorado pela Agenda Avenly — o horário pedido é sempre validado contra a grade do negócio. Override humano de sobreposição (`overlapOverride`) continua ignorando a grade; a IA nunca tem esse campo.

### Buffers como ocupação externa

O atendimento ocupa `[startAt − bufferBeforeMinutes, endAt + bufferAfterMinutes]` na disponibilidade de terceiros, onde os buffers são o maior `bufferBeforeMinutes`/`bufferAfterMinutes` entre os serviços do atendimento — buffers intermediários de multi-serviço nunca são somados. O DTO de agendamento ganhou `bufferBeforeMinutes`/`bufferAfterMinutes` (default `0`): o horário exibido (`startTime`/`endTime`) não muda, a ocupação estendida é dado separado. Gravados como snapshot na confirmação — editar o catálogo depois não move a ocupação de um atendimento já confirmado.

### Exceções de disponibilidade

| Rota | O que faz |
| --- | --- |
| `GET /v1/availability-exceptions?startDate&endDate` | lista exceções do período |
| `POST /v1/availability-exceptions/extra` | abre disponibilidade extra em data normalmente fechada (`date`, `startTime`, `endTime`) |
| `POST /v1/availability-exceptions/unavailable` | cria indisponibilidade pontual (`date`, `startTime`/`endTime` opcionais para dia inteiro, `reason`) |
| `DELETE /v1/availability-exceptions/:id` | remove |

Exceção já coberta por outra do mesmo tipo na mesma data é recusada com `409 AVAILABILITY_EXCEPTION_DUPLICATE` (`details.available`: horário extra ou fechamento). Indisponibilidade que cobre um atendimento confirmado é recusada com `409 EXCEPTION_APPOINTMENT_CONFLICT`, salvo decisão humana explícita: `confirmConflict: true` no corpo, com `decidedReason` opcional (D-257), gravados na própria exceção junto com quem decidiu. `decidedBy` não é mais um campo do corpo (Goal016): o ator é sempre derivado da sessão autenticada; um corpo antigo que ainda envie `decidedBy` é aceito e o valor é ignorado. A exceção nunca altera atendimento existente.

### Séries de bloqueio e compromisso pessoal

`POST /v1/time-blocks` ganhou `kind` (`BLOCK` — bloqueio operacional, default — ou `PERSONAL` — compromisso pessoal) e `title` opcional. Resposta de bloco ganhou `kind`, `title` e `seriesId` (nulo fora de série).

Desde 2026-10-12 a resposta de bloco também traz `createdAt` (instante ISO em que o bloco foi gravado; nulo só em resposta anterior a este campo) e `series` (nulo fora de série): o resumo da série que a ocorrência segue, com `daysOfWeek` (0 = domingo a 6 = sábado, em ordem), `seriesEndDate` (`AAAA-MM-DD` ou nulo) e `occurrenceCount` (ou nulo). `series` vem preenchida em `GET /v1/time-blocks` e em `PATCH /v1/time-blocks/:id/occurrence`; `POST /v1/time-blocks` cria bloco avulso, sempre com `series: null`. A folha de ações do bloqueio na Agenda usa os dois campos para mostrar "Criado em" e "Repete toda terça". O bloco não guarda quem o criou; a resposta não tem autor.

| Rota | O que faz |
| --- | --- |
| `GET /v1/time-blocks?startDate&endDate` | lista blocos do período, escopado por tenant; a janela é obrigatória. Mesma forma de `POST /v1/time-blocks` |
| `POST /v1/block-series` | cria série (`rule`: `kind`, `title`, `daysOfWeek`, `startTime`, `endTime`, `seriesStartDate`, e **um** entre `seriesEndDate`/`occurrenceCount`); materializa as ocorrências na criação |
| `PATCH /v1/block-series/:id/from-date` | edita a série a partir de `fromDate`: encerra a série atual (ocorrências passadas intocadas) e cria outra com o novo `rule` |
| `DELETE /v1/block-series/:id?fromDate=AAAA-MM-DD` | remove as ocorrências da série de `fromDate` em diante (opcional; sem ela, a partir de hoje); as anteriores e as passadas são preservadas |
| `DELETE /v1/time-blocks/:id/occurrence` | remove uma única ocorrência, sem tocar a série |
| `PATCH /v1/time-blocks/:id/occurrence` | move ou edita uma única ocorrência (`startAt`/`endAt`, e opcionais `kind`, `title` e `reason`; ausente preserva o gravado, D-236), sem tocar a série |

Série sem `seriesEndDate` nem `occurrenceCount` (ou com os dois) é recusada com `400 INVALID_BLOCK_SERIES_TERMINATION` — não existe série infinita. Conflito de qualquer ocorrência com atendimento confirmado é recusado com `409 BLOCK_SERIES_APPOINTMENT_CONFLICT` (lista de ocorrências em conflito), salvo decisão humana: `skipConflicts: true` (pula as ocorrências em conflito) ou `forceOverlap: true` (força a sobreposição, com `forceOverlapReason` opcional, D-257).

Estas rotas exigem sessão de pessoa: a IA nunca cria exceção, bloqueio, compromisso pessoal ou série — não há contrato equivalente do lado dela.

### Série de atendimento

| Rota | O que faz |
| --- | --- |
| `POST /v1/appointments/series/preview` | pré-visualiza `occurrenceCount` ocorrências a partir de `firstDate`/`firstStartTime`, no intervalo (`intervalDays`, ou o padrão do serviço), ajustando cada uma ao horário disponível mais próximo; cria um hold por ocorrência encontrada |
| `POST /v1/appointments/series/confirm` | confirma todas as ocorrências de uma vez, a partir dos `holdId` da pré-visualização (`occurrences: [{ holdId }]`); exige `Idempotency-Key` |

A confirmação roda em uma única transação: se qualquer ocorrência não puder ser confirmada, **nada é criado**. O código depende do motivo: hold vencido, consumido ou liberado responde `409 APPOINTMENT_HOLD_EXPIRED`; horário tomado entre a pré-visualização e a confirmação responde `409 SLOT_UNAVAILABLE` — o hold ainda era válido, quem recusou foi a disponibilidade. Nos dois casos a resposta identifica **qual** ocorrência falhou e oferece alternativas, em `error.details.upstreamDetails`: `occurrenceIndex`, `holdId`, `occurrenceDate` e `alternatives`. Confirmada, cada ocorrência vira um atendimento independente com `seriesId` comum — cancelar, remarcar ou concluir uma não toca as demais.

O número de ocorrências é limitado por um teto configurável (`APPOINTMENT_SERIES_MAX_OCCURRENCES`), validado tanto na pré-visualização quanto na confirmação: acima dele a resposta é `400 APPOINTMENT_SERIES_TOO_LONG`, com o teto vigente em `details.cap`. Repetir a confirmação com a mesma `Idempotency-Key` devolve a série já criada, sem criar nada novo.

## Importação única do Minha Agenda (Goal010)

Substitui a migração bidirecional: um negócio importa do Minha Agenda **uma vez**, sem escrita de volta e sem opção de trocar de fonte pela API pública. Nenhuma rota abaixo aceita `source`/`target`; a origem é sempre a integração Minha Agenda já conectada do negócio (`POST /v1/calendar/integration/connect`), e o negócio/ator vêm sempre da sessão — nenhum corpo aceita `tenantId` ou `userId`.

| Rota | O que faz |
| --- | --- |
| `GET /v1/calendar/imports` (Goal020) | lê o estado da importação do negócio: direito (`right`), sessão viva (`session`, `null` se não houver) e histórico (`history`, `null` até a conclusão); sem efeito, não exige `Idempotency-Key` |
| `POST /v1/calendar/imports` | abre a sessão de importação (`sourceAccountId`, `sourceAccountLabel?`, `replace?`); exige `Idempotency-Key` |
| `POST /v1/calendar/imports/:sessionId/analyze` (Goal061) | inicia a análise: confere sessão, estado e conexão, reivindica o lease gravando `ANALYZING` e responde `202` com `{ sessionId, status, previewVersion }`, sem tocar a origem nesta requisição; exige `Idempotency-Key` |
| `GET /v1/calendar/imports/:sessionId/preview` (Goal061) | lê o preview gravado pela última análise, por categoria, sem reler a origem; sem efeito, não exige `Idempotency-Key` |
| `GET /v1/calendar/imports/:sessionId/categories/:category/items` | lista os itens de uma categoria, paginado (`status?`, `limit`, `offset`) |
| `POST /v1/calendar/imports/:sessionId/categories/:category/selection` (Goal020) | marca/desmarca uma categoria inteira para importar (`selected`); não altera `previewVersion` nem os itens; exige `Idempotency-Key` |
| `POST /v1/calendar/imports/:sessionId/items/:itemId/decision` | decide um item em conflito (`decision`: `INCLUDE`, `EXCLUDE`, `MERGE_WITH_EXISTING`, `CREATE_NEW`, `KEEP_EXISTING`; `targetInternalId` obrigatório nos dois últimos); exige `Idempotency-Key` |
| `POST /v1/calendar/imports/:sessionId/execute` (Goal061) | inicia a execução, no mesmo formato da análise: confere sessão, estado, conexão e `previewVersion`, reivindica o lease gravando `EXECUTING` e responde `202` com `{ sessionId, status, previewVersion }` (`maxItems?` no corpo), sem tocar a origem nesta requisição; exige `Idempotency-Key` |
| `GET /v1/calendar/imports/:sessionId/progress` | progresso lido do banco a cada chamada, por categoria e total, com `interrupted` e `lastError` (Goal061, ver abaixo) |
| `POST /v1/calendar/imports/:sessionId/complete` | conclui a sessão, consumindo o direito único de importação do negócio (`acceptPending?` aceita concluir com itens ainda pendentes); exige `Idempotency-Key` |

Estas rotas são **só humano**: não existe contrato de importação do lado da IA, no mesmo padrão de bloqueio/exceção do Goal009.

### Início assíncrono da análise e da execução (Goal061)

`POST .../analyze` e `POST .../execute` deixaram de esperar a origem: a requisição só confere estado e reivindica o lease, gravando `ANALYZING`/`EXECUTING` na mesma escrita, e responde **`202`** com `{ sessionId, status, previewVersion }` — nunca o preview nem o andamento, que se leem por `GET .../preview` e `GET .../progress`. O trabalho continua no servidor depois da resposta; fechar a tela não cancela nada. Análise e execução se excluem pela linha: com a sessão em `ANALYZING`, iniciar a execução é recusado, e vice-versa; uma segunda tentativa enquanto o lease adverso está vivo responde `409 IMPORT_SESSION_LEASE_HELD`, no mesmo mecanismo de `error.details.upstreamCode` dos demais códigos nomeados desta seção. A mesma `Idempotency-Key` devolve a mesma resposta de início e não dispara um segundo trabalho.

`GET .../preview` lê o preview da versão vigente sem reanalisar; uma sessão que nunca foi analisada (`previewVersion` zero) é recusada com `409 IMPORT_SESSION_PREVIEW_NOT_AVAILABLE`. A resposta não traz `changesSincePreviousVersion` — esse cálculo só existe no instante da análise e não é reconstruível de uma leitura posterior.

`GET .../progress` e o campo `session` de `GET /v1/calendar/imports` ganham, por acréscimo:

- `interrupted`: verdadeiro quando a sessão está em `ANALYZING` ou `EXECUTING` com o lease vencido pelo relógio do **banco**, ou sem lease — nunca decidido por relógio do cliente;
- `lastError`: `{ code }` ou `null`, com `code` em `IMPORT_SOURCE_AUTH_REJECTED | IMPORT_SOURCE_UNAVAILABLE | IMPORT_SOURCE_INVALID_RESPONSE | IMPORT_PREVIEW_STALE | IMPORT_INTERNAL_ERROR`; a mensagem nunca é exposta;
- `failedReasons` por categoria (só em `GET .../progress`): `[{ reasonCode, count }]` dos itens `FAILED` daquela categoria.

Recusas nomeadas das rotas de importação:

| Rota | Código | HTTP | Quando |
| --- | --- | --- | --- |
| `GET /v1/calendar/imports` | — | — | não recusa por estado: negócio sem conexão, sem sessão e sem histórico é resposta válida com `right` indisponível e `session`/`history` em `null`. Fora isso, só as recusas de sessão/CSRF comuns a todo o `/v1` |
| `POST .../analyze`, `POST .../execute` | `IMPORT_SESSION_LEASE_HELD` | 409 | a sessão já está reivindicada por outra passada em curso (`ANALYZING` para iniciar a execução, `EXECUTING` para iniciar a análise, ou a mesma operação já em andamento) |
| `GET .../preview` | `IMPORT_SESSION_PREVIEW_NOT_AVAILABLE` | 409 | a sessão ainda não foi analisada (`previewVersion` zero); não há preview gravado para ler |
| `POST .../categories/:category/selection` | `IMPORT_SESSION_NOT_FOUND` | 404 | não existe sessão com esse id **para o negócio da sessão autenticada** — a mesma resposta de uma sessão de outro negócio, que nunca é distinguida |
| `POST .../categories/:category/selection` | `IMPORT_SESSION_NOT_SELECTABLE` | 409 | a sessão está em estado terminal (`COMPLETED`, `FAILED` ou `SUPERSEDED`) e não admite mais escolha; o estado que recusou vem em `upstreamDetails.status` |
| `POST .../categories/:category/selection` | `IMPORT_SESSION_CATEGORY_NOT_FOUND` | 404 | a categoria é válida no contrato, mas esta sessão ainda não a descobriu — marcar o que a análise não viu escolheria sobre nada |

Como toda recusa de domínio que o BFF repassa do Scheduling, esses códigos chegam ao cliente em `error.details.upstreamCode`, com `error.code: "UPSTREAM_ERROR"` e o status HTTP original preservado — o mesmo mecanismo dos demais códigos nomeados desta seção.

Nenhuma das duas rotas de seleção altera `previewVersion`, item ou `status`: a leitura é pura e a marcação escreve apenas `ImportSessionCategory.selected`, que a execução lê no início de cada passada.

`previewVersion` é obrigatória em `execute` de propósito: executar é executar o preview que o negócio aprovou. Se a origem mudou desde a análise, a versão vigente é outra e o trabalho grava `409 IMPORT_PREVIEW_STALE` como `lastError` — sem o campo, omitir a versão executaria a análise vigente qualquer que fosse ela, e a recusa de preview obsoleto viraria opt-in de quem chama. Agendamento futuro cujo horário já está ocupado por um atendimento da Agenda Avenly não é sobreposto: o item fica em `NEEDS_REVIEW` com `APPOINTMENT_SLOT_TAKEN` e a decisão volta para o negócio.

Uma vez concluída (`POST .../complete`), a sessão é o único registro definitivo do negócio: `POST /v1/calendar/imports` para o mesmo negócio devolve `409 IMPORT_ALREADY_COMPLETED` — não existe uma segunda importação. Decisão já tomada em um item, ou item já resolvido pela execução, recusa uma segunda decisão com `409 IMPORT_ITEM_ALREADY_DECIDED`.

### A base inteira e a agenda existente (Goal062)

**Diretório completo de clientes.** `CUSTOMER` deixou de cobrir só quem aparece vinculado a um agendamento ou bloqueio já lido: quando a origem expõe listagem, a categoria lê o diretório inteiro (`sourceSupported: true`, `limitationCode: null`), com cliente marcado como excluído na origem removido — salvo quando ele ainda está referenciado por um agendamento ou bloqueio, caso em que a referência prevalece. Sem o endpoint, ou com a origem recusando a listagem (404 ou resposta fora do contrato), a categoria recua para a cobertura antiga — só quem está vinculado — com `sourceSupported: false` e `limitationCode: "CUSTOMER_DIRECTORY_LISTING_UNSUPPORTED"`, distinto de `"CUSTOMER_DIRECTORY_UNAVAILABLE"` (a origem nunca teve o endpoint). Credencial recusada ou origem indisponível continuam derrubando o trabalho inteiro, como qualquer outra categoria.

**Preço zero é preço não informado.** Na categoria `SERVICE` e nos itens de agendamento importados, preço `0` da origem nunca vira `priceType: "FIXED"` com `price: 0`: é a mesma pendência de negócio que preço ausente, e os dois resolvem para `priceType: "NOT_INFORMED"`, `price: null`. Na análise, um serviço com preço `0` (e sem outro motivo de revisão já atribuído) recebe `reasonCode: "SERVICE_PRICE_NOT_INFORMED"` — informativo, não bloqueia a importação nem sobrepõe uma correspondência já encontrada.

**Busca por telefone com equivalência de formas.** `GET /v1/customers?phone=` (e a mesma busca usada pela análise da importação para casar cliente já cadastrado) deixou de comparar dígitos por igualdade exata. Um telefone é normalizado para a forma canônica brasileira (`55` + DDD + assinante, celular sempre com o 9º dígito) quando reconhecível, e a busca compara contra o **conjunto de formas equivalentes** desse número — canônica, nacional (sem `55`), com e sem o 9º dígito — para achar cliente cadastrado antes deste Goal em formato diferente. Números não reconhecíveis como brasileiros continuam comparados pela forma normalizada de sempre, sem equivalência.

**A disponibilidade da origem troca a vigente, nunca soma.** A categoria `AVAILABILITY` é uma grade só, formada por `company` e (se houver) `employee:<id>`; os itens dela são decididos juntos: decidir um item (`INCLUDE` ou `EXCLUDE`) decide automaticamente os demais itens da categoria ainda sem decisão nesta sessão, cada um com sua própria linha de decisão. Sem horário ativo no negócio, o item de disponibilidade segue `PENDING` como qualquer outra categoria. Com horário ativo, a análise marca o item `NEEDS_REVIEW` com `reasonCode: "AVAILABILITY_REPLACES_CURRENT"`, e a execução só grava a grade da origem — apagando a vigente inteira na mesma transação — quando algum item do grupo recebeu decisão de **item** `INCLUDE`; `IMPORT_ALL` e decisão de categoria nunca contam. `EXCLUDE` mantém a grade atual intacta. Se a grade da origem se sobrepõe a si mesma (mesma regra de validação de `PATCH /internal/availability-settings`), o item recebe `reasonCode: "AVAILABILITY_SOURCE_OVERLAP"` e ela nunca é gravada, com ou sem decisão. Se um horário ativo surgir no negócio depois da análise sem a troca ter sido confirmada, a execução falha o grupo com `AVAILABILITY_CHANGED_SINCE_ANALYSIS` e pede nova análise.

Para essa decisão, `GET .../categories/:category/items` acrescenta, **só** nos itens de `category: "AVAILABILITY"`, dois campos com a mesma forma de `availabilitySettingsSchema.rules` (sem `id`/`active`):

| Campo | Valores | Significado |
| --- | --- | --- |
| `currentAvailability` | array de `{ dayOfWeek, startTime, endTime }` | grade vigente do negócio no momento da leitura |
| `proposedAvailability` | mesmo formato ou `null` | grade que a análise leu e validou da origem; `null` quando ela não pôde ser gravada (sobreposição, registro fora do contrato) |

Os dois campos estão ausentes em toda outra categoria.

**Correspondência sugerida e valores da origem (Goal136).** `GET .../categories/:category/items` aceita, em qualquer item, mais dois campos **opcionais** — a resposta sem eles continua válida:

| Campo | Valores | Significado |
| --- | --- | --- |
| `candidates` | array de candidato | o que o negócio já tem e a análise sugere casar com o registro da origem; a decisão continua do negócio ([D-005](../../docs/migration/DECISIONS.md)) |
| `proposedService` | `{ durationMinutes, priceType, price }` ou `null` | o que a origem propõe para um serviço, na forma que a execução cria (preço ausente ou `0` já vem como `priceType: "NOT_INFORMED"`, `price: null`); `null` quando a análise não gravou valores |

O candidato de **cliente** é `{ internalId, name }` e nada mais: nunca traz telefone nem outro dado pessoal, e o schema recusa um candidato com campo a mais. O candidato de **serviço** é `{ internalId, name, durationMinutes, priceType, price, active }`. Candidato malformado (campo faltando, `internalId` vazio, `priceType` fora do conjunto) é recusado pelo schema. Nenhuma rota, caminho, método ou corpo de pedido muda.

**Telefone gravado.** `phone` de cliente criado ou editado por `POST /v1/customers`, `PATCH /v1/customers/:id`, pela confirmação de agendamento ou pela importação passa a ser `+` seguido da forma canônica quando o número é brasileiro reconhecido (por exemplo, `+5555999990001`); número não reconhecido continua como digitado, sem espaços nas pontas. Linhas gravadas antes deste Goal não são reescritas: a busca por equivalência é que as encontra. A busca devolve candidatos e nada vincula, funde nem renomeia ([D-005](../../docs/migration/DECISIONS.md)).

**Prova e limite.** Na execução final da rodada 2 do Goal062, `test:bff-integration` (dentro de `validate:integration`) passou com **49** arquivos e **389** testes, inclusive os **3** de `tests/goal062-import.integration.test.ts`, que passam a resposta do Scheduling com `currentAvailability`/`proposedAvailability` pelo schema deste contrato. A contagem de chamadas `this.http.` em `apps/bff/src/clients/` segue **42**. **A conferência humana do §9 do Goal062 não foi feita:** ninguém conferiu contra a conta de teste real da Minha Agenda que `GET /customers` devolve a lista na forma validada, que a contagem de clientes da revisão bate com a da origem, que a troca da grade funciona com a grade real nem que uma mensagem de um número importado encontra a cliente como candidata. Decisão: [D-079](../../docs/migration/DECISIONS.md), `PROPOSED`.

### Conexão da origem: só e-mail e senha (Goal060)

`POST /v1/calendar/integration/connect` aceita só `{ email, password }`, e nada além disso — um corpo no formato anterior a este Goal (`credentials: { basicAuth, username, password }`, `configuration: { baseUrl, employeeId, paymentMethod, ... }`) é recusado com `400 VALIDATION_ERROR`, sem nenhuma chamada ao Scheduling. Endereço da origem e cliente OAuth deixam de vir do corpo — são os do sistema, configuração de ambiente do Scheduling — e o profissional da conta não é mais informado: ele é descoberto por login, e a conta precisa ter exatamente um profissional.

Recusa da conexão, por classe:

| Classe | Código(s) | HTTP |
| --- | --- | --- |
| Credencial da pessoa recusada | `MINHA_AGENDA_AUTH_FAILED` | 422 |
| Conta sem um profissional único | `MINHA_AGENDA_PROFESSIONAL_NOT_FOUND`, `MINHA_AGENDA_MULTIPLE_PROFESSIONALS` | 422 |
| Origem indisponível | `MINHA_AGENDA_TIMEOUT`, `MINHA_AGENDA_UNREACHABLE`, `MINHA_AGENDA_HTTP_ERROR`, `MINHA_AGENDA_INVALID_RESPONSE` | 502 ou 504 |
| Falha nossa | `MINHA_AGENDA_NOT_CONFIGURED`, `MINHA_AGENDA_CLIENT_REJECTED`, `INTEGRATION_CONFIGURATION_INVALID` | 503 ou 500 |

Como toda recusa de domínio que o BFF repassa, o código chega em `error.details.upstreamCode` com `error.code: "UPSTREAM_ERROR"`. Diferente do mecanismo padrão de proxy desta API — que reduz todo `5xx` de origem a `502` (ver "Status honesto do WhatsApp e da IA" e a seção da IA) —, `MINHA_AGENDA_AUTH_FAILED`, `MINHA_AGENDA_NOT_CONFIGURED` e `MINHA_AGENDA_CLIENT_REJECTED` chegam com o **status que o Scheduling escolheu** (422, 503 e 503, respectivamente): é a própria decisão dele sobre a causa, não uma falha de infraestrutura genérica que o BFF precise generalizar. Nenhum código `MINHA_AGENDA_*` sai com `401` ou `403` em nenhuma resposta desta rota — o status HTTP da origem, quando relevante, só aparece dentro de `error.details`, nunca como o status da resposta. Nenhuma mensagem, `details` ou log desta rota carrega e-mail, senha, token ou o corpo cru da resposta da origem.

### A credencial não sobrevive à conclusão da importação (Goal060)

Concluir a importação (`POST /v1/calendar/imports/:sessionId/complete`) apaga, na mesma transação que grava a conclusão, a credencial `MINHA_AGENDA` gravada para o negócio. Depois disso, `GET /v1/calendar` devolve `integration: null`. Uma nova chamada a `POST /v1/calendar/integration/connect` não é recusada por isso: ela guarda a credencial de novo, sem restrição. Quem recusa é `POST /v1/calendar/imports`, com `409 IMPORT_ALREADY_COMPLETED` (ver acima), porque o direito único de importação do negócio já foi consumido, e não porque a credencial não existe mais. `DELETE /v1/calendar/integration` continua existindo e não muda.

## Status honesto do WhatsApp e da IA (Goal014)

`GET /v1/status` é um read model dedicado — não substitui `GET /v1/dashboard`, que continua com seu próprio contrato. Ele existe para o shell mostrar, em qualquer tela, se o número está de fato conectado e se a IA está de fato respondendo, sem inferir a partir de configuração local: `whatsapp.status` só é `CONNECTED` depois de consultar o Evolution nesta própria requisição, e `ai.state` só é `ACTIVE` depois de consultar a IA. Nenhum dos dois é deduzido do que foi salvo — dado salvo é *desejado*, não *efetivo*. Quando o estado lido ao vivo diverge do guardado no vínculo, a rota (e `GET /v1/dashboard`) o grava: é o que mantém o envio manual (`POST /v1/conversations/:id/messages`) de acordo com o que a tela diz, e o envio ainda confere ao vivo antes de recusar com `WHATSAPP_DISCONNECTED`.

```json
{
  "data": {
    "whatsapp": { "status": "CONNECTED", "phoneNumber": "5511999999999", "checkedAt": "2026-09-14T12:00:00.000Z" },
    "ai": { "desiredEnabled": true, "effectiveEnabled": true, "state": "ACTIVE" },
    "accountDeletion": { "status": "NONE", "dueAt": null },
    "degraded": false
  }
}
```

| Campo | Valores | Significado |
| --- | --- | --- |
| `whatsapp.status` | `CONNECTED`, `DISCONNECTED`, `UNKNOWN` | `CONNECTED`/`DISCONNECTED` vêm da verificação real no Evolution, feita nesta requisição, do mesmo jeito que `GET /v1/dashboard` verifica; `UNKNOWN` é quando o Evolution não respondeu **ou quando o vínculo existe mas não pode ser lido** (pendente, divergente ou credencial que não abre) — nunca quando não existe vínculo, que é `DISCONNECTED` (Goal059) |
| `whatsapp.phoneNumber` | telefone em dígitos ou `null` | número em dígitos, sem servidor nem sufixo de aparelho (Goal059), reportado pelo Evolution, ou o último guardado quando ele não informou um novo |
| `whatsapp.checkedAt` | timestamp ISO | instante desta verificação, sempre "agora" — a rota nunca reaproveita uma leitura antiga |
| `ai.desiredEnabled` | booleano | o que o negócio configurou em `PATCH /v1/settings/ai` (`AiSettings.enabled`), local ao BFF |
| `ai.effectiveEnabled` | booleano ou `null` | o que a IA relata como configuração ativa; `null` quando o tenant ainda não foi projetado lá ou quando a IA não respondeu |
| `ai.state` | `ACTIVE`, `OFF`, `PENDING`, `UNKNOWN` | `ACTIVE`: desejado ligado e a IA confirma ligado. `OFF`: desejado desligado — não importa o que a IA relate. `PENDING`: desejado ligado mas a IA relata desligado, `null` ou ainda não foi projetado. `UNKNOWN`: a IA não respondeu a esta requisição |
| `ai.sandboxEnabled` (D-199) | booleano, `null` ou ausente | modo sandbox ligado, da mesma leitura da IA que dá `effectiveEnabled`; `false` quando o tenant nunca foi projetado; `null` quando a IA não respondeu (não afirma nada). Ausente numa resposta anterior ao D-199 vale desligado. É o que a casca usa para o lembrete "Modo sandbox" |
| `accountDeletion.status` (Goal025/WU-03) | `NONE`, `SCHEDULED`, `CANCELLED`, `PURGED` | a mesma linha que `POST`/`DELETE /v1/account/deletion` gravam; `NONE` é o negócio que nunca pediu exclusão |
| `accountDeletion.dueAt` (Goal025/WU-03) | timestamp ISO ou `null` | vencimento do prazo de sete dias, usado pela tela para contar os dias até a purga; `null` exatamente quando `status: "NONE"` |
| `degraded` | booleano | `true` quando o Evolution ou a IA não responderam nesta requisição |

Indisponibilidade de qualquer dependência vira `UNKNOWN` (nunca um valor otimista) e nunca `500`: o erro é registrado e a resposta segue `200` com `degraded: true`. O tenant é sempre o da sessão autenticada, como em `GET /v1/dashboard`; não é possível ler ou influenciar o status de outro negócio.

## Teste real de ativação da IA (Goal019/WU-05)

Três rotas, todas resolvendo o negócio pela sessão autenticada, iguais às demais mutações desta API (`requireTenantContext` + CSRF):

- `GET /v1/activation-test` lê a execução corrente do negócio (viva ou a última terminada). `data: null` significa "nunca testou" — nunca é fabricado progresso, estado ou sucesso para preencher a tela; se a IA não responder, o erro sobe como `UPSTREAM_ERROR` (ver abaixo), nunca vira `null` silencioso.
- `POST /v1/activation-test` inicia o teste. Corpo `{ "tenantPhone": string }` (o número do WhatsApp do negócio, 8 a 20 caracteres). Responde `202` com a execução já persistida — a partir daqui ela roda no servidor, sem depender de tela nenhuma; fechar o navegador não cancela nada.
- `POST /v1/activation-test/restart` reinicia depois de interferência humana: a execução pausada é **descartada**, não marcada como falha. Mesmo corpo e mesma resposta `202` de `POST /v1/activation-test`.

Corpo de `data` nas três rotas (ou `null`, só na leitura sem execução):

| Campo | Valores | Significado |
| --- | --- | --- |
| `id` | string | identificador da execução |
| `state` | `RUNNING`, `PAUSED_BY_HUMAN`, `SUCCEEDED`, `FAILED`, `DISCARDED` | estado corrente da execução |
| `terminal` | booleano | `true` para `SUCCEEDED`, `FAILED` e `DISCARDED`; `false` para `RUNNING` e `PAUSED_BY_HUMAN` — terminal e não terminal nunca são o mesmo valor com interpretações diferentes |
| `startedAt` / `finishedAt` / `pausedAt` | timestamp ISO ou `null` | `finishedAt` só em estado terminal; `pausedAt` só em `PAUSED_BY_HUMAN` |
| `currentStep` / `completedStep` | um dos oito passos do vault (`TEST_NOTICE`, `CLIENT_ASKS_PRICE`, `AI_IDENTIFIES_SERVICE`, `AI_ANSWERS_PRICE`, `CLIENT_ASKS_SLOT`, `AI_CHECKS_AVAILABILITY`, `CLIENT_ACCEPTS_SLOT`, `AI_CONFIRMS_APPOINTMENT`) ou `null` | passo em andamento e último passo concluído |
| `attempts` / `maxAttempts` | inteiro | tentativas já usadas e limite declarado no código (3: a primeira tentativa mais duas repetições) |
| `failedStep` / `failedStepLabel` | um dos oito passos ou `null` / texto em linguagem do negócio ou `null` | passo que falhou; só presentes quando `state: "FAILED"` |
| `failureCode` | string ou `null` | código da falha, só em `FAILED`; conjunto fechado, descrito em "Códigos de falha da execução" abaixo. Nenhuma execução falha **não** ativa a IA, seja qual for o código, e `failedStep` continua nomeando onde ela parou |
| `appointmentId` | string ou `null` | agendamento real criado pelo teste, presente assim que o passo de confirmação é alcançado |
| `cleanupState` | `PENDING`, `CLEAN`, `RESIDUAL` | estado da remoção dos dados de teste — ver abaixo |
| `cleanupAt` | timestamp ISO ou `null` | quando a limpeza rodou; `null` enquanto `cleanupState: "PENDING"` |
| `cleanupResidue` | array, vazio em `PENDING` e em `CLEAN` | o que sobrou da limpeza — ver abaixo |
| `milestones` | array de 6 itens, sempre nesta ordem, sempre os 6 presentes | os seis marcos do vault — ver abaixo |

`milestones` é fechado: progresso que não está nesta lista não existe, e cada item só é `reached: true` quando há fato gravado que o sustenta — nunca por tempo decorrido, animação ou passo corrente.

| Campo do item | Valores | Significado |
| --- | --- | --- |
| `milestone` | `MESSAGE_SENT`, `SERVICE_IDENTIFIED`, `PRICE_INFORMED`, `AVAILABILITY_CHECKED`, `SLOT_SELECTED`, `APPOINTMENT_CONFIRMED` | nome do marco, nesta ordem fixa |
| `reached` | booleano | `true` só quando existe o fato gravado que sustenta o marco |
| `reachedAt` | timestamp ISO ou `null` | `null` exatamente quando `reached: false` |
| `sourceKind` | `MESSAGE`, `SERVICE`, `AVAILABILITY`, `APPOINTMENT` ou `null` | tipo do fato que sustenta o marco; `null` só junto de `reached: false` |
| `sourceId` | string ou `null` | id do fato (mensagem, serviço lido, consulta de disponibilidade ou agendamento criado); mesmo par que `sourceKind` |

### Estado da limpeza e resíduo

A execução remove **exatamente o que ela criou**, pelos IDs que gravou no momento da criação — nunca por busca por telefone, nome, data ou padrão. O que sobrar é relatado, e é por isso que estes campos existem: limpeza parcial apresentada como completa é mentira de tela, e o contrato não permite representá-la.

| `cleanupState` | Significado |
| --- | --- |
| `PENDING` | a limpeza ainda não rodou. **Não** é "limpou e deu certo": em `PENDING` a tela não pode afirmar que nada ficou |
| `CLEAN` | a limpeza rodou e `cleanupResidue` está vazio. Este é o único estado em que a tela pode dizer que os dados de teste saíram |
| `RESIDUAL` | a limpeza rodou e alguma coisa ficou. `cleanupResidue` nomeia o quê, item a item |

Cada item de `cleanupResidue`:

| Campo | Valores | Significado |
| --- | --- | --- |
| `target` | `MESSAGE`, `CONVERSATION`, `CONTACT`, `APPOINTMENT`, `CUSTOMER` | o que ficou. Conjunto fechado: resíduo de alvo fora desta lista não é representável |
| `id` | string | o ID que a execução gravou. É por ele que a tela nomeia o que ficou — não por telefone nem por nome |
| `reason` | `OPERATION_UNAVAILABLE`, `WOULD_TOUCH_OTHER_ROWS`, `REMOVAL_FAILED`, `STILL_VISIBLE` | por que sobrou — ver abaixo |
| `label` | texto | o alvo em linguagem do negócio ("agendamento de teste", "pessoa de teste"), para a tela não traduzir enum por conta própria |
| `explanation` | texto | a razão em linguagem do negócio, já pronta para exibição |

| `reason` | Significado | Como se resolve |
| --- | --- | --- |
| `OPERATION_UNAVAILABLE` | o produto não tem operação de remoção para aquele dado | remoção manual; a tela diz o que ficou em vez de afirmar limpeza completa |
| `WOULD_TOUCH_OTHER_ROWS` | apagar arrastaria junto, por cascade, linha que a execução não criou — a limpeza **recusa** | nada a fazer: manter o dado de teste é menos grave do que remover dado de terceiro |
| `REMOVAL_FAILED` | a remoção foi tentada e não foi concluída, ou a conferência do read model não pôde ser feita | tentar o teste de novo; a limpeza é idempotente e repetir não apaga nada além do já apagado |
| `STILL_VISIBLE` | a remoção foi aceita mas o dado continua visível na leitura | remoção manual |

### Códigos de falha da execução (`failureCode`)

Só aparecem com `state: "FAILED"`, e **nenhum** deles ativa a IA. O código diz o que falhou; `failedStep` e `failedStepLabel` dizem onde. Cada causa tem código próprio de propósito: reaproveitar o código de outra causa manda corrigir o que não está errado.

| Código | Significado | Como se resolve |
| --- | --- | --- |
| `ACTIVATION_TEST_AI_DID_NOT_ACT` | a IA não registrou a ação que o passo exige — consultar o catálogo, consultar a agenda ou criar o agendamento. `failedStep` diz qual | tentar o teste de novo; se repetir, é o atendimento da IA que não está acontecendo. **Não** é problema de catálogo nem de agenda: os dois são verificados antes de a execução começar |
| `ACTIVATION_TEST_AI_DID_NOT_REPLY` | a IA não escreveu resposta nenhuma na conversa de teste | tentar de novo; é o mesmo caso acima visto pela resposta em vez da ferramenta |
| `ACTIVATION_TEST_AI_REPLY_NOT_DELIVERED` | a IA respondeu, mas a resposta não saiu pelo WhatsApp do negócio: a mensagem ficou registrada sem entrega confirmada | conferir a conexão do WhatsApp (`GET /v1/status`) e testar de novo — a IA atendeu, o transporte do negócio é que não confirmou |
| `ACTIVATION_TEST_AI_DID_NOT_CONFIRM_APPOINTMENT` | a IA chamou a ferramenta de agendamento sem confirmar agendamento nenhum: preparar não é confirmar | tentar de novo; a agenda já tinha horário válido quando o teste começou |
| `ACTIVATION_TEST_ABANDONED` | a execução parou de dar sinal de vida (o processo do servidor caiu no meio) e o produto a encerrou como falha na leitura seguinte, em vez de deixar o negócio preso a um `RUNNING` eterno | iniciar o teste de novo; o negócio não fica travado |
| `ACTIVATION_TEST_STEP_FAILED` | o passo falhou sem código próprio — tipicamente transporte ou dependência indisponível depois de esgotadas as tentativas (`attempts` = `maxAttempts`) | tentar de novo |

### Recusas nomeadas de `POST /v1/activation-test` e `POST /v1/activation-test/restart`

Toda recusa tem código próprio e nenhuma vira `500` para o consumidor. `ACTIVATION_TEST_AI_ALREADY_ACTIVE` é recusa própria do BFF, verificada antes de qualquer chamada à IA; as demais são decisão da IA e chegam pelo mecanismo padrão desta API — `error.code: "UPSTREAM_ERROR"` e o código original em `error.details.upstreamCode` (ver "Erros próprios da IA nesta seção" mais abaixo).

| Código | Onde aparece | `error.statusCode` | Significado | Como se resolve |
| --- | --- | --- | --- | --- |
| `ACTIVATION_TEST_AI_ALREADY_ACTIVE` | `error.code` | `409` | a IA já está ativa para o negócio (`AiSettings.enabled`, o desejado gravado pelo BFF); testar não é ferramenta recorrente depois que a IA está no ar | desligar a IA em `PATCH /v1/settings/ai` antes de testar de novo, ou reconectar/trocar o WhatsApp, que volta a exigir teste. Por esta mesma recusa, Configurações › IA só oferece o teste enquanto a IA não está ativa (Goal063) |
| `PLATFORM_NUMBER_NOT_CONFIGURED` | `error.details.upstreamCode` | `502` (a IA falhou com `503`) | a instância oficial da Avenly não está configurada neste ambiente | configuração de ambiente, fora do autoatendimento; a tela diz que o teste não está disponível, sem simular progresso |
| `ACTIVATION_TEST_WHATSAPP_NOT_CONNECTED` | `error.details.upstreamCode` | `409` | não há vínculo de WhatsApp ativo para o negócio | conectar o WhatsApp (`POST /v1/whatsapp/connect`) antes de testar |
| `ACTIVATION_TEST_TENANT_PHONE_UNKNOWN` | `error.details.upstreamCode` | `409` | `tenantPhone` enviado está vazio (depois de normalizado) ou é igual ao número da própria plataforma | enviar o número real do WhatsApp do negócio |
| `ACTIVATION_TEST_NO_ELIGIBLE_SERVICE` | `error.details.upstreamCode` | `409` | o catálogo não tem nenhum serviço apto a agendamento normal | cadastrar ou ativar um serviço (`POST`/`PATCH /v1/services`) |
| `ACTIVATION_TEST_NO_AVAILABILITY` | `error.details.upstreamCode` | `409` | a agenda não oferece nenhum horário para o serviço escolhido pelo sistema | corrigir a disponibilidade em `PATCH /v1/settings/availability` antes de testar |
| `ACTIVATION_TEST_PLATFORM_OFFLINE` | `error.details.upstreamCode` | `409` | o número oficial da Avenly está sem sessão no WhatsApp; nenhuma execução é criada | nada que o negócio possa fazer: a operação da Avenly reconecta o número (`apps/ai-orchestrator/scripts/platform-whatsapp-qr.mjs`) |
| `ACTIVATION_TEST_ALREADY_RUNNING` | `error.details.upstreamCode` | `409` | já existe execução viva (em andamento ou pausada) para o negócio | ler `GET /v1/activation-test`; se estiver pausada, `POST /v1/activation-test/restart` |

`202` é a única resposta de sucesso das duas rotas de escrita: a execução foi persistida e passa a rodar no servidor, sem confirmação de resultado nesta mesma resposta.

## `PATCH /v1/settings/ai` exige prova do teste real (Goal063/WU-01)

Ligar a IA à mão (`enabled: true` na passagem desligada → ligada) passa a exigir a mesma prova válida da autoativação da Home (D-010): uma execução do teste real em `SUCCEEDED` que ainda vale para o WhatsApp de hoje — não superada por troca ou revínculo de canal. Sem essa prova a rota recusa com `409 AI_ACTIVATION_TEST_REQUIRED`, **sem gravar nada** em `AiSettings`, nos quatro casos: nenhuma execução (`data: null` em `GET /v1/activation-test`), execução `FAILED` ou `PAUSED_BY_HUMAN`, execução `SUCCEEDED` já superada por troca de canal, ou a leitura da execução falhando. A checagem roda **depois** da recusa de exclusão agendada e **antes** da recusa de serviço operacional (`409 CONFLICT` sem `details`, inalterada) — nesta ordem: exclusão, prova, serviço.

Ligar com prova válida grava `activatedByRunId` com o id da execução usada, no mesmo campo que a autoativação da Home já preenche — a mesma execução não liga a IA duas vezes, pelo mesmo motivo em qualquer um dos dois caminhos. `enabled: true` com a IA **já** ligada (troca só de `tone`) não exige prova nova e não muda `activatedByRunId`.

Desligar (`enabled: false`, "Pausar") só grava `activatedByRunId` — da execução válida corrente, se houver uma — quando o `enabled` já gravado era `true` (Goal067, review063 observação 2): é a passagem ligada → desligada que é pausa de verdade. Salvar só o estilo com a IA já desligada não grava `activatedByRunId`, mesmo com prova válida disponível — nada aqui era uma pausa, e gravar o id religaria a IA pela reconciliação de ativação (`reconcileAiActivation`) com uma prova que nunca autorizou pausa nenhuma. Uma IA religada à mão volta a desligar sozinha se a execução que a autorizou for superada por troca de canal (`DEACTIVATED_BY_CHANNEL_CHANGE`, inalterado).

**A hora da pausa (Goal117/WU-01).** `GET /v1/settings` e a resposta de `PATCH /v1/settings/ai` trazem `ai.pausedAt`: instante ISO-8601 da última pausa humana, ou `null`. O campo é opcional e anulável no contrato — resposta sem ele continua válida. Persiste em `AiSettings.pausedAt` (coluna anulável, sem default e sem backfill). Só a passagem ligada → desligada de `PATCH /v1/settings/ai` grava o instante; salvar só o estilo com a IA já desligada não o muda. Toda outra escrita que muda `enabled` grava `null`: ligar por `PATCH`, autoativação por teste novo, desligamento por troca de canal e desligamento pela exclusão de conta. `null` também vale para pausas anteriores a este Goal: nenhum instante é inventado.

**Como a IA envia as mensagens (D-208).** `GET /v1/settings` e a resposta de `PATCH /v1/settings/ai` trazem `ai.messageDelivery`: `PARTS` (em várias mensagens curtas, em sequência, com o "digitando…" antes de cada uma — o padrão de todo negócio, inclusive dos que já existiam) ou `SINGLE` (em uma mensagem só). `PATCH /v1/settings/ai` aceita `messageDelivery` opcional: ausente preserva o gravado, valor fora dos dois é `400`. Persiste em `AiSettings.messageDelivery` e é projetado para a IA junto com o estilo; a IA aplica a escolha em toda mensagem que a plataforma compõe para o cliente (resposta da IA, lembrete, confirmação de presença, aviso de alteração, retorno de clientes e o lembrete do retorno). Mensagem digitada pela profissional nunca é dividida. Mudar a escolha registra `settings.ai_updated` com a linha `messageDelivery` (antes → depois). O campo é opcional no contrato: resposta sem ele vale `PARTS`.

**O teste real fora do onboarding (Goal063, U-11).** As rotas `GET/POST /v1/activation-test` e `POST /v1/activation-test/restart` não mudam e nunca olharam o onboarding. O que muda é quem as oferece: além do onboarding, Configurações › IA oferece o mesmo teste **enquanto a IA não está ativa** — sem prova válida e com WhatsApp conectado. Com a IA ativa a tela não mostra entrada para o teste, e o BFF continua recusando com `ACTIVATION_TEST_AI_ALREADY_ACTIVE`. Um teste novo bem-sucedido depois de uma pausa continua ligando a IA pela reconciliação, como antes. O cliente trata `409 AI_ACTIVATION_TEST_REQUIRED` relendo o estado (`GET /v1/settings` e `GET /v1/activation-test`), nunca como erro genérico. O onboarding só é concluído (`POST /v1/onboarding/complete`) pela ação que sai dele, depois da etapa do teste; a regra é do cliente e não muda a rota.

**Limites.** IA ligada antes do Goal063 sem teste continua ligada: não há regra retroativa nem migration. Salvar só o estilo com a IA já ligada nunca é recusado por falta de teste. Que o teste envia e recebe mensagem de verdade não é provado por teste automatizado, porque o número oficial da Avenly não existe no ambiente de migração (D-035); essa conferência humana **não foi feita** pelo Goal063.

## Checklist pós-onboarding da Home (Goal018/WU-10)

`GET /v1/dashboard` acrescenta três booleanos a `scheduling.data.calendar.capabilities`, todos leitura real, nunca configuração local:

| Campo | Significado |
| --- | --- |
| `capabilities.aiActivationReady` | ao menos um serviço operacional (já existia no Scheduling — usado por `PATCH /v1/settings/ai`, ver "Catálogo" acima — e passa a ser devolvido também aqui) |
| `capabilities.hoursConfigured` | fonte escolhida com ao menos uma regra de disponibilidade ativa; sem fonte escolhida é `false` (Goal027). Mesmo predicado de `AVAILABILITY_REQUIRED` em `POST /v1/onboarding/complete` |
| `capabilities.activationTestCompleted` (Goal019) | execução do teste real em `SUCCEEDED` **que ainda vale** para o WhatsApp de hoje. Negócio que nunca testou é `false` — "nunca testou", não "falhou" —, e teste feito contra um número que foi trocado ou revinculado deixa de contar, porque o vault exige teste novo nesse caso. Dependência indisponível também é `false`: "não sei" nunca vira "concluído" |

Os três campos, somados a `whatsapp.status` de `GET /v1/status`, alimentam o checklist de `/inicio` ("Cadastrar um serviço", "Definir horários de atendimento", "Conectar o WhatsApp", "Concluir o teste da IA"): enquanto a IA não estiver efetivamente ativa (`GET /v1/status`.`ai.state` diferente de `ACTIVE`), a Home mostra o que falta, com item concluído marcado.

### Contadores da semana corrente (Goal074/WU-03)

`GET /v1/dashboard` ganha três inteiros não negativos, aditivos, um em cada dependência:

| Campo | Significado |
| --- | --- |
| `ai.data.aiAppointmentsThisWeek` | atendimentos que a IA confirmou desde a segunda-feira 00:00 da semana local do negócio, incluindo os dias já passados dela — mesmo cálculo de `aiAppointmentsToday`, só com a janela maior |
| `ai.data.conversationsTakenOverThisWeek` | conversas **distintas** que passaram de IA para humano desde a mesma segunda-feira 00:00; mais de uma tomada na mesma conversa na semana conta uma vez só |
| `scheduling.data.appointmentsThisWeek` | atendimentos não cancelados da Agenda Avenly na mesma semana local, segunda a domingo, incluindo os dias já passados |

A semana é sempre a semana local corrente do negócio (fuso de `platform.timezone`), segunda a domingo — nunca só "hoje até domingo". Os três contam de novo a cada leitura, sem persistir separado do que já gera `aiAppointmentsToday`/`appointmentsToday`; nenhum dos dois campos diários muda de forma ou de cálculo por causa deste acréscimo.

### Reconciliação desired/effective em `GET /v1/status` (Goal019)

`GET /v1/status` e `GET /v1/dashboard` deixaram de apenas relatar divergência entre o que o negócio pediu (`ai.desiredEnabled`, do BFF) e o que a IA aplicou (`ai.effectiveEnabled`): antes de ler, os dois **tentam convergir**, uma vez por requisição. A reconciliação nunca lança — a leitura continua respondendo `200` mesmo quando ela falha — e nunca entra em laço.

`ai.reconciled` diz o que aconteceu nesta requisição:

| Valor | Significado |
| --- | --- |
| `NOOP` | nada divergia; não havia o que convergir |
| `ACTIVATED` | execução do teste real em `SUCCEEDED` ligou a IA agora. Só sucesso ativa, e sempre pela regra vigente (ao menos um serviço operacional) — sem ela o valor é `NOOP`, não `ACTIVATED` |
| `DEACTIVATED_BY_CHANNEL_CHANGE` | o WhatsApp foi trocado ou revinculado, a execução que autorizou a ativação deixou de valer e a IA foi desligada. "Testado" não sobrevive à troca |
| `CONVERGED` | o desejado já estava gravado e foi reaplicado na IA |
| `FAILED` | havia divergência e a tentativa de convergir não deu certo. O estado lido continua sendo o real, não o pretendido |
| `UNKNOWN` | faltou leitura para decidir; nada foi mudado |

Ativar a partir da **mesma** execução bem-sucedida duas vezes não gera duas ativações nem duas projeções: a execução consumida fica gravada no BFF.

`ai.state: "PENDING"` ganhou apresentação própria na Home e no shell — antes caía sob "IA desligada" (resíduo do [review014](../../docs/migration/reviews/014-review.md)), agora é visualmente distinto tanto de `OFF` quanto de `UNKNOWN`.

## Vínculo WhatsApp: estados ambíguos

`GET /v1/whatsapp` com a Evolution sem sessão aberta (`400`) devolve a linha guardada quando ela não está conectada; com a linha em `CONNECTED`, continua erro. O número pedido no modo código aparece na resposta de `connect`/`reconnect`, mas só é gravado quando a leitura o vê conectado.

`GET /v1/whatsapp` também reprojeta a credencial da instância na IA. É idempotente e não altera o estado do número; existe para que um vínculo criado antes da projeção cifrada se restabeleça sozinho, sem o negócio precisar reconectar o número na mão. Falha nessa projeção é registrada e não impede a leitura de status.

O `phoneNumber` desta rota segue a mesma regra de `GET /v1/status`: sempre em dígitos, sem servidor nem sufixo de aparelho (Goal059).

Quando o vínculo não é inequívoco, todas as rotas de WhatsApp recusam com `409 CONFLICT` antes de qualquer efeito. Há dois estados distintos:

| Estado | O que é | Resolução |
| --- | --- | --- |
| Pendente | linha do próprio usuário autenticado, sem negócio dono, deixada assim pelo backfill; nenhum outro negócio a reivindica | o dono descarta com `DELETE /v1/whatsapp` e conecta o número de novo |
| Divergente | duas linhas concorrentes, ou uma linha cujo dono de negócio e dono de usuário são contas diferentes | fora do autoatendimento: resolver envolveria decidir pelo outro negócio; depende de operação |

`DELETE /v1/whatsapp` é a única rota que trata o estado pendente como resolvível, e apenas para o dono autenticado da linha. No estado pendente a credencial não é abrível — a cifra está ligada ao negócio —, então o logout autenticado no transporte é pulado; a instância remota ainda é removida pela credencial administrativa. No estado divergente a rota recusa como as demais, sem apagar nada.

## Consentimento na conexão e leitura do QR corrente (Goal071/WU-01)

`POST /v1/whatsapp/connect` e `POST /v1/whatsapp/reconnect` exigem `consentAccepted: true` no corpo, no mesmo padrão de `termsAccepted` do cadastro (`z.literal(true)`). Ausente ou diferente de `true`: `400 VALIDATION_ERROR`, antes de qualquer chamada à Evolution e antes de qualquer escrita — nenhuma instância remota ou linha local nasce sem consentimento. O aceite em si não é gravado. O corpo também não leva a resposta da pessoa à pergunta sobre uso pessoal do número: essa resposta fica só na tela e nenhuma rota a recebe.

`GET /v1/whatsapp/contacts?search=&limit=` (validação de 2026-10-11) devolve os contatos sincronizados do aparelho pelo número conectado, para a escolha dos contatos ignorados quando ainda não há conversas na Avenly. Resposta: `{ "available": boolean, "items": [{ "phone": string, "name": string | null }] }`. `available: false` e lista vazia quando o negócio não tem número conectado. Só pessoas: grupos, listas de transmissão, status e IDs internos (`@lid`) ficam de fora, assim como o próprio número do negócio; um número aparece uma vez, com o nome salvo na agenda do aparelho (na falta, o do perfil do WhatsApp). `search` (até 80 caracteres) casa com o nome sem acento nem caixa, ou com 3 ou mais dígitos do telefone; `limit` vai de 1 a 100 (padrão 50); a ordem é alfabética, com quem não tem nome no fim. A lista é lida da Evolution (`GET /user/contacts`) a cada pedido e **nunca é gravada**: só vira dado o contato que a pessoa marcar, pelo `PUT /v1/conversations/ignored-contacts` de sempre. Falha da Evolution chega como erro de upstream; a tela segue com as conversas e o número manual.

`GET /v1/address/postal-code/:postalCode` (D-215) devolve o endereço de um CEP para preencher rua, bairro, cidade e estado. Aceita `00000-000` ou `00000000`; outro formato é `400 VALIDATION_ERROR`. Resposta: `{ "status": "FOUND" | "NOT_FOUND" | "UNAVAILABLE", "address": { "street", "district", "city", "state" } | null }`, sempre `200`: CEP inexistente e serviço fora do ar não são erro de tela, a pessoa digita. O BFF consulta o ViaCEP e, se ele falhar ou passar de 2,5 s, a BrasilAPI; só o CEP sai na consulta e nada é gravado. `POSTAL_CODE_LOOKUP_ENABLED=false` desliga a busca.

`GET /v1/whatsapp/qr` relê o QR pelo que está valendo agora, sobre o vínculo do próprio negócio (`requireTenantContext` + as mesmas recusas `409 CONFLICT` de vínculo pendente ou divergente das demais rotas de WhatsApp). Resposta: `{ "connection": { ... }, "qrcode": string | null }`, nunca com credencial, JID ou nome de instância.

**Marcador de vinculação por QR em curso**, sem migration: a coluna `qrcode` de `WhatsAppInstance` passa a ser o marcador. `connect`/`reconnect` no modo QR a gravam, como já faziam; o modo código a limpa; qualquer leitura que observe o número conectado ou logado (`GET /v1/whatsapp` e `GET /v1/whatsapp/qr`) a limpa.

Sem vinculação por QR em curso (marcador vazio), `GET /v1/whatsapp/qr` recusa com `409 WHATSAPP_QR_NOT_IN_PROGRESS` **antes de qualquer chamada à Evolution** — nem `/instance/status` nem `/instance/qr`. Reler o QR nunca abre uma vinculação que um `connect` com consentimento não abriu.

Com vinculação em curso, a rota lê o status (`getStatus`) **antes** de ler o QR. Com o número conectado ou logado, ela responde a conexão já com o estado conectado (`qrcode: null`), limpa o marcador e não chama `/instance/qr`: no fork, pedir o QR com o cliente já logado pode derrubar a sessão boa. Só com o número nem conectado nem logado a rota chama `getQr`; se a Evolution não tiver QR disponível agora, a resposta é `200` com `qrcode: null`, não erro — cada leitura devolve o QR corrente, sem persistir nada de volta no marcador. É o que acontece por alguns segundos depois de o celular ler o QR: o fork responde `400` em `/instance/status` ou `/instance/qr` enquanto troca de sessão, e esse `400` vira `qrcode: null` com a vinculação mantida (D-214). Quem consome continua lendo; `qrcode: null` não significa expirado.

**Limite declarado:** o fork gira o QR a cada 20 s depois do primeiro e, depois do quinto QR, a próxima leitura abre uma sessão nova nele. O BFF não guarda o início da vinculação, porque isso pediria migration. A janela de renovação é da tela: o painel relê a rota enquanto está aberto e visível, dentro de uma janela de no máximo 5 minutos desde o início da vinculação ali, e o BFF não impõe esse limite.

## Mensagem: estado de entrega

O DTO de mensagem de `GET /v1/conversations/:id/messages`, `POST /v1/conversations/:id/messages` e do `lastMessage` de conversa passou a expor o estado de entrega **por operação**, em dois campos opcionais:

| Campo | Valores | Significado |
| --- | --- | --- |
| `deliveryState` | `PENDING`, `SENT`, `FAILED`, `UNKNOWN`, `null` | estado da tentativa de saída |
| `deliveryDetail` | texto curto ou `null` | motivo, quando o estado não é `SENT` |

**Partes (D-208).** Mensagem da plataforma enviada em várias mensagens curtas traz `parts`: o texto de cada mensagem do WhatsApp, em ordem — o app mostra um balão por parte. `body` continua o texto completo (as partes separadas por linha em branco). `parts` nulo ou ausente: a mensagem saiu inteira, um balão com `body`. O estado de entrega é da mensagem toda: `SENT` só depois da última parte. `buttons` (D-284) são os rótulos dos botões enviados abaixo do texto, ou nulo.

Os campos são opcionais e podem vir `null`: mensagem recebida (`INBOUND`) não tem entrega, e mensagens gravadas antes desta versão ficaram sem estado ou como `UNKNOWN` pelo backfill. Consumidores devem tratar ausência como "sem informação", nunca como sucesso.

`UNKNOWN` é o estado que a plataforma **não pode afirmar**: o envio saiu e o transporte não respondeu a tempo, ou respondeu erro de servidor. A tentativa não é apagada nem reenviada automaticamente — ela muda de estado apenas por reconciliação, quando o transporte devolve o ID externo ou quando chega o recibo `Delivered`/`Read`. Até lá, apresente a mensagem como incerta, não como enviada.

`FAILED` significa que a saída comprovadamente não foi entregue: recusa definitiva do transporte, credencial do canal ainda não projetada, resposta cancelada porque o cliente mandou mensagem nova antes do envio, ou estado do modo sandbox ilegível (`deliveryDetail: "sandbox_state_unavailable"`, D-199: sem saber se o negócio está em teste, nada sai).

Com o modo sandbox ligado (D-199, seção própria abaixo), a saída para quem não está nas exceções fica `SENT` sem ter saído, com `heldBySandbox: true` na mensagem (D-239): o app mostra "Não enviada: modo sandbox ligado". O lembrete retido é dispensado com o motivo `AI_SANDBOX`. A entrega é *at-least-once* com dedupe e reconciliação; a API não promete exactly-once.

`POST /v1/conversations/:id/messages` tem **dois** sucessos, com sentidos distintos, e o BFF repassa o status que a IA respondeu — não colapsa os dois em `201`:

| Status | O que aconteceu | O que ainda não aconteceu |
| --- | --- | --- |
| `201` | a saída foi gravada e o transporte aceitou o despacho | a entrega no WhatsApp — quem diz isso é `deliveryState` |
| `202` | a saída foi gravada e a tentativa está registrada | o despacho não foi confirmado; a mensagem volta com `deliveryState` `FAILED` ou `UNKNOWN` |

Com o WhatsApp do negócio fora do ar a recusa é `409 WHATSAPP_DISCONNECTED`: nada foi enviado nem gravado, e a tela leva a reconectar.

Nos dois casos o corpo é o mesmo envelope com a mensagem criada, e nenhum dos dois significa que o WhatsApp entregou. Um cliente que trate `202` como `201` apresenta como enviada uma tentativa que a plataforma não conseguiu despachar; quem só precisa saber se houve escrita durável pode tratar qualquer `2xx` como sucesso e ler `deliveryState`.

## Mensagem: kind e attachment de mídia, rota de mídia sob demanda (Goal013)

O DTO de mensagem ganhou dois campos **opcionais**, presentes em `GET /v1/conversations/:id/messages`, `POST /v1/conversations/:id/messages` e no `lastMessage` de conversa; mensagem de texto e o estoque anterior a esta versão continuam sem os dois campos, e o consumidor trata a ausência como `TEXT` sem attachment:

| Campo | Valores | Significado |
| --- | --- | --- |
| `kind` | `TEXT`, `AUDIO`, `IMAGE`, `DOCUMENT`, `VIDEO`, `STICKER`, `UNKNOWN` | tipo de conteúdo da mensagem |
| `attachment` | objeto ou ausente | metadados da mídia, só quando `kind` é mídia |

`attachment`, quando presente, traz `kind` (mesma lista, sem `TEXT`/`UNKNOWN`), `mimetype`, `fileName`, `sizeBytes`, `durationSeconds` (só áudio), `tooLarge` (mídia acima do teto de transporte, sem bytes disponíveis), `transcript`/`transcriptStatus`/`transcriptError` (só áudio; ver garantias abaixo) e `mediaAvailable` (booleano: se `GET .../media` tem chance de devolver bytes agora; `false` quando a mídia é `tooLarge`, quando não há como buscá-la — sem URL hospedada nem proto guardado — ou quando o link assinado do WhatsApp guardado no proto já venceu, cerca de 30 dias depois do envio; `true` não garante sucesso, D-175). A URL real da mídia (`mediaUrl` do WhatsApp ou do MinIO) nunca sai no DTO — só a rota de mídia abaixo dá acesso a ela.

O que a transcrição garante: quando `transcriptStatus` é `DONE`, `transcript` é o texto que a IA efetivamente usou como turno do cliente, nunca inventado — falha de reconhecimento grava `FAILED` com `transcriptError`, e ausência de transcrição por política (contato ignorado, sessão pessoal, mídia sem áudio) grava `SKIPPED`. O que ela **não** garante: exatidão do texto (a IA trata como podendo conter erro), disponibilidade contra o WhatsApp além do que a origem permite, nem persistência de bytes — nenhum byte de mídia fica retido pela IA além do processamento do evento.

`GET /v1/conversations/:id/messages/:messageId/media` devolve o **corpo bruto** da mídia (não JSON), com `content-type`, `cache-control: private, max-age=86400` (a mídia de uma mensagem não muda; recusas saem sem esse cabeçalho) e, quando a origem informou, `content-disposition` com o nome do arquivo — proxy fino para a rota interna equivalente da IA, resolvendo o tenant pela sessão autenticada como as demais rotas, sem CSRF por ser leitura. Recusas próprias da IA (mensagem sem attachment, attachment `tooLarge`, mídia indisponível na origem) chegam pelo mesmo envelope de `UPSTREAM_ERROR` com `upstreamCode` das demais rotas desta API, nunca um `500` genérico; o consumidor deve tratar essas recusas como estado de exibição (ex.: "mídia indisponível"), não como falha do próprio BFF.

## Foto de perfil do WhatsApp da cliente

`GET /v1/customers/:id/avatar` e `GET /v1/conversations/:id/avatar` devolvem o **corpo bruto** da miniatura da foto de perfil do WhatsApp (não JSON), com o `content-type` da imagem e `cache-control: private, max-age=86400`. A rota do cliente usa o telefone da própria pessoa; a da conversa usa o contato da conversa e serve para a conversa ainda sem pessoa vinculada (com `customerId`, a tela usa a rota do cliente). Leitura, sem CSRF, tenant pela sessão.

Sem foto é `204` sem corpo, com `cache-control: private, max-age=600`: pessoa sem telefone (dependente), número sem WhatsApp conectado, foto inexistente ou escondida do número da profissional, ou falha na consulta. O consumidor mostra as iniciais; não é erro. Cliente ou conversa de outro negócio segue as recusas normais da rota de detalhe (`404`).

A foto nunca é gravada: o BFF pede o link à Evolution, baixa a imagem só da CDN do WhatsApp (origem fixada em `WHATSAPP_PROFILE_PHOTO_ORIGIN`, padrão `https://pps.whatsapp.net`; link de outra origem é recusado sem requisição) e a guarda apenas em memória (foto por 6 h, "sem foto" por 10 min), com no máximo 3 consultas ao WhatsApp ao mesmo tempo. O link assinado da CDN nunca sai do BFF.

## Conversa: eventos de agenda que a IA fez (Goal070)

`GET /v1/conversations/:id/events` devolve, em ordem cronológica, o que a IA fez na agenda dentro desta conversa — proxy fino para a rota interna equivalente, igual a `GET .../messages`. Cada item é um de três tipos, discriminados por `type`:

| `type` | Campos próprios | Significado |
| --- | --- | --- |
| `HOLD_PLACED` | `date`, `startTime`, `holdExpiresAt` | a IA reservou um horário temporariamente |
| `HOLD_EXPIRED` | `date`, `startTime` | a reserva venceu sem confirmação |
| `APPOINTMENT_CREATED` | `appointmentId`, `date`, `startTime` | a IA confirmou o agendamento |

Todos os itens trazem `id` e `occurredAt` (data/hora ISO do fato). Os eventos são **derivados só do ledger** de chamadas de `create_appointment` que a IA já registra — nunca do texto que o modelo escreveu — e nunca dependem de mensagem, então uma resposta que o modelo tenha formulado de forma imprecisa não muda o que esta rota mostra. Uma reserva **substituída antes de vencer** por uma reserva seguinte nunca vira `HOLD_EXPIRED` — a reserva anterior já foi liberada. Se ela já tiver vencido antes da reserva seguinte, o `HOLD_EXPIRED` aparece do mesmo jeito.

Resolve o negócio pela sessão autenticada, sem CSRF por ser leitura. Recusas próprias da rota interna (conversa de outro negócio ou inexistente) chegam pelo mesmo envelope de `UPSTREAM_ERROR` das demais rotas de conversa.

## Conversa: categoria, sessão e atendimento humano

`GET /v1/conversations` devolve as conversas mais recentes primeiro. `limit` vai de 1 a 500 (padrão 50); "Mostrar mais" pede de novo com um limite maior. Com `category`, quem aguarda a profissional vem sempre, mesmo fora do limite, no fim da lista. `search` ignora acentos e maiúsculas no nome e compara só os dígitos quando a busca parece telefone.

`GET /v1/conversations/:id/messages` devolve as mensagens mais novas em ordem de leitura. `limit` vai de 1 a 500 (padrão 200) e `before` (id de uma mensagem) traz as anteriores a ela; menos itens que `limit` quer dizer que a conversa começa ali.

`GET /v1/conversations` aceita, além de `status`, `search` e `limit`:

| Filtro | Valores | Significado |
| --- | --- | --- |
| `category` | `COMMERCIAL`, `UNCLASSIFIED`, `PERSONAL` | organização da inbox, atributo da sessão vigente |
| `handling` | `AI`, `HUMAN` | estado de atendimento: `HUMAN` é "Você atendendo" |
| `ignored` | `true`, `false` | contato em `Ignorar IA` |
| `customerId` | id de um cliente do Scheduling | só conversas dessa pessoa, dentro do negócio da sessão autenticada (Goal075) |

O DTO de conversa ganhou campos **opcionais**; respostas anteriores a esta versão continuam válidas e o consumidor trata ausência como o padrão seguro (`UNCLASSIFIED`, `AUTOMATIC`, `AI`, não ignorado):

| Campo | Valores | Significado |
| --- | --- | --- |
| `category` | `COMMERCIAL`, `UNCLASSIFIED`, `PERSONAL` | categoria vigente da sessão |
| `categorySource` | `AUTOMATIC`, `MANUAL` | origem da categoria vigente |
| `suggestedCategory` | mesma lista ou `null` | sugestão do agente, gravada com proveniência |
| `handling` | `AI`, `HUMAN` | quem está atendendo agora |
| `ignored`, `ignoredAt` | booleano, data ou `null` | contato ignorado, regra do contato |
| `aiPaused` | booleano | pausa explícita da IA para o contato (`/bot off`, `/ia_pause`) |
| `customerId` | string ou `null` | vínculo do contato com a pessoa do Scheduling (Goal017); `null` quando o contato ainda não está vinculado, ausente no estoque anterior a este campo |
| `categoryScope` | `CONVERSATION`, `CONTACT` ou `null` | de quem é a decisão manual vigente (Goal115): `CONVERSATION` vale só para a sessão aberta, `CONTACT` vale para o contato e atravessa a troca de sessão, `null` é a classificação automática. Opcional: ausente no estoque anterior a este campo |
| `contactCategory` | `COMMERCIAL`, `UNCLASSIFIED`, `PERSONAL` ou `null` | a decisão manual do **contato** (Goal116), lida de `contact.categoryOverride` e independente da categoria vigente na conversa: com "Só esta conversa" o contato em `COMMERCIAL` e a conversa em `PERSONAL` devolvem `category: PERSONAL`, `categoryScope: CONVERSATION` e `contactCategory: COMMERCIAL`. `null` quando o contato não tem decisão. Opcional: ausente no estoque anterior a este campo. Vem na lista, no detalhe e nas respostas de `PUT category` e `PUT ignore` |
| `session` | objeto ou `null` | `id`, `startedAt`, `expiresAt`, `lastContactMessageAt`, `humanHandlingSince` |
| `contentExpiredThrough` | data ISO ou `null` | até quando o conteúdo desta conversa já foi purgado (Goal023); `null` enquanto nada expirou. Só avança, nunca retrocede. É o campo que a interface lê para dizer que mensagens antigas expiraram — não se infere expiração pela ausência de mensagem. A exclusão é assíncrona e irreversível: o conteúdo apagado não volta, nem aumentando o prazo depois |

Marcar como `PERSONAL` ou ignorar o contato encerra a espera aberta (`Aguardando você`) de uma conversa que ninguém assumiu.

Precedência: `ignored` do contato prevalece sobre a sessão; o override manual (`categorySource: MANUAL`) prevalece sobre `suggestedCategory`. Entre os overrides manuais, o da conversa (`categoryScope: CONVERSATION`) prevalece sobre o do contato (`CONTACT`); só o do contato atravessa a troca de sessão. A classificação automática nunca escreve override.

`PUT /v1/conversations/:id/category` recebe `{ "category": "COMMERCIAL" | "UNCLASSIFIED" | "PERSONAL" | null, "scope"?: "CONVERSATION" | "CONTACT" }`. `scope` é opcional: ausente vale `CONTACT`, o comportamento anterior, e o corpo repassado à IA é o mesmo de antes; `CONVERSATION` grava só na sessão aberta e não toca o contato; `CONTACT` grava no contato e limpa a decisão da sessão aberta. Um `scope` fora dessa lista é recusado com `400` antes de chamar a IA. `category: null` com `CONTACT` limpa as duas decisões e devolve a conversa à classificação automática; com `CONVERSATION` limpa só a da sessão. `PUT /v1/conversations/:id/ignore` recebe `{ "ignored": true | false, "origin"?: "ONBOARDING" | "CONVERSATION" }` (`origin`, Goal139: onde a marcação foi feita; ausente vale `CONVERSATION`, o comportamento anterior, e o corpo repassado à IA é o mesmo de antes; um valor fora dessa lista é recusado com `400` antes de chamar a IA; com `ignored: false` é aceito e não grava nada). O chat não manda `origin`. As duas respondem com o DTO de conversa completo.

Como as demais mutações, ambas resolvem o negócio pela sessão autenticada e exigem CSRF quando a credencial é o cookie. Nenhuma delas aceita `tenantId` por header, body ou query.

### Contato ignorado por telefone, sem conversa ainda (Goal019/WU-07)

`PUT /v1/conversations/ignored-contacts` marca (ou desmarca) um contato como ignorado a partir de um número informado manualmente, sem exigir uma conversa já existente — a etapa opcional do onboarding entre conectar o WhatsApp e testar (vault `02-Ativacao-e-Teste-do-WhatsApp.md` §"Contatos ignorados"). Corpo `{ "phone": string, "ignored": boolean, "displayName"?: string, "origin"?: "ONBOARDING" | "SETTINGS" }` (8 a 20 caracteres antes de normalizar). O número brasileiro vale com ou sem o 55 e com ou sem o nono dígito: a marca vai para o contato que já conversa, e quem ainda não escreveu a recebe na primeira mensagem. `displayName` é o nome de quem foi escolhido na lista do aparelho e nunca troca um nome já gravado. `origin` (Goal139) é opcional: ausente vale `ONBOARDING`, o comportamento anterior, e o corpo repassado à IA é o mesmo de antes; fora dessa lista dá `400` antes de chamar a IA; com `ignored: false` é aceito e não grava nada. O telefone chega à IA como dígitos (mesma normalização de `tenantPhone` no teste real); o contato é **criado** quando ainda não existe, pela mesma chave `(tenantId, channelId, externalContactId)` usada pelo canal conectado.

Resposta: `{ "contactId": string, "externalContactId": string, "ignored": boolean, "ignoredAt": string | null }`. A origem gravada no contato (`ignoredSource: "onboarding"`) é distinta da marcação feita a partir de uma conversa existente (`"panel"`, via `PUT /v1/conversations/:id/ignore`) — mesma regra do contato, mesmo caminho de recusa da IA (contato ignorado nunca recebe resposta automática), origem apenas para auditoria.

Resolve o negócio pela sessão autenticada e exige CSRF, como as demais mutações. Sem vínculo de WhatsApp ativo para o negócio, a recusa chega como `UPSTREAM_ERROR` com `error.details.upstreamCode: "CHANNEL_CONNECTION_NOT_FOUND"` (`404`) — não há canal para a chave do contato.

### Lista dos contatos ignorados, com a origem de cada marcação (Goal139)

`GET /v1/conversations/ignored-contacts` lista os contatos com `ignored: true` do **canal ativo** do negócio — o mesmo canal em que `PUT /v1/conversations/ignored-contacts` grava —, inclusive os marcados por telefone que ainda não têm conversa (`GET /v1/conversations?ignored=true` lista conversas, não contatos). Consulta opcional `limit` (1 a 200, padrão 100) e `offset` (≥ 0, padrão 0). Ordem: `ignoredAt` crescente, nulos por último, e `contactId` como desempate. Exige escopo de leitura de conversas; resolve o negócio pela sessão autenticada, sem tenant por header, body ou query. A rota estática convive com `GET /v1/conversations/:id`, que continua lendo a conversa.

Resposta: `{ "items": [{ "contactId": string, "externalContactId": string, "displayName": string | null, "ignoredAt": string | null, "origin": "ONBOARDING" | "CONVERSATION" | "SETTINGS" | null }], "total": number }`. `total` é o número de contatos ignorados do canal ativo, não o tamanho da página. `externalContactId` é o telefone normalizado (dígitos). `origin` é `null` quando o valor gravado antes do Goal139 não é um dos três conhecidos; a leitura não reescreve nada gravado. Sem vínculo de WhatsApp ativo, a recusa chega como `UPSTREAM_ERROR` com `error.details.upstreamCode: "CHANNEL_CONNECTION_NOT_FOUND"` (`404`).

Em `PUT /v1/conversations/ignored-contacts` com `ignored: false` ("Remover"), a IA, além de limpar o contato, marca como "só esta conversa" `PERSONAL` cada sessão **aberta e não expirada** das conversas dele: a conversa aberta continua fora da IA, e a próxima sessão segue a classificação de sempre. `PUT /v1/conversations/:id/ignore` não tem essa regra.

## Conversas não lidas (D-195)

`unreadCount` do DTO de conversa deixou de ser zero fixo: é o número de mensagens do cliente (`INBOUND`) que chegaram depois da marca de leitura da conversa e antes de qualquer resposta da profissional (`OUTBOUND` com `source: OWNER`, enviada pelo app ou pelo próprio WhatsApp). Resposta da IA não conta como vista. Conversa que nunca foi aberta conta todas as mensagens do cliente; as que já existiam quando a coluna nasceu foram marcadas como lidas. Vem na lista, no detalhe, em `POST /:id/read` e nas respostas de `takeover`, `release`, `resolve`, `PUT category` e `PUT ignore`; o painel do Início (`conversationsNeedingAttention`) não calcula e segue com zero.

`GET /v1/conversations/unread-summary` é a leitura barata que a casca faz por polling (15 s): `{ "unreadConversations": number, "recent": [{ "conversationId", "messageId", "customerName": string | null, "externalContactId", "customerId": string | null, "kind": "TEXT" | "AUDIO" | "IMAGE" | "DOCUMENT" | "VIDEO" | "STICKER" | "UNKNOWN", "preview": string, "createdAt" }] }`. `unreadConversations` conta conversas, não mensagens. `recent` traz a última mensagem não lida de cada uma das até 5 conversas mais recentes, a mais nova primeiro; `preview` é a primeira linha com texto, até 140 caracteres, e vem vazia em mídia sem legenda. Contato em `Ignorar IA` e conversa cuja sessão vigente é `Pessoal` ficam de fora do resumo (a linha da conversa continua com o próprio `unreadCount`). Rota estática: convive com `GET /v1/conversations/:id`.

`POST /v1/conversations/:id/read` marca a conversa como vista. Corpo opcional `{ "readThrough"?: string }`, o instante ISO da mensagem mais nova que a tela mostrou; ausente vale agora, e um instante no futuro é limitado a agora. A marca só avança e não muda `updatedAt` (ler não reordena a lista nem registra atividade). `readThrough` que não é instante ISO dá `400` antes de chamar a IA; conversa de outro negócio dá `UPSTREAM_ERROR` com `upstreamCode: "CONVERSATION_NOT_FOUND"`. Responde com o DTO de conversa, já com o `unreadCount` recalculado. Exige CSRF quando a credencial é o cookie, como as demais mutações.

## Envio manual assume a conversa

`POST /v1/conversations/:id/messages` **deixou de exigir takeover prévio**: enviar assume. Antes desta versão a rota respondia `409 HUMAN_HANDOFF_REQUIRED` quando a conversa não estava em handoff, e a profissional precisava clicar em assumir antes de escrever — enquanto isso, a resposta automática em curso continuava valendo.

Agora o controle humano é gravado antes do transporte e a saída automática ainda não enviada é cancelada. O mesmo vale para a mensagem manual enviada pelo próprio WhatsApp conectado. Abrir ou ler a conversa (`GET`) não muda estado nenhum.

`POST /v1/conversations/:id/release` é o `Retomar IA`: devolve a conversa à IA e faz o próximo turno reavaliar o contexto atual em vez de continuar do ponto anterior. Dentro de uma sessão viva não existe retomada automática por relógio — a IA só volta por essa rota ou em uma sessão nova, aberta após a expiração por inatividade do contato (~24 h), e nunca para contato ignorado. Nenhuma mensagem automática anuncia a troca entre IA e humano.

## Conhecimento, memória do cliente, resumo e sugestões (Goal012)

Todas as rotas desta seção resolvem o negócio pela sessão autenticada e exigem CSRF na mutação, como as demais. Nenhuma aceita `tenantId` por header, body ou query. São proxies finos para as rotas internas equivalentes da IA (`/internal/knowledge/...`, `/internal/customers/:id/memory...`, `/internal/customers/:id/summary`, `/internal/conversations/:id/suggestions`); o BFF valida entrada e repassa o DTO exatamente como a IA devolve.

### Conhecimento do negócio, versionado

`type` de `KnowledgeDocument` é um de `FAQ`, `GUIDANCE` (orientação), `CARE` (cuidado), `PROCEDURE`, `BUSINESS_INFO` ou `TEXT_POLICY`. `GET /v1/knowledge/documents` lista os documentos `ACTIVE` do negócio (filtráveis por `type`, `serviceId` e `status`); `POST` cria a primeira versão; `PUT /v1/knowledge/documents/:id` edita a versão vigente — cada edição gera uma **versão nova** e inativa a anterior na mesma transação do lado da IA, nunca apaga; `DELETE` desativa (`INACTIVE`), nunca remove a linha. `serviceId` liga o documento a um serviço do catálogo por ID, sem FK entre bancos; ausente, o documento é geral.

Existe exatamente um documento `BUSINESS_INFO` por negócio para o campo livre "Outras informações importantes", com `source` fixa — só `PUT /v1/knowledge/other-info` grava nele. `POST`/`PUT /v1/knowledge/documents` recusam `type: "BUSINESS_INFO"` com `409` (repassado da IA, `upstreamCode: "KNOWLEDGE_BUSINESS_INFO_RESERVED"`). `GET /v1/knowledge/other-info` lê o texto vigente; resposta `{ "content": string }`, vazio (`""`) quando o negócio nunca salvou nada — não é erro. `PUT /v1/knowledge/other-info` com `content` vazio apaga o texto (desativa o documento) e devolve o documento desativado, ou `null` se não havia nenhum. `GET /v1/knowledge/documents/:id` devolve também `content`, o texto da versão; a lista não. Título até 200 caracteres e texto até 6.000 (`400 VALIDATION_ERROR` acima disso).

Cada documento carrega um ou mais `chunks` (`content` + `metadata` livre), reindexados a cada versão nova. Se o provider de embedding falhar, nada muda no banco da IA e a resposta chega como erro de infraestrutura próprio (`502`, `error.details.upstreamCode: "KNOWLEDGE_INDEX_UNAVAILABLE"`) — nunca um documento ativo sem chunks, nunca um `500` genérico.

Precedência na recuperação usada pela IA (não é uma rota, é contrato de produto): regra de serviço em foco > FAQ geral > dados estruturados > campo livre; documento de outro serviço nunca entra no contexto de um serviço diferente.

### Memória do cliente: origem, permissão e idade

`CustomerMemory` é por `(tenantId, customerId)` da pessoa do Scheduling. Cada item tem `kind` (`PREFERRED_PERIOD`, `PREFERRED_DAY`, `RECURRING_SERVICE`, `OBSERVATION`), `value`, `origin` (`CUSTOMER_STATED`, `AI_INFERRED`, `PROFESSIONAL`), `aiAllowed` (permissão explícita de uso pela IA), `confidence` (só quando inferida), `sourceConversationId`/`sourceMessageIds`, `observedAt`, `lastReinforcedAt`, `supersededById` e `removedAt`/`removedBy`.

`GET /v1/customers/:id/memory` lista o que está vigente (nem removido, nem substituído). `POST` cria com origem sempre `PROFESSIONAL` — a rota não aceita origem no corpo, para o painel não conseguir se passar por "informado pela cliente" — e permissão **nasce negada** por padrão, como as notas do cadastro (`aiAllowed: false` a menos que declarado). `PATCH /v1/customers/:id/memory/:memoryId` só altera `aiAllowed`. `DELETE` remove qualquer item, inclusive memória inferida pela IA — é o ponto do controle existir.

Memória inferida pela IA (`AI_INFERRED`) nasce fora desta rota, a partir de turnos que a própria IA processou; uma inferência nova que contradiz a anterior do mesmo tipo **substitui** (`supersededById`), sem apagar. Só memória com `aiAllowed: true` entra no prompt da IA; item mais antigo que o limite de validade do produto entra marcado como antigo, de menor peso.

### Resumo do cliente

`POST /v1/customers/:id/summary` gera, sob demanda e pelo modelo, um resumo textual **exclusivamente** a partir de material autorizado: memória permitida (`aiAllowed: true`), notas e tags autorizadas do Scheduling (`aiAuthorized: true`) e próximos atendimentos. A resposta traz `summary`, `promptVersion`, `aiRunId` (auditoria, `kind = SUMMARY`, sempre presente) e `sources` (contagem do que foi efetivamente usado: `memory`, `notes`, `tags`, `upcomingAppointments`). O resumo **não é persistido** como memória, nota nem cadastro — a única escrita do lado da IA é o `AiRun` de auditoria.

Resumo sem auditoria não é gerado: sem pessoa vinculada a um contato a IA recusa com `CUSTOMER_NOT_LINKED` (404) e, quando não há conversa onde ancorar o `AiRun`, com `SUMMARY_NOT_AUDITABLE` (409) — em nenhum dos dois casos o modelo chega a ser chamado.

### Sugestões de resposta no atendimento humano

`POST /v1/conversations/:id/suggestions` devolve até três sugestões de resposta para a profissional editar e, se quiser, enviar pelo caminho humano já existente (`POST /v1/conversations/:id/messages`, inalterado) — a rota de sugestão nunca envia nada sozinha. A resposta traz `conversationId`, `suggestions` (array de texto, até três itens), `aiRunId` (auditoria, `kind = SUGGESTION`) e `promptVersion` (versão efetiva do prompt de sugestão); os quatro campos são obrigatórios e vêm da IA sem reescrita.

A geração usa um binding **somente leitura** de tools: nenhuma tool com efeito é oferecida ao modelo, nenhum hold é criado, nenhum rascunho é gravado, nenhuma `Message` nem linha de outbox nasce. Recusas próprias e verificáveis da IA chegam como qualquer outro erro próprio dela (ver abaixo), nunca como sugestão vazia silenciosa, com `upstreamCode` sendo um de:

| `upstreamCode` | Significado |
| --- | --- |
| `CONTACT_IGNORED` | contato em `Ignorar IA` |
| `SESSION_PERSONAL` | sessão vigente é `PERSONAL` |
| `HUMAN_HANDLING_REQUIRED` | conversa sem atendimento humano vigente |
| `AI_DISABLED` | IA desligada para o negócio |
| `NO_TEXTUAL_MESSAGE` | última mensagem do cliente não é textual |

A ordem de avaliação é a da tabela: regra do contato antes de regra de sessão, privacidade antes de precondição de atendimento, atendimento antes de configuração do negócio, configuração do negócio antes do conteúdo textual da mensagem.

### Erros próprios da IA nesta seção

O BFF não reescreve o código de erro da IA como algo genérico: a resposta chega com `error.code: "UPSTREAM_ERROR"`, `error.statusCode` igual ao devolvido pela IA (ou `502` quando ela falhou com `5xx`) e o código original da IA em `error.details.upstreamCode` — o mesmo mecanismo já usado por todo proxy do BFF para a IA e o Scheduling. Nenhuma rota desta seção degrada uma recusa de negócio da IA para `500` genérico.

## Lembretes, confirmação de presença e notificação de alteração (Goal021, WU-009, G-27)

### Configuração de lembrete

Duas rotas novas, proxy fino para `GET`/`PATCH /internal/reminder-settings` do Scheduling, no mesmo padrão de `PATCH /v1/settings/availability`: resolvem o negócio pela sessão autenticada (`requireTenantContext`), a leitura não exige CSRF e a escrita exige — sem sessão, `401 UNAUTHORIZED`; mutação sem CSRF, `403 CSRF_TOKEN_REJECTED`/`403 CSRF_ORIGIN_REJECTED`, antes de qualquer chamada ao Scheduling.

Desde 2026-12-25 o `PATCH` vale também para os atendimentos futuros já marcados: na mesma transação, os lembretes pendentes mudam de horário, a posição nova é criada e a retirada é dispensada (`REMINDER_CONFIGURATION_CHANGED`); o que já saiu não volta. Dois lembretes com a mesma antecedência são `400` com `upstreamCode: DUPLICATE_REMINDER_LEAD_MINUTES`.

| Rota | O que faz |
| --- | --- |
| `GET /v1/settings/reminders` | lê a configuração de lembrete e confirmação de presença do negócio |
| `PATCH /v1/settings/reminders` | grava a configuração inteira |

Corpo/resposta:

```json
{
  "configured": true,
  "confirmationEnabled": false,
  "pricePolicy": "NEVER",
  "messageExample": null,
  "rules": [{ "slot": "FIRST", "leadMinutes": 1440 }]
}
```

| Campo | Valores | Significado |
| --- | --- | --- |
| `configured` | booleano, só leitura | `false` quando o negócio nunca gravou a configuração — a resposta traz o default do produto (um lembrete a 24h, `FIRST`); `true` sempre que já gravou, mesmo com `rules: []` |
| `confirmationEnabled` | booleano | confirmação de presença separada da conclusão (G-27); ausente na escrita grava `false` |
| `pricePolicy` | `NEVER`, `WHEN_FIXED` | quando o lembrete menciona o preço do atendimento; ausente na escrita grava `NEVER` |
| `messageExample` | texto até 600 caracteres, ou `null` | mensagem de exemplo escrita pela profissional (D-197): referência de tom do lembrete, com `{nome}`, `{servico}`, `{data}` e `{hora}` no lugar dos dados. `null` é o padrão pelo estilo da IA. Na escrita, ausente **mantém** o texto gravado e `null` ou texto vazio volta ao padrão; resposta de um Scheduling anterior ao campo vale como `null` |
| `rules` | array de até dois itens, `{ slot: "FIRST" \| "SECOND", leadMinutes: inteiro positivo até 43200 }` | posição e antecedência (minutos) de cada lembrete; **obrigatório** em `PATCH`, mesmo vazio — `rules: []` é a escolha explícita de desligar os lembretes, distinta de nunca ter configurado |

`PATCH` recusa `messageExample` com mais de 600 caracteres, com campo fora dos quatro conhecidos (ex.: `{valor}`) ou com data, horário ou valor escritos à mão (`19/10`, `15h30`, `15:30`, `R$ 150`) com `400 VALIDATION_ERROR` — a regra é `reminderMessageExampleIssue` do contrato, a mesma da tela. O exemplo nunca é fonte de fato: o lembrete troca os campos pelos dados do agendamento, inclui a frase padrão com serviço, data e horário quando o exemplo não traz `{servico}`, `{data}` e `{hora}`, põe o valor só pela `pricePolicy` e a pergunta de confirmação no fim quando `confirmationEnabled`; o aviso de alteração não usa o exemplo.

`PATCH` recusa mais de dois itens, posição repetida ou antecedência fora do intervalo com `400 VALIDATION_ERROR`, sem gravar nada e sem chamar o Scheduling — a mesma validação que a constraint SQL `ReminderRule_leadMinutes_check` espelha do lado de lá. Esta é a única leitura/escrita de configuração de lembrete no contrato público; não existe equivalente do lado da IA — quem configura é sempre humano, no mesmo padrão de disponibilidade e oferta (Goal009).

## Prazo de retenção configurável (Goal023, WU-01, G-29)

Duas rotas sob `requireTenantContext`; `tenantId` vem sempre da sessão, nunca do corpo. A **existência da linha** não é a escolha: sem linha gravada, o negócio vale Comercial 90 dias / Pessoal 30 dias, o default do produto.

| Rota | O que faz |
| --- | --- |
| `GET /v1/settings/retention` | lê o prazo de retenção corrente do negócio |
| `PATCH /v1/settings/retention` | grava uma ou as duas categorias |

Corpo do `PATCH` (ambos os campos opcionais, mas ao menos um é obrigatório):

```json
{
  "commercialRetentionDays": 180,
  "personalRetentionDays": 30,
  "confirmReduction": false
}
```

Resposta de ambas as rotas:

```json
{
  "commercialRetentionDays": 90,
  "personalRetentionDays": 30,
  "retentionDaysOptions": [30, 90, 180, 365],
  "unclassifiedRetentionFollows": "COMMERCIAL",
  "lastSweepCompletedAt": "2026-09-14T03:10:22.481Z",
  "appliesFrom": "NEXT_SWEEP"
}
```

| Campo | Valores | Significado |
| --- | --- | --- |
| `commercialRetentionDays` | `30`, `90`, `180` ou `365` | prazo do conteúdo comercial; fora da allowlist é `400 VALIDATION_ERROR`, sem gravar nada |
| `personalRetentionDays` | `30`, `90`, `180` ou `365` | prazo do conteúdo pessoal; mesma allowlist |
| `retentionDaysOptions` | `[30, 90, 180, 365]`, só leitura | a allowlist **do servidor**; o cliente lê as opções daqui em vez de declarar a própria lista |
| `unclassifiedRetentionFollows` | `"COMMERCIAL"`, só leitura | invariante, não estado: conteúdo de sessão não classificada não tem prazo nem opção próprios e **segue o prazo Comercial** — expira junto com `commercialRetentionDays` |
| `lastSweepCompletedAt` | ISO-8601 ou `null`, só leitura | instante da última varredura **concluída** deste negócio (todas as fontes de pé); `null` enquanto nenhuma concluiu. Uma passada que degradou terminou, mas não concluiu, e não avança este campo |
| `confirmReduction` | booleano, só na escrita | exigido quando o `PATCH` **reduz** qualquer uma das duas categorias; aumentar nunca exige |
| `appliesFrom` | `"NEXT_SWEEP"`, só leitura | uma redução aceita só passa a valer na próxima varredura de purga — esta rota nunca apaga dado |

Reduzir uma categoria (ou as duas) sem `confirmReduction: true` é recusado com `409 RETENTION_REDUCTION_REQUIRES_CONFIRMATION`, sem gravar nada; `error.details.reductions` lista cada categoria reduzida com `from`/`to`. Não existe categoria, coluna, parâmetro, opção nem default próprios para conteúdo "não classificado" — só Comercial e Pessoal são configuráveis, e o grupo Não classificadas segue o prazo Comercial (`unclassifiedRetentionFollows`). Por isso reduzir Comercial também encurta esse grupo, e `error.details.reductions` continua listando só categorias configuráveis.

O `PATCH` devolve a mesma forma do `GET`, inclusive `lastSweepCompletedAt`: gravar prazo não varre, e a resposta não pode sugerir que varreu.

**O que estas rotas não configuram.** Três prazos são **técnicos** e não aparecem aqui nem na interface, porque não são conteúdo de conversa e sim rastro de transporte e execução: o inbox durável da IA (`INBOX_RETENTION_DAYS`, default 180 dias), o conteúdo das intenções de lembrete (`RETENTION_INTENT_CONTENT_DAYS`, default 90 dias) e o outbox do transporte em Go (`WEBHOOK_OUTBOX_RETENTION_HOURS`, default 30 dias). Todos vêm de variável de ambiente, e nenhum deles muda quando o negócio muda o prazo das categorias.

## Preferência de visualização da agenda (Goal073/WU-03)

Duas rotas sob `requireTenantContext`, só do BFF: a Agenda Avenly não tem noção de "vista", então não existe rota interna correspondente no Scheduling — a preferência é gravada e lida só aqui. A **ausência da linha** é o default do produto: nada oculto, sem vista inicial escolhida, nunca gravada só pela leitura.

| Rota | O que faz |
| --- | --- |
| `GET /v1/settings/agenda-view` | lê a preferência de visualização do negócio |
| `PATCH /v1/settings/agenda-view` | grava um ou os dois campos |

Corpo/resposta:

```json
{
  "hiddenWeekdays": [0, 6],
  "initialView": "WEEK"
}
```

| Campo | Valores | Significado |
| --- | --- | --- |
| `hiddenWeekdays` | array de até seis inteiros `0`-`6` (domingo a sábado), sem repetido | dias da semana ocultos na grade da agenda; ausente na escrita preserva o valor já gravado (ou `[]`, sem linha) |
| `initialView` | `DAY`, `WEEK`, `MONTH` ou `null` | vista com que a Agenda abre; ausente na escrita preserva o valor já gravado, `null` explícito limpa a escolha |

`PATCH` recusa com `400 VALIDATION_ERROR`, sem gravar nada: sete dias ocultos (ocultaria a semana inteira), dia repetido ou dia fora de `0`-`6`. Sem sessão, `401 UNAUTHORIZED`. `tenantId` vem sempre da sessão; esta rota nunca lê nem grava a preferência de outro negócio.

## Aparência da conta (D-181)

Duas rotas sob `requireAuth`, só do BFF: a cor de destaque e o modo claro/escuro são **da pessoa**, não do negócio. A escolha vale em qualquer aparelho em que ela entrar e não precisa de negócio configurado (vale também durante o onboarding). A **ausência da linha** é o padrão do produto, `VERDE` e `LIGHT`, nunca gravado só pela leitura. Não entra no registro de atividade: é preferência de quem usa, não configuração do negócio.

| Rota | O que faz |
| --- | --- |
| `GET /v1/settings/appearance` | lê a aparência da pessoa da sessão |
| `PATCH /v1/settings/appearance` | grava um ou os dois campos |

Corpo/resposta:

```json
{
  "accent": "CHAMPANHE",
  "mode": "DARK"
}
```

| Campo | Valores | Significado |
| --- | --- | --- |
| `accent` | `VERDE`, `ROSE`, `CHAMPANHE`, `AZUL`, `LAVANDA`, `TERRACOTA` | cor de destaque da interface; ausente na escrita preserva o valor gravado |
| `mode` | `LIGHT`, `DARK`, `SYSTEM` | claro, escuro ou seguir o aparelho; ausente na escrita preserva o valor gravado |

`PATCH` recusa com `400 VALIDATION_ERROR`, sem gravar nada, valor fora da lista ou campo desconhecido. Sem sessão, `401 UNAUTHORIZED`. `userId` vem sempre da sessão. O frontend guarda uma cópia local só para pintar a primeira tela sem piscar; a fonte é esta rota.

### Estado de envio de um agendamento

`GET /v1/appointments/:id/notifications` devolve as intenções de envio ao cliente **daquele** compromisso — os lembretes desta ocorrência e o aviso de alteração —, em ordem de vencimento (`dueAt`, desempatado por `id`). É uma pergunta diferente da que `GET /v1/settings/reminders` responde: a configuração diz com quanta antecedência o lembrete sairia; só esta rota diz o que aconteceu com o lembrete **deste** agendamento.

| Campo | Valores |
| --- | --- |
| `kind` | `REMINDER`, `CHANGE_NOTICE` |
| `slot` | `FIRST`, `SECOND` (lembrete) ou `CHANGE_NOTICE` (aviso) |
| `appointmentVersion` | versão notificável do compromisso para a qual a intenção nasceu |
| `state` | `PENDING`, `CLAIMED` (não saiu), `SENT`, `FAILED` (pode ter saído), `DISMISSED`, `CANCELLED` (não devia sair) |
| `reason` | vocabulário fechado, obrigatório em `FAILED`/`DISMISSED`/`CANCELLED` e `null` nos demais |
| `dueAt`, `sentAt`, `settledAt` | quando vence, quando saiu e quando foi liquidada |

`reason` assume `LEAD_ALREADY_PASSED`, `APPOINTMENT_VERSION_SUPERSEDED`, `APPOINTMENT_NOT_CONFIRMED`, `APPOINTMENT_CANCELLED`, `APPOINTMENT_ALREADY_STARTED`, `REMINDER_CONFIGURATION_CHANGED`, `CUSTOMER_WITHOUT_PHONE`, `CONTACT_IGNORED`, `AI_NOT_ENABLED`, `AI_SANDBOX`, `CHANNEL_NOT_CONNECTED`, `TRANSPORT_FAILED`, `TRANSPORT_UNKNOWN` ou `ATTEMPTS_EXHAUSTED`. `TRANSPORT_UNKNOWN` é terminal e significa "não dá para afirmar se saiu" — quem lê não deve traduzi-lo como "não enviado".

A resposta **não** traz os fatos compostos para a entrega (nome e telefone do cliente já formatados) nem qualquer dado de lease: eles são do envio, não da leitura. Lista vazia é resposta normal — negócio sem lembrete configurado, atendimento passado ou importado antes deste Goal simplesmente não têm intenção nenhuma, e a interface não afirma estado de lembrete nesse caso. Como o histórico, só existe na Agenda Avenly, a única agenda operacional (Goal027).

### `notifyCustomer` em cancelar e remarcar

`POST /v1/appointments/:id/reschedule` e `POST /v1/appointments/:id/cancel` ganham um campo aditivo e opcional no corpo: `notifyCustomer: boolean`. **Nenhuma rota pública existente muda de forma**: o campo é opcional, sua ausência preserva exatamente o comportamento anterior a esta versão, e a resposta das duas rotas não muda.

| Valor | Efeito |
| --- | --- |
| ausente, ou `false` | não notifica — o default do contrato é silêncio |
| `true` | pedido explícito de aviso: se a mutação de fato mudou algo que o cliente precisaria saber (horário, serviços ou estado), nasce um aviso de alteração para ele |

Cancelar sempre cancela os lembretes pendentes do horário anterior, com `notifyCustomer` ou sem — as duas decisões são independentes. `notifyCustomer` só decide o aviso de alteração, nunca os lembretes em si, e só existe nestas duas rotas: a IA cancela e remarca a pedido do próprio cliente dentro da conversa, e avisá-lo do que ele acabou de pedir seria ruído — por isso ela nunca tem este campo em nenhum contrato dela, e a interface manda-o sempre, explicitamente, marcado por padrão. A recomputação de lembretes e o aviso em si são regra do Scheduling, provada nas suítes de lá; o que este contrato garante é só o transporte do pedido.

## Modo sandbox da IA (D-199)

Para testar sem afetar clientes. Ligado, as mensagens que iriam para o WhatsApp de quem **não** está na lista de exceções — resposta da IA, lembrete, aviso de alteração e retorno de clientes (em todas as partes, com o "digitando…" junto; o sandbox decide parte a parte, D-208), mensagem da profissional pelo app — são gravadas e mostradas como enviadas (`deliveryState: "SENT"`), mas não saem. A entrada, a IA, a agenda e os lembretes seguem funcionando. Os números da lista recebem de verdade.

Quem bloqueia é a IA, no transporte, e não esta rota nem a tela: o estado mora na IA (`AiTenantConfig`) e o BFF só valida, repassa e registra a atividade.

| Rota | O que faz |
| --- | --- |
| `GET /v1/settings/ai/sandbox` | lê o estado do negócio da sessão |
| `PATCH /v1/settings/ai/sandbox` | grava `enabled`, `exceptionPhones` ou os dois |

Resposta:

```json
{
  "enabled": true,
  "exceptionPhones": ["5511912345678"],
  "updatedAt": "2026-10-18T12:00:00.000Z"
}
```

| Campo | Valores | Significado |
| --- | --- | --- |
| `enabled` | booleano | modo sandbox ligado; ausente na escrita preserva |
| `exceptionPhones` | até 20 telefones | números que recebem de verdade, canônicos na resposta (`55` + DDD + número, só dígitos). Na escrita aceitam máscara, sem `55` e com ou sem o 9º dígito, e a lista enviada **substitui** a gravada; ausente preserva |
| `updatedAt` | timestamp ISO ou `null` | última gravação; `null` quando nunca foi gravado |

`PATCH` recusa com `400 VALIDATION_ERROR`, sem chamar a IA e sem gravar nada, número que não é brasileiro válido (`details.index` aponta qual), mais de 20 números ou campo desconhecido. Repetidos (inclusive com e sem o 9º dígito) ficam uma vez só. Negócio ainda sem configuração na IA: o BFF projeta a configuração e repete uma vez. Falha da IA ao ler ou gravar é `UPSTREAM_ERROR`, nunca sucesso. Ligar, desligar e mudar a lista entram no registro de atividade (`settings.ai_sandbox_enabled`, `settings.ai_sandbox_disabled`, `settings.ai_sandbox_updated`), com o campo `exceptionPhones` antes e depois: os números mascarados (`+55 11 •••••-5678`, só o DDD e os quatro últimos dígitos, separados por vírgula; `null` sem nenhum), nunca o telefone inteiro (D-200). Registros anteriores trazem só `exceptionCount`.

Na saída suprimida, o id de transporte é `sandbox-<correlationId>` e o `rawPayload` guardado leva `avenlySandbox: { suppressed: true, reason, suppressedAt }`, com `reason` `no_exceptions`, `not_exception` ou `recipient_phone_unknown` (conversa por LID cujo telefone não aparece em nenhuma mensagem recebida). Conversa por LID é comparada pelo telefone que o WhatsApp mandou junto (`SenderAlt`/`RecipientAlt`), como na entrada; sem ele, não é exceção. A trava global do ambiente (`WHATSAPP_OUTBOUND_DISABLED`) continua valendo por cima. O teste real de ativação (número da plataforma ↔ número do negócio) não fala com cliente e não passa pelo sandbox.

## Registro de atividade do negócio (D-176)

`GET /v1/activity`, sob `requireTenantContext`: o que a profissional ou a IA fizeram no negócio da sessão, do mais recente para o mais antigo, com o antes e o depois de cada campo. O negócio vem só da sessão; `tenantId` na query é ignorado. Só leitura: nenhuma rota edita ou apaga o registro.

Cada serviço guarda o próprio registro (`ActivityLog`), gravado na mesma transação da mudança: o Scheduling (agenda, clientes, serviços, grade, lembretes, importação), a IA (conversas, perguntas frequentes, memória de cliente, instrução de serviço) e o BFF (negócio, IA, conta, notificações, retenção, WhatsApp). O BFF intercala as três fontes numa ordem total — instante, fonte, sequência — e o cursor é a posição do último item entregue, então a página seguinte nunca repete nem pula linha. Uma fonte indisponível falha a leitura inteira (`502`): uma página parcial faria o cursor pular o que a fonte não devolveu.

Query, toda opcional:

| Campo | Valores |
| --- | --- |
| `from`, `to` | instante ISO com fuso; `from` inclusivo, `to` exclusivo |
| `actor` | `AI` ou `USER` |
| `area` | lista separada por vírgula de `AGENDA`, `CUSTOMERS`, `SERVICES`, `SETTINGS`, `IMPORT`, `CONVERSATIONS` |
| `kind` | lista separada por vírgula de `CREATED`, `CHANGED`, `REMOVED`; cada `action` cai em um tipo só (catálogo em `apps/bff/src/modules/activity/catalog.ts`) |
| `q` | busca no rótulo da entidade (nome do cliente, do serviço, do contato), sem diferenciar maiúsculas nem acento; `%` e `_` são texto |
| `cursor` | `nextCursor` da página anterior; cursor adulterado responde `400` |
| `limit` | 1–50, default 30 |

Resposta: `{ items, nextCursor }`, `nextCursor` nulo no fim. Cada item:

| Campo | Significado |
| --- | --- |
| `id` | `fonte:id`, estável |
| `occurredAt` | instante ISO da mudança |
| `actor` | `AI` ou `USER`; o id da pessoa não sai do BFF |
| `area`, `action` | área e verbo estável (`appointment.rescheduled`, `customer.updated`, `settings.ai_paused`…) |
| `entity` | `{ type, id, label }`; `label` é o nome no momento do registro. Conversa ou contato gravado só com o número ganha, na leitura, o nome que o contato tem hoje, quando já tem (D-200) |
| `changes` | `[{ field, before, after }]`, só dos campos que mudaram, de uma lista permitida por entidade; valores escalares |
| `details` | contexto da frase (cliente, serviços, horário local `YYYY-MM-DDTHH:mm`, motivo do cancelamento), ou `null` |

A cor do serviço é um campo só, `color`, com o token da paleta (`ROSE`…) ou o `#rrggbb` da cor personalizada (D-200); registros anteriores trazem `colorHex` (e nunca `colorToken`, que o filtro de segredo descartava).

Nenhum campo carrega senha, hash, token, credencial ou chave: o diff só percorre campos permitidos e qualquer chave com cara de segredo é descartada antes de gravar. A troca de senha e a conexão da Minha Agenda aparecem só como fato. A conclusão automática de atendimento (`SYSTEM`) e cada item importado (`INTEGRATION`) não viram atividade; a importação aparece como início e conclusão, com as contagens.

## Retorno de clientes: Renovação e Resgate (D-206)

Todas sob `requireTenantContext`; o negócio vem só da sessão. O Scheduling decide quem entra, simula o ritmo e guarda as rodadas (`/internal/customer-return/*`); a IA diz quem é contato ignorado ou conversa pessoal (`POST /internal/contacts/return-eligibility`, telefones no corpo, nunca na URL). Nenhuma mensagem sai sem rodada aprovada por pessoa: as rotas de escrita do Scheduling recusam a IA (`requireHumanCaller`), e a entrega pela IA confere de novo cada regra antes do envio. Fluxo e regras em `docs/product-vault/02-Fluxos/06-Retorno-de-Clientes.md`.

| Rota | O que faz |
| --- | --- |
| `GET /v1/customer-return/settings` | configuração do retorno; sem linha gravada, o padrão do produto com `configured: false` |
| `PATCH /v1/customer-return/settings` | grava só os campos enviados (corpo `strict`): `dailyLimit` 1 a 30, `windowDays` (0 = domingo), `windowStart`/`windowEnd` `HH:MM` (`24:00` vale como fim), `leadDays` 1 a 5, `winbackDays` 14 a 365, `winbackIncentive` até 300, `renewalMessage`/`winbackMessage` até 600 com só `{nome}`, `{servico}`, `{quando}`, `{horarios}` (só na Renovação) e `{incentivo}` (data ou horário escritos à mão são recusados, `returnMessageIssue`); `null` ou vazio volta ao padrão. Inválido responde `400 VALIDATION_ERROR` sem chamar o Scheduling. Registra `settings.customer_return_updated` com o antes e o depois |
| `GET /v1/customer-return/candidates` | lista pré-selecionada. Query `kind` (`RENEWAL` ou `WINBACK`), `week` (`this`, padrão, ou `next`, só Renovação) e `days` (14 a 365, só Resgate; ausente vale `winbackDays`) |
| `POST /v1/customer-return/plan` | simula o ritmo para `{ kind, week?, days?, customerIds, dailyLimit? }` sem gravar nada |
| `POST /v1/customer-return/campaigns` | aprova a rodada (`201`); mesmo corpo do plano, mais `acceptNotFitting` |
| `GET /v1/customer-return/overview` | visão geral (D-210): a situação de todas as mensagens, o valor que o retorno trouxe e a fila dos próximos 7 dias |
| `GET /v1/customer-return/campaigns` | as 20 rodadas mais recentes, com os números |
| `GET /v1/customer-return/campaigns/:id` | a rodada com cada cliente |
| `POST /v1/customer-return/campaigns/:id/:action` | `pause` (só `ACTIVE`), `resume` (só `PAUSED`) ou `cancel` (as duas); fora disso, `409` com `upstreamCode` `RETURN_CAMPAIGN_STATE_CONFLICT`. Cancelar tira da fila quem ainda não recebeu (`SKIPPED`, `CAMPAIGN_CANCELLED`) |
| `POST /v1/customer-return/campaigns/:id/targets/:targetId/skip` | tira da rodada uma cliente ainda na fila (`OWNER_SKIPPED`) |
| `GET /v1/customers/:id/return-messages` | bloqueio de mensagens de retorno da cliente |
| `PUT /v1/customers/:id/return-messages` | `{ blocked }`: a profissional bloqueia (sem data) ou libera, inclusive o "pare" que a cliente pediu |

**Quem entra.** Renovação: a data esperada de volta cai na semana pedida (segunda a domingo). O prazo vem do `recurrenceIntervalDays` do serviço (último concluído daquele serviço + prazo); sem prazo em nenhum serviço do histórico, a média da cliente (dois ou mais concluídos) a partir do último atendimento; sem os dois, ela não entra. Resgate: último atendimento concluído há `days` dias ou mais. Nunca entram: desativada, sem telefone, com agendamento futuro (`CONFIRMED`), bloqueada (recusa: 90 dias; pedido para parar: até a profissional liberar), chamada por mensagem de retorno há menos de 14 dias (Renovação) ou 30 (Resgate), já na fila de rodada ativa ou pausada, contato ignorado e conversa pessoal. Se a IA não responder, a lista sai sem o último filtro (a entrega confere de novo).

**Lista** (`candidates`): `{ kind, timezone, today, weekStart, weekEnd, days, candidates, excluded }`. Cada cliente: `{ customerId, name, phone, serviceName, expectedDate, intervalDays, intervalSource, lastVisitDate, daysSinceLastVisit, sendBy, habit }` — `intervalSource` `SERVICE` ou `AVERAGE` (nulo no Resgate), `sendBy` o último dia em que a mensagem pode sair (nulo sem prazo) e `habit` `{ weekdays, bandStart, bandEnd }` (dias que somam 70% dos últimos 10 concluídos, até 3, vazio sem dia claro; faixa da mediana ±90 min; nulo com menos de 3 concluídos). `excluded` conta quem ficou de fora por motivo: `deactivated`, `noPhone`, `futureAppointment`, `blocked`, `recentlyContacted`, `queued`, `ignored`, `personal`. Renovação em ordem de vencimento; Resgate de quem está longe há menos tempo.

**Ritmo e prazo** (`plan`): `{ dailyLimit, total, notFitting, minimumDailyLimit, lastPlannedDate }`. Quem vence antes recebe antes, `dailyLimit` por dia, só nos dias e no horário da janela; envios de hoje e a fila de outras rodadas ativas entram na conta. `sendBy` é `leadDays` antes da data esperada; aprovada depois disso, o último dia antes da data; data que já chegou na aprovação não tem prazo. Ninguém recebe no próprio dia do vencimento. `notFitting` lista quem não cabe até o próprio prazo; `minimumDailyLimit` é o menor limite (até 30) em que todas cabem, nulo se nem 30 basta. Aprovar com alguém de fora do prazo sem `acceptNotFitting` responde `409` com `upstreamCode` `RETURN_PLAN_DOES_NOT_FIT` e o plano em `upstreamDetails`; com ele, essas clientes entram sem prazo (e continuam sem receber no dia da data). Nenhuma cliente que pode receber responde `409` com `upstreamCode` `RETURN_NO_CANDIDATES`. Na aprovação o BFF tira de novo quem a IA exclui. Registra `customer_return.campaign_approved`.

**Rodada** (`campaigns`): `{ id, kind, state, dailyLimit, incentive, weekStart, winbackDays, createdAt, pausedAt, cancelledAt, completedAt, counts }`, com `counts` `{ total, queued, sent, replied, booked, declined, skipped, failed, awaiting, noReply, revenue, expectedRevenue }` — `revenue` é o faturado (regra do Faturamento) dos atendimentos marcados pela rodada e já concluídos, `expectedRevenue` o valor dos que ainda vão acontecer (nem concluídos, nem cancelados, nem falta); `awaiting` e `noReply` contam as enviadas pela situação abaixo. `state`: `ACTIVE`, `PAUSED`, `DONE` (ninguém na fila; o lembrete único ainda pode sair) ou `CANCELLED`. O detalhe soma `messageTemplate` e `targets`: `{ id, customerId, customerName, state, reason, serviceName, expectedDate, lastVisitDate, sendBy, plannedDate, sentAt, repliedAt, bookedAt, appointmentId, followUpState, followUpSentAt, offeredSlots, messageBody }`. `state` da cliente: `QUEUED`, `CLAIMED`, `SENT`, `REPLIED`, `BOOKED` (atendimento não cancelado criado depois do envio, para depois dele, em até 30 dias), `DECLINED` (`reason` `DECLINED` ou `STOPPED`), `SKIPPED` (`reason` `DEACTIVATED`, `NO_PHONE`, `HAS_APPOINTMENT`, `OPTED_OUT`, `RECENTLY_CONTACTED`, `DEADLINE_PASSED`, `OWNER_SKIPPED`, `CAMPAIGN_CANCELLED`, `CONTACT_IGNORED`, `PERSONAL_CONTACT`, `NOT_ALLOWED_LOCALLY`, `INVALID_PHONE`) ou `FAILED` (`TRANSPORT_FAILED`, `TRANSPORT_UNKNOWN`, `ATTEMPTS_EXHAUSTED`). `followUpState` (`SENT`, `SKIPPED`, `FAILED` ou nulo) é o lembrete único depois de 3 dias sem resposta. Cada cliente traz também `outcome`, a situação que a tela mostra (D-210): `QUEUED`, `SENDING`, `AWAITING` (enviada, esperando resposta), `REPLIED`, `BOOKED`, `NO_REPLY` (3 dias depois do lembrete sem resposta; sem lembrete possível — rodada pausada, cancelada ou encerrada há mais de 14 dias, ou lembrete descartado —, 3 dias depois do envio; com lembrete pendente, no máximo 7 dias depois do envio), `DECLINED`, `STOPPED`, `NOT_SENT` e `FAILED`; e `appointment` `{ startAt, status, value }` do atendimento que a mensagem trouxe, ou nulo.

**Visão geral** (`overview`): `{ timezone, today, campaigns: { total, live }, totals, customersBack, upcoming }`. `totals` soma os `counts` de todas as rodadas do negócio (não só as 20 mais recentes); `customersBack` conta clientes diferentes com `BOOKED`; horário cancelado sem outro no lugar deixa de contar (`outcome` `REPLIED`). `upcoming`: `days` (hoje e os 6 dias seguintes, `{ date, count }`, pelo `plannedDate` das rodadas ativas; previsto que ficou para trás conta hoje), `next` (as 5 próximas, `{ targetId, campaignId, customerId, customerName, kind, serviceName, plannedDate }`), `later` (na fila depois dos 7 dias) e `paused` (na fila de rodadas pausadas).

**Bloqueio** (`return-messages`): `{ customerId, blocked, permanent, blockedUntil, reason, lastMessageAt }`, `reason` `DECLINED`, `STOPPED` ou `OWNER`. Registra `customer.return_messages_blocked`/`customer.return_messages_allowed`; recusa e pedido para parar registrados pela IA na conversa viram `customer.return_declined`/`customer.return_stopped`.

## Faturamento (D-177, D-178)

`GET /v1/revenue`, sob `requireTenantContext`: quanto o negócio da sessão atendeu num período, já somado pelo Scheduling (`GET /internal/revenue`). O negócio vem só da sessão; `tenantId` na query é ignorado. O navegador recebe totais, nunca a lista de atendimentos.

Query:

| Campo | Valores |
| --- | --- |
| `period` | `day`, `week`, `month` (default) ou `year`; a semana vai de segunda a domingo |
| `date` | `YYYY-MM-DD`, qualquer dia do período, no fuso do calendário; ausente é hoje |

Formato inválido responde `400 VALIDATION_ERROR` sem chamar o Scheduling.

Regra do valor: atendimento `COMPLETED` vale o valor final registrado; sem ele, a soma dos preços gravados no acordo (snapshot do dia), só quando todos os itens são `FIXED`; senão, não tem valor e conta em `unvaluedCount`. Mudar o preço do serviço não muda o passado. `expected` são os `CONFIRMED` ainda não concluídos, inclusive o que está em andamento (o que terminou há mais de 24 h fica fora); com o período em curso, `previous` só conta o que já estava concluído na mesma hora (D-219); `lost` usa o preço do acordo de `CANCELLED` e `NO_SHOW`. Valores em reais.

| Campo | Significado |
| --- | --- |
| `period`, `start`, `end`, `today`, `timezone` | período pedido (`end` inclusivo) e o hoje do negócio |
| `billed` | `{ amount, count, unvaluedCount, averageTicket }`; `averageTicket` é `amount ÷ (count − unvaluedCount)`, `null` sem atendimento com valor |
| `expected` | `{ amount, count, unvaluedCount }` |
| `previous` | `{ start, end, amount, count, partial }`: período anterior de mesmo tamanho; com o pedido ainda correndo, `partial` e o mesmo trecho até a mesma hora de agora (1 a 16 de setembro até 15:00 contra 1 a 16 de outubro até 15:00; hoje contra ontem a esta hora). O fim do trecho de hoje é `window.to` |
| `lost` | `{ cancelledCount, cancelledAmount, noShowCount, noShowAmount }` |
| `services` | `[{ serviceId, name, colorToken, colorHex, amount, count, share }]` do maior para o menor; `serviceId` nulo é "Outros atendimentos" (avulso); valor final de vários serviços é dividido na proporção dos preços fixos |
| `customers` | até cinco `[{ customerId, name, amount, count }]`, só com valor |
| `weekdays` | sete `{ weekday, amount, count }`, `weekday` 0 = domingo |
| `series` | no ano, doze meses; no mês e na semana, um item por dia; no dia, vazio. `{ start, amount, count, expectedAmount, aiAmount }`; `aiAmount` é a parte do faturado que a IA marcou |
| `window` | `{ from, to }`: o período em instantes ISO, cortado em agora |
| `ai` | o que a IA fez (D-178): `billed` e `expected` `{ amount, count }` dos atendimentos com `source = AI`; `share` (parte da IA no faturado, `null` sem faturado); `newCustomers` `{ count, amount, names }` (primeiro agendamento da pessoa foi da IA, criado no período, sem importação; até três nomes); `afterHours` `{ count, amount }` (concluídos que a IA marcou fora do horário de atendimento ou em dia fechado); `rescheduled` `{ count, amount }` (concluídos que a IA remarcou); `acquired` `{ customers, amount }` (todos os clientes trazidos pela IA e o faturado de todo o histórico deles) |
| `messages` | `{ total, outsideHours }`: mensagens de clientes recebidas no período e quantas fora do horário (hora inteira fora do horário daquele dia). Vem da IA (`GET /internal/inbound-hours`, contagem por hora da semana) cruzada aqui com o horário; `null` se a IA não responder ou não houver horário cadastrado. A falha não derruba a resposta |

`GET /v1/revenue/customers` (`period` e `date` como acima) traz todos os clientes atendidos no período, do que mais faturou para o que menos: `{ period, start, end, today, customers }`. É a mesma soma do `GET /v1/revenue`, sem o corte dos cinco primeiros.

`GET /v1/revenue/appointments` (D-179), mesmo escopo: os atendimentos por trás dos números. Query: `period` e `date` como acima, e `kind` obrigatório (`cancelled`, `no_show`, `unvalued` ou `ai_booked`); fora disso, `400 VALIDATION_ERROR` sem chamar o Scheduling. Responde `{ kind, start, end, total, items }`, do mais recente para o mais antigo, no máximo 200 itens (`total` diz quantos havia). Cada item: `{ id, date, time, customerId, customerName, services, amount, bookedBy, changedBy, note, unvaluedReason }` — `amount` é o valor do acordo (nulo sem preço fixo e sempre nulo em `unvalued`); `bookedBy` é quem marcou; `changedBy` e `note` vêm do último evento de cancelamento ou falta (nulos sem evento e em `unvalued`); `unvaluedReason` (`ON_REQUEST`, `STARTING_AT`, `NOT_INFORMED`, `UNLISTED`) só em `unvalued`. `ai_booked` (D-241) traz o que a IA marcou, pela frente primeiro, e `status` diz se cada um ainda vai acontecer (`CONFIRMED`) ou já foi atendido (`COMPLETED`).

## Cobranças (D-244)

Todas sob `requireTenantContext`, no negócio da sessão. A dívida mora no Scheduling; a mensagem sai pela IA.

| Rota | O que faz |
| --- | --- |
| `GET /v1/charges` | `status` (`open`, padrão, ou `paid`), `customerId` e `appointmentId`. Responde `{ today, total, items }`: em aberto, a que vence primeiro no alto; no máximo 500 |
| `POST /v1/charges` | `{ amount, dueDate?, note? }` e **um** entre `appointmentId` e `customerId`. `201` com a cobrança |
| `PATCH /v1/charges/:id` | `amount`, `dueDate` e `note` |
| `POST /v1/charges/:id/payments` | `{ amount }`: baixa; ao completar o valor, `status` vira `PAID` |
| `POST /v1/charges/:id/cancel` | tira da lista |
| `POST /v1/charges/:id/message` | `{ text }`: manda para a cliente e responde `{ outcome, conversationId, charge }`. `outcome`: `SENT`, `HELD` (sandbox) ou `FAILED`. Só `SENT` soma em `remindCount` |

Recusas em `details.upstreamCode`: `CHARGE_ALREADY_OPEN`, `CHARGE_NOT_OPEN`, `CHARGE_CHANGED`, `CHARGE_PAYMENT_ABOVE_REMAINING`, `CHARGE_AMOUNT_BELOW_PAID`, `CHARGE_APPOINTMENT_NOT_ATTENDED`, `CHARGE_INVALID_PHONE` e `CHANNEL_NOT_CONNECTED`.

## Fidelidade (D-247)

Funções por conta (D-248, D-250, D-267): `LOYALTY`, do cartão, `REFERRAL`, do indique e ganhe, e `RECAP`, da retrospectiva. `TIME_BUTTONS` (D-284), dos horários em botões no WhatsApp, só muda o envio da IA: nenhuma rota depende dela. Cada rota responde `404` sem a função dela; `overview`, `customers/:id`, `participation`, `area-link`, `rewards/*` e `appointments` valem com qualquer uma, e a área da cliente também.

`GET /v1/features` responde `{ enabled }`, a lista das funções que a administração liberou para a conta. O app a relê a cada 45 segundos.

| Rota | O que faz |
| --- | --- |
| `GET /v1/loyalty/program` | `{ program, openCards }`; `program` nulo com ela desligada |
| `PUT /v1/loyalty/program` | grava a regra. Mudança vale para o próximo cartão; o aberto termina na antiga |
| `DELETE /v1/loyalty/program` | desliga e responde `{ openCards }`, os que ainda podem completar |
| `GET /v1/loyalty/overview` | prêmios a usar, cartões (o mais perto do prêmio primeiro, no máximo 500) e a previsão do mês pelos horários marcados |
| `GET /v1/loyalty/customers/:id` | cartão, prêmios e extrato. De dependente, os da responsável (`holderId`) |
| `POST /v1/loyalty/customers/:id/adjustments` | `{ quantity, reason, requestKey }`: selo posto ou tirado à mão. A mesma chave repetida não faz nada; com outro número, `LOYALTY_REQUEST_ALREADY_APPLIED` |
| `POST /v1/loyalty/stamps/:id/cancel` | `{ reason }`: cancela um selo, que fica no extrato com `voidReason`, `voidNote` e `voidedOn`. `LOYALTY_STAMP_SPENT` se o prêmio dele já foi usado |
| `GET /v1/loyalty/logo` | `{ logo }`: `data:image/jpeg;base64,…` ou nulo. Vale com qualquer uma das duas funções |
| `PUT /v1/loyalty/logo` | `{ logo }`: JPEG, ou PNG se o fundo é transparente (D-273), de até 100 KB e 512 pixels de lado; o app já reduz antes. O que não for a imagem inteira é `VALIDATION_ERROR` |
| `DELETE /v1/loyalty/logo` | tira a logo; repetir não é erro |
| `GET /v1/loyalty/appearance` | `{ card, page, cover }`: visual do cartão e da página (D-254); quem nunca escolheu recebe o padrão. Vale com qualquer uma das duas funções |
| `PUT /v1/loyalty/appearance` | `{ card, page }`, só escolhas das listas do contrato e cores `#rrggbb` |
| `PUT /v1/loyalty/art`, `DELETE /v1/loyalty/art` | imagem dela no cartão: PNG de até 300 KB e 640 pixels de lado (D-261) |
| `PUT /v1/loyalty/invite-photo`, `DELETE /v1/loyalty/invite-photo` | foto só do convite, nos limites da capa (D-262) |
| `PUT /v1/loyalty/cover`, `DELETE /v1/loyalty/cover` | foto de capa da página: JPEG de até 220 KB e 1280 pixels de lado |
| `GET /v1/loyalty/measurement` | medição do teste: dias entre visitas antes e depois, pela cliente do meio |
| `PUT /v1/loyalty/customers/:id/participation` | `{ participates }` |
| `POST /v1/loyalty/customers/:id/area-link` | `{ rotate? }`: responde `{ url }`, o link pessoal da área da cliente. É o mesmo toda vez; `rotate: true` cria outro e o anterior para de abrir. De dependente, o da responsável |
| `GET /v1/loyalty/recap`, `PUT /v1/loyalty/recap` | retrospectiva (D-267), só com a função `RECAP`: `{ on, open, year, customers, visitsWithoutService, used }`, com `used` em `{ opened, shared, ownPhoto }`, clientes desta edição (D-274); o `PUT` recebe `{ on }`, a escolha da profissional |
| `GET /v1/loyalty/area-visits` | `{ days, total, customers }`: quem abriu a própria página nos últimos 30 dias, com o último acesso de cada uma (no máximo 200) |
| `GET /v1/loyalty/customers/:id/area-visits` | `{ total, visits }`: os 10 últimos acessos, com `openedAt`, `parts` e `actions`. De dependente, os da responsável |
| `POST /v1/loyalty/rewards/:id/use` | `{ appointmentId, finalValue?, standalone? }`. O serviço do prêmio passa a custar zero no atendimento; `finalValue` registra o valor já com desconto |
| `POST /v1/loyalty/rewards/:id/undo` | desfaz a baixa e devolve o preço e o valor final |
| `GET /v1/loyalty/appointments` | `ids` (até 100, separados por vírgula): prêmio do atendimento, prêmios que podem ser usados e se ele completa o cartão |

**Indique e ganhe (D-249).** Cada prêmio traz `origin` (`CARD` ou `REFERRAL`), e `appointments` traz `referredBy` e `canNoteReferral`.

| Rota | O que faz |
| --- | --- |
| `GET /v1/loyalty/referral-program` | `{ program }`: o que cada lado ganha e a validade; nulo para quem nunca montou |
| `PUT /v1/loyalty/referral-program` | `{ friend, referrer, rewardValidDays }`. Cada lado é `DISCOUNT`, `SERVICE`, `STAMPS` ou `TEXT`. Vale para as próximas indicações |
| `DELETE /v1/loyalty/referral-program` | desliga; as registradas ainda premiam quem indicou |
| `GET /v1/loyalty/referrals` | perguntas, totais, quem mais indicou e quem veio por quem (até 200) |
| `GET /v1/loyalty/referral-questions` | só o que espera resposta: nomes ditos na conversa e primeiras visitas da semana |
| `POST /v1/loyalty/referrals` | `{ friendCustomerId, referrerId }` ou `{ friendCustomerId, referrerCode }`: anotar à mão |
| `POST /v1/loyalty/referrals/:id/referrer` | `{ referrerId }` ou `{ referrerCode }`: qual cliente é a pessoa citada |
| `PUT /v1/loyalty/referrals/:id/referrer` | `{ referrerId }` ou `{ referrerCode }`: troca quem indicou uma indicação já registrada |
| `POST /v1/loyalty/referrals/:id/dismiss` | descarta ou desfaz; o que não foi usado sai dos dois lados |
| `GET /v1/loyalty/customers/:id/referrals` | por quem ela veio e quem ela indicou |
| `POST /v1/loyalty/customers/:id/no-referrer` | "ninguém indicou": a pergunta não volta |
| `POST /v1/loyalty/customers/:id/invite` | responde `{ url, shareCode }`: o link do convite e o código para dizer em voz alta (`MARIA4821`) |

Recusas próprias: `REFERRAL_NOT_ENABLED`, `REFERRAL_ALREADY_REGISTERED`, `REFERRAL_FRIEND_NOT_NEW`, `REFERRAL_SELF`, `REFERRAL_CODE_NOT_FOUND` e `REFERRAL_NOT_FOUND`.

`POST /v1/referral-invite`, com `{ token }`, é pública, com 30 chamadas por minuto por IP. Responde só `businessName`, `businessLogo`, `whatsappNumber`, `offer`, `page` (modelo e cor da página), `picture` (a imagem escolhida, ou nula), `showName` e `shareCode` (o código de quem convidou); qualquer motivo para não abrir é o mesmo `404 NOT_FOUND`.

Recusas em `details.upstreamCode`: `LOYALTY_NOT_ENABLED`, `LOYALTY_NOT_PARTICIPATING`, `LOYALTY_ADJUSTMENT_OUT_OF_RANGE`, `LOYALTY_REWARD_NOT_AVAILABLE`, `LOYALTY_REWARD_NEEDS_PAID_SERVICE`, `LOYALTY_REWARD_ALREADY_ATTACHED`, `LOYALTY_REWARD_WRONG_CUSTOMER`, `LOYALTY_APPOINTMENT_NOT_ATTENDED`, `LOYALTY_REWARD_NOT_ATTACHED` e `LOYALTY_REWARD_SERVICE_INACTIVE`.

**Área da cliente.** `POST /v1/customer-area`, com `{ token }` (o que vem depois do `#` no link), é pública: sem sessão, 30 chamadas por minuto por IP. Responde `businessName`, `businessLogo`, `appearance`, `whatsappNumber`, `customerName` (primeiro nome), `cardColor`, `cardEnabled`, `card`, `rewards`, `referral` (a oferta, o convite, o código dela e quantas amigas vieram), `upcoming` e `history` (10 últimas visitas), e nada além disso. Qualquer motivo para não abrir é o mesmo `404 NOT_FOUND`. Detalhe em [`seguranca.md`](../../docs/architecture/seguranca.md).

`recap`, em `POST /v1/customer-area`, é `{ year, visits, topMonth, favoriteService, since }`, ou nulo fora de dezembro a 10 de janeiro, sem a função, escondido pela profissional ou com menos de 3 visitas no ano (D-267).

`PUT /v1/customer-area/look`, com `{ token, look }`, guarda o modelo e a cor que a cliente escolheu para a página dela; `look` nulo volta ao da profissional. Responde `{ page }`, o que passa a valer. Em `POST /v1/customer-area`, `appearance.page` já é o dela, e `businessPage`, o da profissional (D-265). Com `appearance.customerLook` falso, a profissional travou a escolha: `appearance.page` é sempre o dela, também em `POST /v1/referral-invite`, e este `PUT` responde `409` (D-270).

`POST /v1/customer-area/photo`, com `{ token }`, responde `{ photo, source }`: a foto da cliente pronta para o `src`, ou nula, e de onde veio (`WHATSAPP`, `OWN` ou `HIDDEN`). `PUT` no mesmo endereço, com `{ token, choice }`, troca: `{ kind: "OWN", photo }`, `{ kind: "WHATSAPP" }` ou `{ kind: "HIDDEN" }`. Só com `heroPhoto: "customer"` no visual; senão, `404` (D-263).

`POST /v1/customer-area/visit`, com `{ token, parts, actions }`, é o aviso de acesso da própria página (D-260): pública, 60 por minuto por IP. `parts` aceita `CARD`, `UPCOMING`, `REFERRAL`, `HISTORY` e `END`; `actions`, `RECAP`, `STORY`, `OWN_PHOTO`, `SHARE`, `BOOK`, `CHANGE`, `CANCEL`, `COPY_CODE`, `INVITE` e `LEAVE`. Repetir não conta duas vezes, e a resposta é `{ received: true }` para qualquer código.

`discreet`, no serviço, troca o nome dele por "Atendimento" nessa página.

## Central de notificações e alertas persistentes (Goal022/WU-04)

Quatro rotas, todas sob `requireTenantContext` e escopadas pelo tenant da sessão; nenhuma aceita `tenantId` no corpo ou na query — um valor estranho ali é simplesmente ignorado, o escopo vem sempre da sessão. A reconciliação das espécies que dependem dos donos (`CUSTOMER_WAITING_HUMAN`, `REMINDER_FAILED`, `IMPORT_COMPLETED`, `AI_APPOINTMENT_CREATED`, `SETUP_INCOMPLETE`) roda dentro de `GET /v1/notifications` e `GET /v1/notifications/summary`, sob o throttle persistido do motor (`NOTIFICATIONS_RECONCILE_MIN_INTERVAL_SECONDS`); as condições de canal (`WHATSAPP_DISCONNECTED`, `AI_UNAVAILABLE`) reconciliam dentro de `GET /v1/status` (Goal022/WU-03). Fonte indisponível nunca vira `500`: a leitura responde `200` com o que está gravado.

`FEATURE_ENABLED` (`INFO`) e `FEATURE_DISABLED` (`ATTENTION`), `EVENT` (D-248), nascem quando a administração muda uma função da conta; `payload`: `feature`.

`OWNER_QUESTION` (`ATTENTION`, `CONDITION`, D-237) nasce de uma pergunta da IA sem resposta e fecha quando ela é respondida, expira (3 dias) ou o dia pedido passa; `payload`: `conversationId`, `question` e `contactName` opcional. `CUSTOMER_CONFIRMED`, `CUSTOMER_RESCHEDULED` (`INFO`) e `CUSTOMER_CANCELLED` (`ATTENTION`), todas `EVENT` (D-238), nascem do que a cliente fez pela IA; `subjectId` é o agendamento e `payload` traz `date`, `startTime`, `customerName` e `service`.

### Pergunta da IA à profissional (D-237)

`GET /v1/owner-questions` lista as perguntas em aberto: `id`, `conversationId`, `contactName`, `topic` (`OUTSIDE_HOURS`, `HOLIDAY`, `PAYMENT`, `OTHER`), `question`, `requestedDate`, `requestedTime`, `replyYes`, `replyNo` e `createdAt`.

`POST /v1/owner-questions/:id/answer` recebe `answer` (`YES`/`NO`), `text` (o que a cliente recebe) e, no Sim, `date` + `startTime` juntos, que liberam aquele horário só para esse caso. Responde `conversationId`, `delivered` e `text`. Recusas `409`, em `details.upstreamCode`: `SLOT_UNAVAILABLE` (já há atendimento; a pergunta continua aberta), `BOOKING_GRANT_IN_THE_PAST`, `CHANNEL_NOT_CONNECTED` e `OWNER_QUESTION_ALREADY_ANSWERED`.

### Editar um agendamento (D-236)

`POST /v1/appointments/:id/edit` troca, num ato só, `services` (`serviceId` e `durationMinutes`), `date` e `startTime`, com `notifyCustomer` e o override de sobreposição do remarcar. Atendimento sem serviço usa `title` e `durationMinutes`. Só atendimento confirmado. Mudar dia ou hora apaga a presença confirmada.

`AI_ACTIVATED` (nível `INFO`, forma `EVENT`, Goal077, [D-093](../../docs/migration/DECISIONS.md)) é a oitava espécie do enum `kind`, acrescentada por migration aditiva (`ALTER TYPE "NotificationKind" ADD VALUE 'AI_ACTIVATED'`). Não é reconciliada: nasce gravada na mesma transação que liga a IA (`enabled: false -> true` com uma execução do teste real), tanto na autoativação quanto em `PATCH /v1/settings/ai` — ou as duas escritas acontecem, ou nenhuma. `occurredAt` é o instante da ativação; `payload` é sempre `{}` e `subjectId` é sempre `null` — o fato é "a IA deste negócio ligou", sem telefone, credencial nem identificador do vínculo. Deduplicada pela execução do teste que autorizou a ativação (`AI_ACTIVATED:run:<runId>`): religar com a mesma execução (pausar e ligar de novo, por exemplo) nunca gera uma segunda notificação, e um teste novo gera. Pausar, desligar por troca de canal, conta em exclusão e ativação recusada não criam notificação nenhuma.

| Rota | O que faz |
| --- | --- |
| `GET /v1/notifications` | lista paginada, com filtro por `level`, `unread` e `resolved` |
| `GET /v1/notifications/summary` | contadores baratos para o chrome: não lidas por nível e condições abertas |
| `POST /v1/notifications/read` | marca uma notificação (`{ id }`), as que a tela mostra (`{ ids }`, até 100) ou todas as não lidas (`{ all: true }`) como lidas |
| `GET /v1/notifications/preferences` | lê a preferência da central |
| `PATCH /v1/notifications/preferences` | grava a preferência da central |

### `GET /v1/notifications`

Query opcional: `level` (`INFO`, `ATTENTION`, `CRITICAL`), `unread` (booleano), `resolved` (booleano — só notificações cuja `resolvedAt` está ou não preenchida; toda `EVENT` tem `resolvedAt` sempre nulo, então `resolved=false` inclui histórico e condição aberta), `limit` (1–100, default 20) e `offset` (default 0). A lista só enxerga os últimos 90 dias (`occurredAt`); não é retenção — é janela de leitura, a purga é do Goal023.

```json
{
  "total": 3,
  "limit": 20,
  "offset": 0,
  "items": [
    {
      "id": "…",
      "kind": "CUSTOMER_WAITING_HUMAN",
      "level": "ATTENTION",
      "shape": "CONDITION",
      "subjectId": "conversa-1",
      "occurredAt": "2026-09-15T12:30:00.000Z",
      "readAt": null,
      "resolvedAt": null,
      "payload": { "contactName": "Marina", "reason": "EXPLICIT_REQUEST" }
    }
  ]
}
```

`kind` e `subjectId` são o alvo de navegação — quem lê decide para onde levar o negócio (a conversa, o agendamento, a sessão de importação); o BFF não embute URL de frontend no contrato. `payload` traz só o que a copy precisa, nunca telefone, credencial ou payload cru do dono (Goal022/WU-03) — em `CUSTOMER_WAITING_HUMAN`, `contactName` é o nome do contato e **não aparece** quando a conversa ainda não tem um; não há queda para telefone formatado, e quem exibe usa a frase genérica da espécie. Em `REMINDER_FAILED`, `kind` distingue o lembrete (`REMINDER`) do aviso de mudança (`CHANGE_NOTICE`), e `customerName`, `service`, `date` e `startTime` dizem de quem é a falha; no aviso de mudança, `cancelled` diz se a mudança foi o cancelamento. Os cinco faltam nas linhas antigas e quando o dono não tem mais o conteúdo.

`shape: CONDITION` é estado corrente, e uma condição pode acontecer de novo: quando a fonte volta a reportar uma condição que já tinha sido resolvida, a **mesma** notificação reabre — `resolvedAt` volta a `null`, `occurredAt` passa a ser o instante do episódio novo e ela conta como **não lida** outra vez. O identificador é estável ao longo dos episódios; o WhatsApp que cai, volta e cai de novo é uma linha só, aberta de novo, nunca uma segunda linha e nunca silêncio. Condição ainda aberta não é tocada: `readAt` de quem já viu sobrevive à reconciliação seguinte.

### `GET /v1/notifications/summary`

```json
{
  "byLevel": { "INFO": 0, "ATTENTION": 1, "CRITICAL": 1 },
  "unreadCount": 2,
  "openConditionsCount": 1
}
```

`byLevel` e `unreadCount` contam só não lidas; `openConditionsCount` conta condições abertas (`shape: CONDITION`, `resolvedAt: null`) independente do estado de leitura — é o alerta operacional, não o contador de caixa de entrada.

### `POST /v1/notifications/read`

Idempotente nos três formatos. Marcar como lida um `id` que não existe, que já está lido, ou que pertence a outro tenant produz exatamente a mesma resposta — `{ "updated": 0 }` — porque a notificação de outro tenant nunca aparece no filtro para começar; não há distinção informativa entre "não existe" e "não é seu". `{ "all": true }` marca todas as não lidas do tenant como lidas nesta chamada; repetir devolve `updated: 0`.

### Preferências

```json
{ "aiAppointmentCreated": false }
```

Único campo do contrato hoje, com **default desligado** (Goal022/WU-03 — "default silencioso"): negócio que nunca configurou não recebe `AI_APPOINTMENT_CREATED`. Não existe campo de canal de e-mail em nenhuma rota da central; um campo que nenhuma camada honra não entra no contrato.

## Sair de todos os dispositivos (Goal024/WU-05)

`POST /v1/auth/logout-all` revoga **todas** as sessões vivas do usuário autenticado — cookie e Bearer, em qualquer dispositivo —, reusando `revokeAllUserSessions` com o motivo próprio `LOGOUT_ALL_DEVICES`. Sob sessão e CSRF, como as demais mutações; não aceita `userId` nem `tenantId` no corpo — a identidade vem sempre da sessão.

A sessão que fez a chamada **também** é revogada: "todos os dispositivos" inclui este. Diferente de `PATCH /v1/auth/password`, a rota não estabelece uma sessão nova no mesmo response — o cookie de sessão é limpo, e o cliente segue para `/login`.

## Ciclo de vida da conta (Goal025/WU-03)

Duas rotas, ambas sob sessão e CSRF; nenhuma aceita `userId` nem `tenantId` no corpo — a identidade é sempre a do negócio da sessão autenticada, como em toda mutação desta API.

### `POST /v1/account/deletion`

```json
{ "password": "a senha atual do usuário" }
```

Pede a exclusão da conta do negócio. Exige a senha atual, com o mesmo grau de reautenticação de `PATCH /v1/auth/password`: a rota lê o usuário da sessão, confere a senha apresentada contra o hash gravado e só então prossegue. Senha errada é `401 UNAUTHORIZED` e **nenhum efeito é iniciado** — nem a linha de exclusão é gravada, nem a IA é desligada, nem o WhatsApp é desconectado.

Com a senha correta, o pedido é aceito e a exclusão nasce `SCHEDULED`, com vencimento sete dias à frente. Na mesma transação a IA desejada do negócio é desligada; a derrubada do canal na IA e a desconexão do WhatsApp são tentadas em seguida, mas uma falha remota **não** derruba o pedido — o dono continua podendo excluir a própria conta mesmo com uma dependência fora do ar.

```json
{ "data": { "status": "SCHEDULED", "dueAt": "2026-09-23T12:00:00.000Z" } }
```

Pedir de novo com uma exclusão já `SCHEDULED` recusa com `409 ACCOUNT_DELETION_ALREADY_SCHEDULED`, sem empurrar o vencimento — o `dueAt` que vale continua sendo o do primeiro pedido, legível em `GET /v1/status`. Pedir sobre uma conta já `PURGED` recusa com `409 ACCOUNT_DELETION_ALREADY_PURGED`.

### `DELETE /v1/account/deletion`

Cancela a exclusão agendada, sem corpo e sem pedir a senha de novo — a sessão vigente já basta, como as demais mutações. Só é aceito dentro do prazo de sete dias e só sobre uma exclusão `SCHEDULED`; devolve `{ "data": { "status": "CANCELLED", "dueAt": "..." } }`.

Cancelar **não restaura nada**: o WhatsApp continua desconectado e a IA continua desligada. Voltar a operar exige reconectar o número e refazer o teste real de ativação, pelos fluxos que já existem — não há efeito de "religar" nesta rota.

| Código | Quando |
| --- | --- |
| `409 ACCOUNT_DELETION_NOT_SCHEDULED` | não há exclusão agendada para cancelar |
| `409 ACCOUNT_DELETION_GRACE_PERIOD_EXPIRED` | o prazo de sete dias já venceu; a purga pode já estar em curso |
| `409 ACCOUNT_DELETION_ALREADY_CANCELLED` | já foi cancelada antes |
| `409 ACCOUNT_DELETION_ALREADY_PURGED` | a conta já foi purgada; não há mais o que cancelar |

`GET /v1/status` devolve o mesmo estado sob `accountDeletion`, para a tela contar os dias sem precisar de uma leitura própria — ver a seção "Status honesto do WhatsApp e da IA" acima.

Enquanto o estado é `SCHEDULED`, **nenhum caminho religa a IA do negócio**. `PATCH /v1/settings/ai` com `enabled: true` recusa com `409 CONFLICT` — o mesmo código e a mesma forma com que já recusava sem serviço operacional, sem `details` novo —, e a reconciliação de ativação mantém o desejado em `false`. Cancelar dentro do prazo devolve a conta ao estado normal: a partir daí `PATCH /v1/settings/ai` volta a valer exatamente como antes, e religar a IA continua exigindo reconectar o WhatsApp e refazer o teste real de ativação. Desde o Goal063, "como antes" inclui a prova do teste real: ligar a IA por `PATCH /v1/settings/ai` exige execução `SUCCEEDED` não superada por troca de canal (seção "`PATCH /v1/settings/ai` exige prova do teste real" acima), e a exclusão agendada continua sendo checada antes dela.

## `PATCH /v1/account/profile` (Goal067)

```json
{ "name": "Novo nome" }
```

Grava o nome do dono da conta. Sob sessão e CSRF, como as demais mutações; não aceita `userId` nem `tenantId` no corpo — a identidade vem sempre da sessão, e a rota escreve só no `User` da sessão, nunca em outro.

`name` usa a mesma validação de `POST /v1/auth/register`: aparado, de 1 a 120 caracteres. Ausente, vazio ou só espaço é `400 VALIDATION_ERROR`. Sem sessão é `401 UNAUTHORIZED`.

```json
{ "data": { "user": { "id": "...", "email": "...", "name": "Novo nome", "createdAt": "..." } } }
```

## Área administrativa (D-245)

As rotas `/v1/admin/*` são de `apps/admin` e não têm nada em comum com a sessão do app: cookie `avenly_admin`, origem `ADMIN_ORIGIN` e token de CSRF próprio, no mesmo header `x-csrf-token`. Sem `ADMIN_EMAILS`, todas respondem `404 NOT_FOUND`. O formato de cada resposta está em `packages/public-api-contract/src/admin.ts`.

**Período.** As leituras aceitam `range` (`1d`, `7d`, `30d`, `365d` ou `custom`; padrão `7d`) e, no `custom`, `from` e `to` como `AAAA-MM-DD`, com o último dia incluído e até dois anos. O fuso é o de São Paulo. A resposta traz o período resolvido e o tamanho do ponto (`hour`, `day` ou `month`); ponto sem movimento vem zerado.

**Serviço fora do ar.** A leitura responde `200` com o que deu para ler e lista o que faltou em `missing` (`ai`, `scheduling`, `whatsapp`).

**Funções (D-248).** `GET /v1/admin/features` traz todas as contas com as funções ligadas em cada uma. `POST /v1/admin/features/:id`, com `{ userIds, enabled }` (até 200 contas), liga ou desliga a função `:id` e responde `{ changed, unchanged, failed }`: uma conta que falha não desfaz as outras. O detalhe do usuário traz `features`.

**Usuários.** `GET /v1/admin/users` aceita também `search`, `status` (`ACTIVE`, `ONBOARDING`, `SUSPENDED`, `DELETION_SCHEDULED`), `sort` (`cost`, `aiReplies`, `customersServed`, `lastSeen`, `created`, `name`) e `page`, com 25 por página.

**Inativar.** `suspend` exige `{ "reason": string }` (3 a 300). A IA é avisada antes de qualquer gravação: se ela não responder, a rota devolve erro e nada muda. Depois disso, `POST /v1/auth/login` com a senha certa responde `403 ACCOUNT_SUSPENDED`, e com a senha errada segue `401`.

**Senha temporária (D-259).** `POST /v1/admin/users/:id/support-password`, com `{ reason? }`, responde `{ email, password, expiresAt, sessionMinutes, loginUrl }`; a senha só aparece aqui. Conta inativa é `409 ACCOUNT_SUSPENDED`. Ela é usada em `POST /v1/auth/login`, e a sessão que abre traz `supportAccess: { expiresAt }` em `GET /v1/auth/session` (nulo na da própria pessoa) e recebe `403 FORBIDDEN` em `PATCH /v1/auth/password`, `POST /v1/auth/logout-all` e `POST`/`DELETE /v1/account/deletion`.

**Entrada.** `request-access` responde igual para qualquer e-mail e `503 CONFIGURATION_ERROR` sem Resend. `set-password` responde `400 ACCESS_LINK_INVALID` para link vencido ou usado, e derruba as outras sessões do administrador. As rotas de entrada aceitam 10 tentativas a cada 15 minutos por IP.
