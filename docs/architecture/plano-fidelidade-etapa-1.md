# Plano técnico: Fidelidade, etapa 1

**Status:** proposta de 2026-12-29. **Nada implementado.** Quando a etapa for entregue, o que valer daqui vai para `visao-geral.md` e `seguranca.md`, e este arquivo sai.

Produto: [`08-Area-da-Cliente.md`](../product-vault/02-Fluxos/08-Area-da-Cliente.md) e D-247. Esta etapa entrega o cartão na área da cliente e a tela da profissional. Carteira do Google é a etapa 2; indicação, a etapa 3.

## O que o código já oferece

| Preciso de | Já existe |
| --- | --- |
| Saber que o atendimento aconteceu | `completeAppointmentWithin`, manual ou pelo `AutoCompleteLoop`, 30 minutos depois do fim |
| Desfazer selo de falta | `markNoShowWithin` é a única saída de um atendimento concluído, e não tem volta |
| Rotina em segundo plano | Laços com trava no banco, no próprio Scheduling |
| Isolamento | RLS por negócio, chaves compostas e rota sem guarda que impede o serviço de subir |
| Responsável e dependente | `CustomerRelation`, com situação confirmada |
| Prazo de volta | `Service.recurrenceIntervalDays` |
| Contexto da cliente para a IA | `GET /internal/customers/:id/ai-context` |
| Número para abrir o WhatsApp | `WhatsAppInstance.phoneNumber`, no BFF |

**Não existe ainda:**

- **logo do negócio**, nem envio ou guarda de arquivo;
- **plano Grátis ou Pro** no código: nada distingue os dois, então o recurso nasce disponível para todos;
- **página pública com dado de cliente**: hoje as rotas públicas são só entrada, cadastro e recuperação de senha.

## Decisões técnicas

### Selo por varredura, sem fila nova

Um laço no Scheduling, no molde do `AutoCompleteLoop`, procura atendimentos concluídos cujo dia já terminou no fuso do negócio e que ainda não têm selo. O estado já está no banco, então uma falha se resolve na varredura seguinte. Uma chave única por atendimento e tipo de selo impede duplicidade. Não precisa de fila nem de tabela de eventos.

O laço só considera atendimento **iniciado depois que o programa foi ligado**. Sem isso, uma importação com milhares de atendimentos antigos encheria os cartões de uma vez.

A falta desfaz o selo dentro da mesma transação de `markNoShowWithin`. Excluir o atendimento também desfaz.

### Extrato como fonte da verdade

O total de selos é sempre a soma do extrato, nunca um contador à parte.

### Regra congelada no cartão

Mudar a configuração cria uma nova versão do programa. O cartão aberto continua ligado à versão em que nasceu, e a próxima cartela usa a nova. Isso cumpre "cartão em andamento termina na regra antiga" sem tratamento especial.

### Link pessoal que não fica guardado

O link é `https://app.avenly.com.br/c/<código>`. O código é calculado com uma chave secreta do servidor a partir da cliente e de um número de versão; o banco guarda só o hash. Assim a profissional e a IA mostram o mesmo link quantas vezes for preciso, e um vazamento do banco não abre página nenhuma. Trocar o link aumenta a versão, e o antigo para de funcionar.

### Página pública com credencial própria

1. O navegador manda o código ao BFF, no corpo da chamada.
2. O BFF chama o Scheduling com uma credencial nova, só para isso. Ela abre uma única rota, de leitura.
3. O Scheduling acha o dono do código e responde com a lista fechada do que pode aparecer.
4. O BFF acrescenta o nome do negócio e o número do WhatsApp.

Código inválido, trocado ou de cliente excluída recebe a mesma resposta. A rota tem limite próprio por IP, não usa cookie, não entra em cache nem em busca, e o código não vai para o registro do servidor. A lista do que nunca aparece vira teste.

## Dados novos, no Scheduling

| Tabela | Guarda |
| --- | --- |
| `LoyaltyProgram` | Uma linha por versão da regra: meta, serviço do prêmio, serviços que contam, selo extra, dias em dobro, selos iniciais, aviso, validade do prêmio e cores |
| `LoyaltyCard` | Cartela da cliente, ligada à versão da regra. Uma aberta por cliente |
| `LoyaltyEntry` | Extrato: visita, volta no prazo, dia em dobro, inicial, ajuste, estorno e vencimento, com motivo e autor |
| `LoyaltyReward` | Prêmio liberado, validade, uso e em qual atendimento |
| `CustomerAreaLink` | Hash do código, versão e troca |

