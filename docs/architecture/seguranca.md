# Segurança e isolamento entre negócios

Como o Avenly impede que um negócio alcance outro, quem abre cada rota e o que limita abuso. Decisão: D-246 em [`DECISIONS.md`](../migration/DECISIONS.md).

## Quem alcança cada rota

O BFF é a única API pública. Cada rota registrada tem uma classe, calculada da guarda que ela usa (`apps/bff/src/lib/route-access.ts`):

| Classe | Exige | Guarda |
| --- | --- | --- |
| `PUBLIC` | nada; lista fechada em `PUBLIC_ROUTES` (saúde, cadastro, login, logout, recuperar e redefinir senha, entrada da administração, área da cliente) | origem conferida nas de autenticação |
| `SESSION` | sessão válida, sem dado de negócio (aparência) | `requireAuth` |
| `TENANT` | sessão válida e o negócio dela; todo o app da profissional | `requireTenantContext` |
| `ADMIN` | administrador da plataforma: outra tabela, outro cookie, outra origem | `requireAdmin` |

Rota sem guarda e fora da lista pública **impede o serviço de subir**. Na agenda vale o mesmo (`shared/auth/route-access.ts`); na IA, toda rota exige credencial interna, menos saúde e webhook.

Hoje existe um papel dentro do negócio, a dona (`OWNER`). Outro papel é recusado até o produto definir equipe; o administrador da plataforma não é um papel de usuário.

**Guarda sempre pela rota resolvida** (`request.routeOptions.url`), nunca pelo texto da URL: o roteador decodifica `/%69nternal/` e aceita URL absoluta.

## Isolamento entre negócios

Quatro camadas, cada uma suficiente para o caso comum:

1. **O negócio vem da sessão.** O BFF resolve o vínculo do usuário autenticado e manda o negócio aos serviços internos com credencial própria. `tenantId` em corpo, query ou cabeçalho do navegador é ignorado.
2. **Toda consulta filtra por `tenantId`.**
3. **Chaves estrangeiras compostas** (`tenantId`, `id`) na IA e na agenda: o banco recusa ligar registros de negócios diferentes.
4. **Row-Level Security com `FORCE`** nas 75 tabelas de negócio dos três bancos.

Referência entre serviços não tem chave estrangeira: quem recebe o ID confere a posse no dono do dado antes de gravar (cliente na memória, serviço no conhecimento).

### Como o RLS recebe o negócio

`db-scope.ts`, igual nos três serviços:

- cada requisição nasce com o contexto vazio, e **sem contexto o banco não devolve nem aceita linha nenhuma**;
- a autenticação chama `setDbScope(tenantId)`; a administração e a fila de entrega, `openDbScope()`;
- o pool grava `app.tenant_id` na conexão ao entregá-la, sempre que o valor muda; uma transação fica com a mesma conexão;
- trabalho de fundo declara `withDbScope(ALL_TENANTS, …)` para varrer e `withDbScope(tenantId, …)` para tratar cada item. A IA responde dentro do negócio da mensagem;
- `isolatePrismaBatches` impede o Prisma de juntar leituras de negócios diferentes. Usa uma parte interna dele: se mudar numa atualização, o serviço recusa subir.

Leituras fora do negócio, de propósito: o vínculo do usuário com o negócio, a posse da instância de WhatsApp, o dono de um evento do webhook e o dono do link da área da cliente.

### Ao criar tabela, rota ou tarefa

- Tabela com `tenantId`: a migração liga RLS e `FORCE` e cria a política `tenant_isolation`, como em `20261230120000_tenant_isolation`. O ensaio reprova tabela sem isso.
- Rota nova entra sozinha no ensaio. Se tiver ID de um tipo novo, acrescente o exemplo em `victimId` e um corpo válido em `validBody`.
- Tarefa de fundo sem `withDbScope` não enxerga nada.
- Migração que lê ou grava dados roda com todos os negócios liberados (`prisma.config.ts`).

