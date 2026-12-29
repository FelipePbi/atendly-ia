# Área da cliente: cartão fidelidade, marcar de novo e indicação

**Status:** ideia fechada com o usuário em 2026-12-29 ([[../../migration/DECISIONS#D-247|D-247]]). **Nada implementado.** Esta nota descreve só o produto; a parte técnica ainda não foi discutida.

"Cliente" aqui é quem a profissional atende, não quem assina a Avenly.

## Objetivo

Fazer a cliente voltar mais vezes e trazer gente nova, sem instalar aplicativo e sem criar senha. Três partes:

1. **Cartão fidelidade**, guardado na carteira do celular (Apple Wallet ou Google Wallet).
2. **Marcar de novo e remarcar**, sem precisar conversar no WhatsApp.
3. **Indique e ganhe.**

O cartão mora na carteira, mas a carteira não agenda. Por isso o cartão leva um link para uma página leve, a área da cliente, onde ela marca, vê os prêmios e indica.

A mensagem que chama a cliente de volta não faz parte desta ideia: já existe em [[02-Fluxos/06-Retorno-de-Clientes]], com aprovação da profissional, e continua como está.

## Decisões tomadas com o usuário

| Pergunta | Decisão |
| --- | --- |
| Horário marcado pela área da cliente | Entra direto na agenda, como a IA já faz |
| Quantos cartões por negócio | Um só |
| Validade dos selos | 12 meses sem visita, com aviso antes de vencer |
| Antecedência do aviso de vencimento | A profissional configura; vem preenchido com 30 dias |
| Validade do prêmio liberado | A profissional configura; vem preenchida com 90 dias |
| Selos extras | A profissional define ao criar o cartão; vem preenchido com 1 por voltar no prazo e 1 por indicação |
| Mudar a regra, desligar o cartão ou sair do Pro | Cartão em andamento termina na regra antiga; prêmio já liberado continua valendo |
| Plano | Pro |

## 1. Cartão fidelidade

### Montagem pela profissional

- Leva cerca de um minuto, com o cartão aparecendo ao vivo enquanto ela escolhe.
- Começa de um modelo pronto para o segmento dela, com logo e cores do negócio.
- **A meta de selos é sugerida pelo ritmo do serviço.** Com retorno a cada 21 dias, 10 selos levam cerca de 7 meses e 6 levam cerca de 4. O prazo vem da recorrência do serviço ([[01-Regras/02-Agenda-e-Agendamentos#Recorrência por serviço]]).
- **O custo do prêmio aparece na tela.** Exemplo: prêmio de R$ 60 depois de 6 visitas de R$ 90 equivale a 11% de desconto.
- **O prêmio é um serviço do catálogo**, então o tempo dele já é reservado na agenda.
- **Os selos extras são definidos na criação do cartão:** quantos por voltar no prazo e quantos por indicação.
- **Os prazos são dela:** com quanta antecedência avisar que os selos vão vencer e por quanto tempo vale o prêmio liberado.
- Tudo já vem preenchido com uma sugestão, para a montagem continuar rápida.

### Como a cliente ganha selo

- O selo é automático: atendimento concluído gera selo. Ninguém precisa ler QR Code.
- É **um selo por visita**, mesmo com vários serviços, e só nos serviços que a profissional escolheu.
- Não há valor mínimo. O valor final é opcional na Avenly, então a regra falharia sem ninguém perceber.
- A cliente pode começar com até 2 selos, em reconhecimento às visitas que já fez.
- O QR Code do cartão serve para encontrar a cliente e para atender quem veio sem horário.
- **Selo extra por voltar no prazo** do serviço: premia frequência, não só visita.
- **Selo em dobro nos dias fracos** que a profissional escolher: enche horário vazio sem baixar preço.
- **Cartão família:** a visita de quem tem responsável cadastrado soma no cartão da responsável ([[01-Regras/04-Clientes-e-Memoria#Relações entre clientes]]).

### Prêmio

- Cartão completo libera o prêmio, que fica ligado à cliente e vale pelo prazo que a profissional configurou.
- O prêmio aparece no próprio atendimento, e a profissional dá baixa ali. Cada prêmio é usado uma vez só.
- A IA conhece o cartão e pode usar isso na conversa: "falta 1 selo para sua hidratação". Ela não inventa prêmio nem promete o que não está liberado.

### Quando a regra muda

Se a profissional mudar a regra, desligar o cartão ou sair do Pro, a cliente não perde o que já ganhou: o cartão em andamento termina na regra antiga, e o prêmio já liberado continua valendo.

### Fraude

A cliente nunca carimba o próprio cartão, o que elimina a maior parte das fraudes. Para o resto:

| Caso | Regra |
| --- | --- |
| Falta que a profissional esqueceu de marcar | O atendimento é concluído sozinho 30 minutos depois do fim. Por isso o selo só sai no fim do dia, e marcar a falta depois remove o selo |
| Print ou cartão emprestado | Não vale nada: o prêmio está ligado à cliente e só a profissional dá baixa |
| Selo colocado ou tirado à mão | Exige motivo e fica no histórico |
| Cancelamento, falta ou remarcação | Não gera selo |

## 2. Marcar de novo e remarcar

- **"Marcar de novo"** repete o último serviço e mostra primeiro os horários de costume da cliente ([[02-Fluxos/06-Retorno-de-Clientes#3. Horários de costume da cliente]]).
- **Remarcar e cancelar** seguem as mesmas regras que a IA já respeita: antecedência mínima e máxima, bloqueios, reserva temporária do horário e política de cancelamento.
- O horário entra direto na agenda, sem esperar aprovação.
- Quem ainda não é cliente não marca por aqui: segue pelo WhatsApp, com a IA.

## 3. Indique e ganhe

1. A cliente compartilha o link dela.
2. A amiga toca no link, e o WhatsApp da profissional abre com uma mensagem pronta.
3. A IA atende já sabendo quem indicou e agenda normalmente.
4. Depois do **primeiro atendimento concluído** da amiga, a indicação vale.

**Recompensas:** quem indicou ganha selo no cartão, na quantidade definida na criação dele, e não um valor em reais, para existir uma moeda só. A amiga ganha um mimo na primeira visita, definido pela profissional.

**Regras:**

- clique, conversa ou horário só marcado não liberam nada;
- telefone que o negócio já atendeu não conta como indicação;
- ninguém indica a si mesma;
- vale o primeiro link que a amiga usou.

## Avisos e limites

- **Apple:** a orientação oficial proíbe usar o aviso de atualização do cartão para marketing. O cartão avisa só fatos dele, como "selo novo" e "prêmio liberado". Promoção não sai por esse canal.
- **Google:** no máximo 3 avisos em 24 horas.
- **WhatsApp:** o número do negócio não é oficial, e volume é risco de banimento. O link do cartão vai dentro de uma conversa já aberta, nunca em disparo.
- Cada cliente vê só a própria área. O link é pessoal.

## Ordem de entrega

1. Cartão fidelidade, com a página mínima.
2. Marcar de novo e remarcar.
3. Indique e ganhe.

## Fora por agora

Pontos, cashback, níveis, imagem de fundo no cartão, mais de um cartão por negócio e painel de números separado.

## Antes de lançar

A Política de Privacidade e os Termos precisam de texto novo sobre fidelidade e indicação.

## De onde veio

Plano inicial do usuário (Customer Hub) e observação de três produtos em 2026-12-29:

- **Voltei:** cartão no navegador; a profissional lê o QR Code ou a cliente encosta o celular numa tag. De lá vêm a montagem rápida com cartão ao vivo, os modelos por segmento e os selos de boas-vindas.
- **Torna:** cartão na Apple Wallet e na Google Wallet; a equipe lê o QR Code. De lá vem o cartão na carteira, sem aplicativo.
- **Booksy:** selo automático por atendimento, dentro do aplicativo deles.

O que não apareceu em nenhum dos três: selo extra por voltar no prazo, selo em dobro em dia fraco, IA que conhece o cartão e cartão família.

## Relacionado

- [[02-Fluxos/06-Retorno-de-Clientes]]
- [[01-Regras/02-Agenda-e-Agendamentos]]
- [[01-Regras/04-Clientes-e-Memoria]]
- [[05-Go-to-Market/02-Oferta-e-Planos]]
