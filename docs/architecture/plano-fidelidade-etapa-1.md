# Plano técnico: Fidelidade, etapa 1

**Status:** entregas 1 a 6 implementadas em 2026-12-29 (a medição, em D-250). Quando a etapa for entregue, o que valer daqui vai para `visao-geral.md` e `seguranca.md`, e este arquivo sai.

Produto: [`08-Area-da-Cliente.md`](../product-vault/02-Fluxos/08-Area-da-Cliente.md) e D-247. Esta etapa entrega cartão, área da cliente e tela da profissional, para uma conta em teste por 4 meses. A Carteira do Google é a etapa 2; a logo foi entregue em 2026-12-30 (D-252); indicação, a etapa 3, entregue em 2026-12-29 (D-249).

## O que o código já oferece

| Preciso de | Já existe |
| --- | --- |
| Saber que o atendimento aconteceu | `completeAppointmentWithin`, manual ou pelo `AutoCompleteLoop`, 30 minutos depois do fim |
| Desfazer selo de falta | `markNoShowWithin` é a única saída de um atendimento concluído, e não tem volta |
| Rotina em segundo plano | Laços com trava no banco, no próprio Scheduling |
| Isolamento | RLS por negócio, chaves compostas e rota sem guarda que impede o serviço de subir |
| Responsável e dependente | `CustomerRelation`, com situação confirmada |
| Prazo de volta | `Service.recurrenceIntervalDays` |
| Quem remarcou, e de que data | `AppointmentEvent` do tipo `RESCHEDULED`, com origem e antes/depois |
| Prêmio junto de outro serviço | Atendimento já aceita vários serviços, cada um com o preço congelado |
| Linha no lembrete | Mensagem montada em `notification-message.ts`, na IA |
| Contexto da cliente para a IA | `GET /internal/customers/:id/ai-context` |
| Número para abrir o WhatsApp | `WhatsAppInstance.phoneNumber`, no BFF |

**Não existe ainda:**

- logo do negócio, nem envio ou guarda de arquivo (entregue depois, na D-252);
- plano Grátis ou Pro no código;
- página pública com dado de cliente: hoje as rotas públicas são só entrada, cadastro e recuperação de senha.

## Decisões técnicas

### Uma conta em teste

A administração libera a Fidelidade por conta (D-248). Sem ela, as rotas respondem como inexistentes, o menu continua "Retorno" e nenhum lembrete muda.

### Selo por varredura, sem fila nova

Um laço no Scheduling, no molde do `AutoCompleteLoop`, procura atendimentos concluídos cujo dia já terminou no fuso do negócio e que ainda não têm selo. O estado já está no banco, então uma falha se resolve na varredura seguinte. Chaves únicas impedem duplicidade: uma por atendimento e tipo de selo, e uma visita por pessoa atendida por dia. Não precisa de fila nem de tabela de eventos.

O laço só considera atendimento **iniciado depois que o programa foi ligado**. Sem isso, uma importação com milhares de atendimentos antigos encheria os cartões de uma vez. O passado entra só pelo selo inicial, 1 por cliente (D-280).

A falta desfaz os selos dentro da mesma transação de `markNoShowWithin`. Excluir o atendimento também desfaz. Se isso tirar um cartão da meta, o prêmio não usado é cancelado; o já usado fica.

### Volta no prazo

A data esperada é a última visita concluída do serviço mais o prazo dele. Conta quem vem até 7 dias depois. Se a profissional adiou o horário, vale a primeira data, lida do histórico de remarcação. Remarcação feita pela IA a pedido da cliente não tem essa proteção.

### Extrato como fonte da verdade

O total de selos é sempre a soma do extrato, nunca um contador à parte.

### Regra congelada no cartão

Mudar a configuração cria uma nova versão do programa. O cartão aberto continua ligado à versão em que nasceu, e o próximo usa a nova. Desligar o programa só impede cartão novo.

### Prêmio e Faturamento

- **Serviço:** entra no atendimento como mais um serviço, com preço combinado zero. Reserva o tempo na agenda e não infla o Faturamento, que lê o preço congelado.
- **Desconto:** ao usar, a tela propõe o valor final já descontado, e a profissional confirma.
- Prêmio marcado num horário fica reservado para ele. Cancelar o horário devolve o prêmio, com a validade original.

### Link pessoal que não fica guardado

O link é `https://app.avenly.com.br/c#<código>`: depois do `#`, o código não chega a registro de servidor nenhum. O código é calculado com uma chave secreta do servidor a partir da cliente e de um número de versão; o banco guarda só o hash. Assim a profissional e a IA mostram o mesmo link quantas vezes for preciso, e um vazamento do banco não abre página nenhuma. Trocar o link aumenta a versão, e o antigo para de funcionar.

### Página pública com credencial própria

1. O navegador manda o código ao BFF, no corpo da chamada.
2. O BFF chama o Scheduling com uma credencial nova, só para isso. Ela abre uma única rota, de leitura.
3. O Scheduling acha o dono do código e responde com a lista fechada do que pode aparecer.
4. O BFF acrescenta o nome do negócio e o número do WhatsApp.

Código inválido, trocado, de cliente excluída ou que saiu do programa recebe a mesma resposta. A rota tem limite próprio por IP, não usa cookie, não entra em cache nem em busca, e o código não vai para o registro do servidor.

## Dados novos, no Scheduling