Todas com `tenantId`, chave composta, RLS com `FORCE` e entrada na exclusão da conta. Ajuste manual, uso de prêmio, mudança de regra e troca de link vão para o registro de atividade.

## Telas

| Onde | O que muda |
| --- | --- |
| Menu | "Retorno" vira "Fidelidade". A tela nova `/fidelidade` leva a Retorno e Cartão. As rotas `/retorno/*` continuam iguais |
| `/fidelidade/cartao` | Quantas têm cartão, perto do prêmio, prêmios a usar e previsão do mês |
| `/fidelidade/cartao/configurar` | Montagem com o cartão ao vivo, começando por um modelo do segmento |
| Perfil da cliente | Selos, prêmios, ajuste com motivo, copiar e trocar o link |
| Atendimento | "Tem prêmio", com "Usar", e "Completa o cartão hoje" |
| Início | As mesmas etiquetas na agenda do dia |
| `/c/<código>` | Área da cliente, fora da casca do app, leve e só de consulta |

**Usar o prêmio mexe no Faturamento.** Atendimento concluído sem valor final conta pelo preço combinado. Sem cuidado, a hidratação grátis entraria como faturada. Ao usar o prêmio, a tela propõe o valor final já sem ele, e a profissional confirma.

A previsão do mês soma só horários marcados e serviços de preço fixo.

## IA

- O contexto da cliente ganha selos, quanto falta e prêmios liberados. Vale para a dona do número e seus dependentes.
- Ela pode mandar o link quando a cliente pede ou depois de confirmar um horário, uma vez por cliente.
- Ela não dá selo, não libera nem usa prêmio.
- As mensagens prontas da página entram nos testes de conversa, inclusive a de quem pede para mexer no horário de outra pessoa.

## Entregas

Cada uma termina com testes e pode ir para a `main` sozinha. Sem programa ligado, nada muda para ninguém.

1. **Regras e dados:** tabelas, varredura, falta, prêmio e vencimento. Sem tela.
2. **Rotas da profissional:** contrato público, BFF e atividade.
3. **Tela da profissional:** menu, Cartão, montagem, perfil, atendimento e Início.
4. **Área da cliente:** link, credencial, rota pública e página.
5. **IA:** contexto, envio do link e mensagens prontas.
6. **Logo:** envio, limpeza e guarda da imagem. Até lá, o cartão usa o nome, as iniciais e a cor.

## Provas

- **Selo:** um por atendimento, mesmo com duas varreduras ao mesmo tempo; nenhum antes do fim do dia; falta e exclusão desfazem; atendimento importado não conta.
- **Prêmio:** duas tentativas de uso ao mesmo tempo valem uma; vencido não é usado; Faturamento não conta o serviço grátis.
- **Regra:** cartão aberto não muda quando a configuração muda.
- **Isolamento:** as rotas novas entram no `tenant-isolation-rehearsal.mjs`; código de um negócio nunca abre dado de outro.
- **Página:** teste que reprova preço, telefone, dívida, observação ou tag na resposta.
- **Telas:** celular, tablet e desktop, claro e escuro.
- **IA:** cenários novos sem rede e, com o gasto mostrado antes, uma rodada com o modelo de verdade.

## Fora desta etapa

- Carteira do Google, indicação e cobrança do plano Pro.
- QR Code no balcão e no cartão: a profissional já encontra a cliente pela busca. Volta com a Carteira do Google, que usa o código no cartão.
- Aviso ativo de selo novo. Sem carteira, a cliente vê na página ou na conversa.

## Regras de produto a confirmar

O código obriga a escolher, e a nota de produto não diz:

| Situação | Proposta |
| --- | --- |
| Até quando é "voltar no prazo" | Até 7 dias depois da data esperada |
| Dois atendimentos da mesma pessoa no mesmo dia | Um selo. Mãe e filho no mesmo dia: dois |
| Quando o cartão nasce | Na primeira visita depois de ligar o programa, ou quando o link é enviado |
| Falta marcada depois que o cartão completou | Prêmio não usado é cancelado; prêmio já usado fica |
| Volta no prazo e dia em dobro na mesma visita | Somam |
| Aviso de vencimento dos selos | Na página. Nenhum selo vence antes de 12 meses do lançamento |