### Limites

Quem executar SQL livre com a conexão do serviço pode mudar `app.tenant_id`: o RLS protege contra consulta esquecida, não contra invasão do processo. As tabelas só do usuário (`User`, `UserSession`, `AppearancePreference`, `LegalAcceptance`, `PasswordResetToken`, `SupportAccess`, `UserActivityHour`) e as da administração não têm RLS.

## Entrada e abuso

| O quê | Limite |
| --- | --- |
| Qualquer rota | 300 por minuto por IP |
| Login | 10 por 15 min por IP e 10 erros por conta; depois a conta espera 1, 2, 4, 8 e até 15 min |
| Senha atual, na troca | a mesma contagem por conta |
| Cadastro | 60 por hora por IP |
| Recuperar senha | 5 por 15 min por IP e 3 e-mails por hora por conta |
| Redefinir senha | 20 por 15 min por IP |
| Área da cliente | 30 por minuto por IP; o aviso de acesso, 60 |
| Entrada da administração | 10 por 15 min por IP, mais a contagem por conta |

- A tentativa é contada **antes** de conferir a senha, para que simultâneas não passem juntas.
- O aparelho que já entrou tem contagem própria (cookie `avenly_device`, assinado, que não autentica nada): quem erra a senha de outra pessoa de propósito não a tranca.
- E-mail sem conta recebe a mesma resposta, no mesmo tempo, inclusive o bloqueio. O cadastro ainda diz que o e-mail já existe: é o que a pessoa precisa saber ali, e o limite por IP contém a varredura.
- Token de recuperação: aleatório, guardado como hash, 30 minutos, uso único. Trocar ou redefinir a senha encerra todas as sessões.
- Três contas bloqueadas na mesma hora abrem um problema na área administrativa e avisam por e-mail.
- O IP do cliente só vem de `X-Forwarded-For` se quem conectou for da rede interna (`trusted-proxy.ts`).

## Área da cliente (D-247)

`POST /v1/customer-area` é a única rota pública com dado de cliente. `POST /v1/referral-invite`, do convite (D-249), também é pública, mas só mostra o nome do negócio, o número dele e a oferta: de quem é o convite só sai o código falado, que leva o primeiro nome e já vai na mensagem que ela mesma manda (D-262). O código do convite fica no caminho (`/i/<código>`), para o WhatsApp montar a prévia, e por isso aparece em registro de acesso. Quem prova o acesso é o código do link pessoal, não uma sessão.

- **O link é `/c#<código>`.** O navegador não manda o que vem depois do `#` a servidor nenhum: o código não fica em registro de acesso nem em `Referer`. A página o envia no corpo da chamada.
- **O código não é guardado.** Ele é o HMAC (192 bits) do negócio, da cliente e da versão com `INTERNAL_SERVICE_TOKEN`; o banco tem só o hash. Trocar o link sobe a versão. **Trocar `INTERNAL_SERVICE_TOKEN` derruba todos os links**: cada um volta a existir, com outro código, quando a profissional o abrir de novo no perfil.
- **Credencial própria.** O BFF chama a agenda com o uso `customer-area`, que abre só `POST /internal/customer-area`, `POST /internal/customer-area/invite`, `POST /internal/customer-area/visit` e `POST /internal/customer-area/photo` (e `/choice`) e `POST /internal/customer-area/look`. A agenda descobre o negócio pelo código e lê o resto restrita a ele.
- **Lista fechada.** Sem preço, valor pago, dívida, telefone, observação, etiqueta, falta ou cancelamento. Serviço marcado como discreto e atendimento avulso saem como "Atendimento".
- **Mesma resposta (`404`)** para código inexistente ou trocado, cliente que saiu ou virou dependente, conta sem o cartão nem a indicação (D-250) e conta suspensa.
- **Nas mensagens, quem põe o link é o código.** O modelo de linguagem escreve uma marca; o histórico que volta para ele também tem a marca no lugar do endereço.
- A IA alcança só `/internal/loyalty/conversation`: lê o cartão de quem escreve pelo número, guarda prêmio para horário futuro e registra a saída. Dar selo e dar baixa são da profissional.
- **Visual da cliente (D-265).** `PUT /v1/customer-area/look` grava modelo e cor de uma lista fechada, com o mesmo link, 20 vezes por minuto por IP.
- **Foto da cliente (D-263).** `POST` e `PUT /v1/customer-area/photo` leem e trocam a foto com o mesmo link, 30 e 10 vezes por minuto por IP, só quando a profissional escolheu a foto da cliente. Só entra JPEG inteiro de até 220 KB; do WhatsApp, só JPEG, PNG ou WebP. O telefone usado na busca não sai do BFF.
- **Aviso de acesso (D-260).** `POST /v1/customer-area/visit` só grava partes e botões de uma lista fechada, e responde igual para qualquer código. A sessão do navegador, se houver, serve apenas para não contar a própria profissional. Sem IP, aparelho ou localização; uma linha por cliente a cada 30 minutos, no máximo; apagado depois de um ano. A IA não alcança a leitura.
- Fora o visual e a foto, a página é só leitura. O que mexe na agenda abre o WhatsApp, e lá quem pede é o número que mandou a mensagem.