| Tabela | Guarda |
| --- | --- |
| `LoyaltyProgram` | Uma linha por versão da regra: meta, prêmio (serviço ou desconto), serviços que contam, selo extra, aviso, validade, linha no lembrete e cor |
| `LoyaltyCard` | Cartão da cliente, ligado à versão da regra. Um aberto por cliente |
| `LoyaltyEntry` | Extrato: visita, volta no prazo, inicial, ajuste, estorno e vencimento, com motivo e autor |
| `LoyaltyReward` | Prêmio liberado, validade, reserva, uso e em qual atendimento |
| `CustomerAreaLink` | Hash do código, versão e troca |
| `CustomerAreaPhoto` | Foto que a cliente pôs na página, ou a escolha de não mostrar (D-263) |
| `CustomerAreaVisit` | Acesso à página: quando, partes vistas e botões tocados (D-260) |

A situação da cliente (saiu, foi tirada, voltou) ficou em colunas de `Customer`. Os momentos em que o link já foi no lembrete ficam em `CustomerAreaLink.announced`.

`Service` ganha a marca "aparece só como Atendimento". Todas as tabelas têm `tenantId`, chave composta, RLS com `FORCE` e entrada na exclusão da conta. Ajuste manual, uso de prêmio, mudança de regra, saída do programa e troca de link vão para o registro de atividade.

## Telas

| Onde | O que muda |
| --- | --- |
| Menu | Na conta em teste, "Retorno" vira "Fidelidade". As rotas `/retorno/*` continuam iguais |
| `/fidelidade` | Prêmios a usar e quem está a 1 visita; depois, a previsão do mês |
| `/fidelidade/cartao` | Montagem em três passos, com cartão ao vivo e custo; "Ajustes"; texto pronto para postar |
| Perfil da cliente | Selos, prêmios, ajuste com motivo, tirar do programa, copiar e trocar o link |
| Atendimento | "Tem prêmio", com "Usar", e "Completa o cartão hoje" |
| Início | As mesmas etiquetas na agenda do dia |
| `/c#<código>` | Área da cliente, fora da casca do app, leve e só de consulta |

A previsão do mês soma só horários marcados e serviços de preço fixo.

## IA, lembrete e Retorno

- **Contexto da cliente:** selos, quanto falta e prêmios liberados, da dona do número e de seus dependentes.
- **Agendamento:** a IA oferece o prêmio e reserva o tempo dele junto do serviço pago. Com mais de um, avisa qual vence primeiro.
- **Lembrete:** ganha a linha de selos. O link sai só na primeira vez, a 1 visita do prêmio e quando ele libera.
- **Retorno:** quem está a 1 visita leva a linha do prêmio na mensagem. Ritmo, aprovação e limites não mudam.
- **Saída:** "não quero mais participar" tira a cliente do programa na hora.
- A IA não dá selo, não libera prêmio nem dá baixa.

## Entregas

Cada uma termina com testes e pode ir para a `main` sozinha.

1. **Regras e dados** (feita)**:** tabelas, varredura, prazo, falta, prêmio e vencimento. Sem tela.
2. **Rotas da profissional** (feita)**:** trava da conta em teste, contrato público, BFF e atividade.
3. **Tela da profissional** (feita)**:** menu, Fidelidade, montagem, perfil, atendimento e Início.
4. **Área da cliente** (feita)**:** link, credencial, rota pública e página.
5. **Conversa** (feita)**:** IA, lembrete, Retorno e saída do programa. O modelo escreve `[link do cartao]` e o código troca pelo endereço na hora de gravar: ele nunca vê nem escreve o link. O prêmio aceito fica no estado da conversa por 2 dias e entra sozinho na consulta e no agendamento.
6. **Medição do teste:** intervalo entre visitas de cada cliente, antes e depois.

## Provas

- **Selo:** um por visita, mesmo com duas varreduras ao mesmo tempo; nenhum antes do fim do dia; falta e exclusão desfazem; atendimento importado não conta; mãe e filho no mesmo dia dão 2.
- **Prazo:** 7 dias depois conta, 8 não; adiamento pela profissional preserva o selo.
- **Prêmio:** duas tentativas de uso ao mesmo tempo valem uma; vencido não é usado; dois no mesmo atendimento são recusados; Faturamento não conta o serviço grátis.
- **Regra:** cartão aberto não muda quando a configuração muda ou o programa é desligado.
- **Conta em teste:** fora da lista, nenhuma rota, tela ou mensagem muda.
- **Isolamento:** as rotas novas entram no `tenant-isolation-rehearsal.mjs`; código de um negócio nunca abre dado de outro.
- **Página:** teste que reprova preço, telefone, dívida, observação, tag ou nome de serviço marcado como íntimo.
- **Telas:** celular, tablet e desktop, claro e escuro.
- **IA:** cenários novos sem rede, inclusive quem pede para mexer no horário de outra pessoa. Com o gasto mostrado antes, uma rodada com o modelo de verdade.

## Medição

Para cada cliente com cartão, comparar o intervalo médio entre visitas antes de ligar o programa com o de depois, e mostrar a cliente do meio (D-250). Entram só clientes com pelo menos duas visitas antes. A meta é voltar 10% mais cedo. Com poucas clientes o resultado é indício, não prova.

## Fora desta etapa

Carteira do Google, cobrança do plano Pro, QR Code, selo em dobro e disparo de lançamento.
