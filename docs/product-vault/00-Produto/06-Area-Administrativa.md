---
title: Área Administrativa
aliases: [Admin, Administração da Avenly]
tags: [avenly, administracao]
status: vigente
---

# Área Administrativa

**Status:** implementada em 2026-12-29 ([[../../migration/DECISIONS#D-245|D-245]]).

É onde quem administra a Avenly acompanha a plataforma inteira. É um site à parte, com endereço e entrada próprios; a profissional nunca a vê e a conta dela nunca abre esta área.

Aqui, **usuário** é quem tem conta na Avenly. **Cliente** continua sendo a pessoa atendida pelo usuário.

## O que ela nunca mostra

Texto de conversa, nome ou telefone de cliente e valor faturado pelo negócio. São só contagens, custos e estado dos serviços. A exceção é [[#Entrar como usuário]], que abre o app da pessoa e deixa rastro. Do usuário aparecem nome, e-mail, nome do negócio e os quatro últimos dígitos do WhatsApp.

## Entrar

- Só os e-mails definidos no servidor. Tirar um e-mail de lá encerra o acesso na hora.
- Primeiro acesso e senha esquecida usam o mesmo caminho: um link por e-mail, que vale 30 minutos e uma vez. A resposta é igual para qualquer e-mail.
- A senha tem pelo menos 12 caracteres, com letras e números. A sessão dura 12 horas.

## Período

Toda tela tem o mesmo filtro: 1 dia (últimas 24 horas), 1 semana, 1 mês, 1 ano (12 meses) ou personalizado, de até dois anos. Ele vale para tudo abaixo dele, fica no endereço e segue ao trocar de tela. O que é estado de agora, e não do período, vem escrito como "agora" ou "hoje".

Os números comparam com o período anterior de mesma duração. As telas se atualizam sozinhas a cada 30 segundos enquanto a aba está à vista, e dizem a hora da última leitura.

## Telas

| Tela | Responde |
| --- | --- |
| Visão geral | O que precisa de atenção, quantos usuários existem e quantos usam, o que a IA fez e quanto custou, e onde as pessoas param entre o cadastro e o primeiro horário marcado pela IA |
| Usuários | Quem usa, quanto consome, quantas clientes atende. Busca, situação, ordem e o detalhe de cada um |
| Funções | Quem vê cada função do app, com liga e desliga para um ou vários |
| Consumo da IA | Custo por dia, por uso, por modelo e por usuário; tempo de resposta, erros e saldo |
| Saúde | Cada serviço agora e quanto ficou no ar; filas, rotinas, servidor e os problemas do período |
| WhatsApp | O número oficial, com o QR code para reconectar, e a conexão de cada usuário, com quedas e motivos |
| Registro | O que cada administrador fez |

**Usuário ativo** é quem abriu o app no período. **Clientes atendidas** são pessoas diferentes com atendimento concluído no período. **Mensagens da IA** são as respostas que ela escreveu; as que falharam no envio ou ficaram retidas pelo modo sandbox aparecem à parte, em "Mensagens que não saíram". Uma resposta pode custar mais de uma chamada ao modelo: consulta à agenda e revisão contam.

## Custo e saldo da IA

- O custo é medido chamada a chamada, com o preço de tabela do dia. Começa na data em que a medição entrou no ar: antes dela não há número, e a tela diz isso. O valor cobrado de verdade é o do painel da OpenAI.
- A OpenAI não informa o saldo. O administrador digita o que aparece no painel dela, e a tela desconta o que foi gasto depois e estima quantos dias restam. Sempre é chamado de **estimado**.
- "Testar agora" faz uma chamada mínima ao modelo de verdade. É a prova de que a chave vale e há crédito.

## Funções

Uma função nova do app começa desligada para todo mundo, e a administração escolhe quem a vê ([[../../migration/DECISIONS#D-248|D-248]]). Hoje existem três, ligadas separadas: **Cartão fidelidade**, **Indique e ganhe** ([[../../migration/DECISIONS#D-250|D-250]]) e **Retrospectiva** ([[../../migration/DECISIONS#D-267|D-267]]). A **área da cliente** aparece ao lado, mas ninguém a liga: ela existe com qualquer uma das duas primeiras, e a retrospectiva só aparece dentro dela. O detalhe da conta mostra também o **teste da Fidelidade**, só com números, sem nome de cliente.

- Liga e desliga em lote na tela Funções, ou para uma pessoa só no detalhe dela, que mostra quem mudou por último e quando.
- A mudança chega ao app em até um minuto, sem sair e entrar, e a pessoa recebe uma notificação.
- Desligar esconde a função e cala a IA, os lembretes e os retornos sobre ela. Nada é apagado: ligar de novo devolve tudo.
- Se um serviço não responder, a conta fica como estava, e a tela diz para quem não mudou.

## Inativar um usuário

Pede um motivo, que fica no registro. A partir daí:

- a pessoa sai em todos os aparelhos e não entra mais; depois da senha certa, a entrada diz que o acesso está pausado e com quem falar;
- a IA para de responder as clientes dela;
- nada sai para clientes: resposta, lembrete, retorno ou cobrança;
- nada é apagado.

Reativar devolve tudo como estava, inclusive a escolha de ter a IA ligada ou não. O que venceu enquanto estava inativo não é enviado depois. Se o serviço de IA não responder, nada muda e a tela pede para tentar de novo: a conta nunca fica parada pela metade.

Encerrar as sessões é outra ação: a pessoa sai de todos os aparelhos e pode entrar de novo.

## Entrar como usuário

Para ver o que a pessoa vê, dar suporte ou corrigir algo na conta dela ([[../../migration/DECISIONS#D-259|D-259]]). No detalhe do usuário, "Entrar como usuário" gera uma senha temporária, usada na entrada normal do app com o e-mail da pessoa.

- Vale 15 minutos, uma vez e só naquela conta. Gerar outra cancela a anterior; inativar o usuário ou encerrar as sessões também.
- Aparece uma única vez. O motivo é opcional e só a administração vê.
- Depois de entrar, o acesso dura uma hora. Um aviso fixo no app diz de quem é a conta e até quando, com "Sair da conta".
- A senha da pessoa não muda, e ela continua no app dela.
- O que for feito vale de verdade: uma mensagem enviada chega à cliente. Só ficam de fora trocar a senha, sair de todos os aparelhos e pedir ou cancelar a exclusão da conta.
- Fica no Registro quem gerou e quem entrou. A pessoa vê em Configurações › Atividade que a Avenly entrou, sem o nome nem o motivo. O que o suporte mudar aparece lá como feito por ela.
- Não conta como uso: a pessoa não vira "ativa" por causa do suporte.
- Tirar o e-mail do administrador do servidor encerra na hora os acessos que ele abriu.

Não existe uma senha única para todas as contas: quem a descobrisse abriria todas.

## Avisos

Um vigia confere tudo a cada minuto. Dois erros seguidos abrem um problema, e o administrador recebe um e-mail quando ele começa e outro quando termina. Ele acusa: serviço fora do ar, número oficial desconectado, crédito esgotado, saldo acabando (menos de US$ 1 ou de 5 dias), mensagem parada na fila, lembrete atrasado e disco quase cheio. A Visão geral mostra a mesma lista, mais os usuários com a IA ligada e o WhatsApp desconectado.

## Ideias que ficaram para depois

- Plano, assinatura e margem por usuário, quando houver cobrança ([[04-Referencia/03-Temas-Adiados]]).
- Limite de gasto de IA por usuário, com aviso antes de parar.
- Recado da Avenly dentro do app, para manutenção ou novidade.
- Usuário que parou de usar, para contato antes de perder.
- Segundo fator na entrada.

## Relacionado

- [[00-Produto/04-Navegacao-e-Modulos]]
- [[01-Regras/08-Privacidade-e-Retencao]]
- [[04-Referencia/01-Glossario]]