## Arquivos, páginas e chamadas externas

- **Arquivo recebido pelo WhatsApp** tem o tipo que o remetente declarou. Só imagem comum, áudio, vídeo e PDF saem com o próprio tipo; o resto sai como download genérico.
- **Cabeçalhos:** a API proíbe moldura, script e cache; app e administração proíbem moldura e plugin e fixam a base e o destino dos formulários.
- **Endereços externos** são fixos em configuração. Mídia hospedada só é buscada em `EVOLUTION_MEDIA_ORIGIN`, vazia em produção.
- **ID com `.` ou `..`** é recusado antes de virar caminho interno.
- **Webhook:** token na query, conferido em tempo constante e antes de ler o corpo; evento repetido não tem efeito novo. O token não vai para o registro.
- **Registro:** sem senha, token nem cookie; identificador de requisição do cliente só com forma de identificador.

## Provas

- `scripts/tenant-isolation-rehearsal.mjs`, no `validate:integration`: três serviços reais, bancos com dono sem superusuário, dois negócios e todas as rotas. Rode sozinho com `BFF_TEST_DATABASE_URL` definido.
- `apps/scheduling-service/tests/integration/customer-area.integration.test.ts` e `apps/bff/tests/customer-area.test.ts`: o que a página pública mostra, para quem, e com que credencial.
- `apps/bff/tests/security*.test.ts`: limites, arquivo malicioso, cabeçalhos, proxy.
- `apps/ai-orchestrator/tests/security/internal-route-guard.test.ts`: toda rota interna, em três formas de URL.

As outras suítes de integração usam superusuário, que ignora RLS. Para rodá-las com o banco recusando, acrescente `?options=-c%20role%3D<papel>%20-c%20app.tenant_id%3D*` à URL.

## Senha temporária de suporte (D-259)

A administração entra numa conta pelo login normal, com uma senha gerada para ela (`lib/support-access.ts`).

- 80 bits sorteados, e só o hash no banco. Vale 15 minutos e é gasta numa instrução só: de duas entradas simultâneas, uma passa.
- As tentativas contam no mesmo limite do login, por IP e por conta.
- A sessão fica marcada com o administrador (`UserSession.supportAdminEmail`), dura uma hora e cai na requisição seguinte se ele sair de `ADMIN_EMAILS`.
- `assertSupportMay`, dentro de `requireAuth`, recusa com `403` as rotas que decidem de quem é a conta. Rota nova desse tipo entra em `OWNER_ONLY_ROUTES`.
- Quem tomar a sessão de um administrador consegue entrar nas contas, uma a uma e com registro. É mais um motivo para o segundo fator na administração, que ainda não existe.
