# Área da cliente e Fidelidade: cartão, indicação e consulta

**Status:** ideia fechada com o usuário em 2026-12-29 ([[../../migration/DECISIONS#D-247|D-247]]). **Nada implementado.** Esta nota descreve só o produto. Da parte técnica, só as exigências da Apple e do Google para o cartão na carteira foram levantadas.

"Cliente" aqui é quem a profissional atende, não quem assina a Avenly.

## Objetivo

Fazer a cliente voltar mais vezes e trazer gente nova, sem instalar aplicativo e sem criar senha. São quatro partes:

1. **Cartão fidelidade**, que mora na área da cliente e pode ser guardado na Carteira do Google.
2. **Indique e ganhe**, com recompensa escolhida pela profissional.
3. **Área da cliente**, uma página pessoal só de consulta.
4. **Fidelidade**, o lugar da profissional dentro da Avenly.

A mensagem que chama a cliente de volta já existe em [[02-Fluxos/06-Retorno-de-Clientes]], com aprovação da profissional, e as regras dela continuam como estão.

## Decisões tomadas com o usuário

| Pergunta | Decisão |
| --- | --- |
| O que a cliente faz na área dela | Só consulta. Marcar, remarcar e cancelar abrem o WhatsApp com mensagem pronta, e a IA conduz |
| Valores na área da cliente | Não aparecem |
| Onde o cartão existe | Na área da cliente, para todas, e na Carteira do Google, para quem usa Android. Apple Wallet fora por agora |
| Quantos cartões por negócio | Um só |
| Validade dos selos | 12 meses sem visita, fixa para todas, com aviso antes de vencer |
| Antecedência do aviso de vencimento | A profissional configura; vem preenchida com 30 dias |
| Validade do prêmio liberado | A profissional configura; vem preenchida com 90 dias |
| Selo extra por voltar no prazo | A profissional define ao criar o cartão; vem preenchido com 1 |
| Recompensa da indicação | A profissional escolhe o que cada lado ganha |
| Mudar a regra, desligar o cartão ou sair do Pro | Cartão em andamento termina na regra antiga; prêmio já liberado continua valendo |
| Onde fica para a profissional | Tudo em **Fidelidade**: Retorno, Cartão e Indicações |
| Plano | Pro |

## 1. Cartão fidelidade

### Onde ele fica

- **O cartão completo mora na área da cliente** e funciona em qualquer celular. É a referência de selos e prêmios.
- **A Carteira do Google é uma cópia prática** para quem usa Android. Se ela falhar ou a cliente apagar o cartão de lá, nenhum selo se perde.
- No iPhone, a cliente usa a página. Ela não recebe aviso de carteira.
- O cartão leva o nome, a logo e as cores do negócio. Ao criar, a profissional autoriza a Avenly a usá-los no cartão: o Google exige essa autorização de quem emite em nome de outros.

### Montagem pela profissional

- Leva cerca de um minuto, com o cartão aparecendo ao vivo enquanto ela escolhe.
- Começa de um modelo pronto para o segmento dela, com logo e cores do negócio.
- **A meta de selos é sugerida pelo ritmo do serviço.** Com retorno a cada 21 dias, 10 selos levam cerca de 7 meses e 6 levam cerca de 4. O prazo vem da recorrência do serviço ([[01-Regras/02-Agenda-e-Agendamentos#Recorrência por serviço]]).
- **O custo do prêmio aparece na tela.** Exemplo: prêmio de R$ 60 depois de 6 visitas de R$ 90 equivale a 11% de desconto.
- **O prêmio é um serviço do catálogo**, então o tempo dele já é reservado na agenda.
- Selo extra por voltar no prazo, aviso de vencimento e validade do prêmio já vêm preenchidos com uma sugestão, para a montagem continuar rápida.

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
- **Um prêmio por visita:** cartão e indicação não se somam no mesmo atendimento.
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

## 2. Indique e ganhe

### Recompensa

A profissional define separadamente o que ganha quem indicou e o que ganha a amiga, com opção de prêmio igual para as duas:

- desconto em reais ou em porcentagem;
- serviço grátis ou com preço especial;
- selos no cartão, na quantidade que ela escolher;
- outro, em texto livre.

O programa funciona mesmo sem o cartão fidelidade ligado; só a opção de selos depende dele. A recompensa usa a mesma validade configurada para os prêmios do cartão.

### Três jeitos de registrar

1. **Link:** a cliente compartilha o link de indicação, a amiga toca e cai no WhatsApp do negócio, já identificada.
2. **Conversa:** a amiga escreve "a Maria me indicou". A IA anota e pede Sim ou Não à profissional.
3. **Na mão:** a profissional anota, pelo perfil de quem indicou ou pelo atendimento da amiga.

Os três caem na mesma lista. Quando uma cliente nova é atendida sem indicação registrada, o Início pergunta: "Ana veio pela primeira vez. Alguém indicou?"

### Regras

- a recompensa só libera depois do **primeiro atendimento concluído** da amiga: clique, conversa ou horário só marcado não valem;
- telefone que o negócio já atendeu não conta como indicação;
- ninguém indica a si mesma;
- vale a primeira indicação registrada;
- indicação esquecida pode ser anotada até 30 dias depois da primeira visita;
- não há limite de indicações por cliente.

## 3. Área da cliente

Uma página para cada cliente, aberta por um link só dela, com a marca do negócio. **É só consulta: nada na agenda muda por ali.**

### O que ela vê

Nesta ordem:

1. próximos horários: serviço, dia e hora;
2. cartão: selos, quanto falta, prêmios liberados e, no Android, o botão de guardar na Carteira do Google;
3. marcar de novo;
4. indicações: a oferta, o botão de convidar e, de cada amiga, só o primeiro nome e se já veio;
5. histórico: serviço e data.

A responsável vê também os horários de quem depende dela.

### O que nunca aparece

Preço, valor pago, dívida, telefone, observações e tags. A oferta da indicação ("10% de desconto") aparece, porque é o convite, e não um valor da cliente.

### Marcar, remarcar e cancelar

O botão abre o WhatsApp do negócio com a mensagem pronta, para a cliente só enviar:

> Oi, Studio Bella! Quero marcar minha manutenção de novo.

> Oi, Studio Bella! Preciso remarcar minha manutenção de sexta, 15/01, às 17h30.

- A IA reconhece o pedido, sugere os horários e conclui pela conversa, com as regras de sempre ([[02-Fluxos/03-Fluxos-de-Agendamento]]), começando pelos horários de costume ([[02-Fluxos/06-Retorno-de-Clientes#3. Horários de costume da cliente]]).
- **Quem pede é o número que mandou a mensagem, não o que o texto diz.** Alguém com o link da Maria não consegue mexer no horário da Maria pelo próprio celular.
- A página não mostra horários livres.
- Com a IA pausada ou desligada, a mensagem chega à profissional como qualquer outra.

### O link

- É pessoal e impossível de adivinhar. A profissional pode trocar o link, e o antigo para de funcionar.
- Quem tiver o link consegue ver a página. Por isso ela não mostra nada além do que está acima.
- O link de indicação é **outro** e não mostra nada da cliente.
- Chega à cliente pela IA depois de um horário confirmado, pelo QR Code do balcão ou pelo botão no perfil dela. Nunca em disparo em massa.

## 4. Fidelidade: a área da profissional

O destino "Retorno" do menu passa a se chamar **Fidelidade** e reúne Retorno, Cartão e Indicações, em vez de o menu ganhar mais um item.

### Cartão

- quantas clientes têm cartão, quem está perto do prêmio e quais prêmios falta usar;
- em cada cliente, os selos e, se houver horário marcado, o dia em que ela completa;
- **previsão:** "Em janeiro, 5 prêmios devem sair: cerca de 4 horas e R$ 300", calculada pelos horários já marcados;
- quem está perto e sem horário tem o botão "Chamar", com a aprovação, o ritmo e os limites do Retorno;
- as configurações do cartão.

### Indicações

- quem mais indicou, quem veio por quem e em que ponto está cada indicação;
- quanto as clientes indicadas já faturaram;
- "Anotar indicação" e as configurações da recompensa.

### Nas telas que já existem

| Tela | O que entra |
| --- | --- |
| Perfil da cliente | Selos, prêmios, quem ela indicou, por quem veio e o link da área |
| Atendimento | "Tem prêmio", com o botão de usar; "Completa o cartão hoje"; "Veio por indicação de" |
| Início | Só o que pede ação: as etiquetas na agenda do dia e a pergunta da indicação |

Ranking e totais ficam fora do Início, que responde "tem alguma coisa que eu preciso fazer agora?" ([[00-Produto/04-Navegacao-e-Modulos#Home]]).

## Avisos e limites

- **O cartão avisa só fatos dele**, como "selo novo" e "prêmio liberado". Promoção não sai por esse canal.
- **Google:** no máximo 3 avisos em 24 horas, e pode limitar quem exagera. A conta de emissor passa por análise antes de o cartão chegar ao público; até lá, só contas de teste. O prazo da análise não é publicado.
- **WhatsApp:** o número do negócio não é oficial, e volume é risco de banimento. Aqui quem começa a conversa é a cliente.

## Ordem de entrega

1. Cartão fidelidade na área da cliente, com a tela da profissional.
2. Cartão na Carteira do Google.
3. Indique e ganhe.

Marcar e remarcar deixaram de ser uma etapa própria: são botões que abrem o WhatsApp, e entram junto com a área da cliente.

## Fora por agora

**Apple Wallet**, decidido em 2026-12-29. O contrato da Apple exige que o cartão saia sob a marca de quem assina e proíbe assinar cartão de terceiro. Não está claro se uma plataforma pode emitir para vários negócios: a mesma pergunta, feita no fórum da Apple em dezembro de 2026, estava sem resposta. A Apple pode revogar o certificado a qualquer momento, e os cartões já salvos parariam de funcionar direito. Para retomar, o primeiro passo é uma resposta por escrito da Apple. Custo previsto: US$ 99 por ano.

Também ficam fora: agendamento dentro da página, pontos, cashback, níveis, imagem de fundo no cartão e mais de um cartão por negócio.

## Antes de lançar

A Política de Privacidade e os Termos precisam de texto novo sobre fidelidade, indicação e a página da cliente.

## De onde veio

Plano inicial do usuário (Customer Hub) e observação de três produtos em 2026-12-29:

- **Voltei:** cartão no navegador; a profissional lê o QR Code ou a cliente encosta o celular numa tag. De lá vêm a montagem rápida com cartão ao vivo, os modelos por segmento e os selos de boas-vindas.
- **Torna:** cartão na Apple Wallet e na Google Wallet; a equipe lê o QR Code. De lá vem a ideia do cartão na carteira, sem aplicativo.
- **Booksy:** selo automático por atendimento, dentro do aplicativo deles.

O que não apareceu em nenhum dos três: selo extra por voltar no prazo, selo em dobro em dia fraco, IA que conhece o cartão, cartão família e previsão de prêmios pela agenda.

## Relacionado

- [[02-Fluxos/06-Retorno-de-Clientes]]
- [[02-Fluxos/03-Fluxos-de-Agendamento]]
- [[01-Regras/04-Clientes-e-Memoria]]
- [[05-Go-to-Market/02-Oferta-e-Planos]]
