# Cobranças

**Status:** implementada em 2026-12-27 ([[../../migration/DECISIONS#D-244|D-244]]).

A cliente foi atendida e não pagou, ou pagou só uma parte e prometeu o resto. Cobranças guarda quem deve, quanto e até quando, e ajuda a lembrar sem constranger.

## Anotar

- No atendimento que já começou, "Marcar que ficou devendo". O valor vem preenchido com o total; quem pagou uma parte tem só o resto anotado.
- Na tela de Cobranças, "Nova cobrança", para uma dívida que não veio da agenda.
- Prazo e observação são opcionais. Atendimento cancelado ou com falta não gera cobrança, e cada atendimento tem no máximo uma.

## Acompanhar

A lista traz primeiro a que vence antes, e sem prazo por último. Filtros: atrasadas, hoje, esta semana (até domingo, contando hoje), recebidas, nome da cliente e período do prazo.

A dívida também aparece:

- no Início, quando vence hoje ou já passou;
- no perfil da cliente;
- ao escolher a cliente num novo agendamento. É um lembrete: não impede de marcar.

## Receber

"Recebi" vem com o que falta. Menos que isso continua em aberto com o resto; o valor inteiro quita. Cancelar tira a cobrança da lista e não muda o atendimento.

Cobrança **não** é faturamento: o atendimento concluído conta no Faturamento mesmo sem pagamento.

## Mandar o lembrete

- Quem decide é a profissional, sempre. Nada sai sozinho por causa da data.
- Ela seleciona uma ou várias clientes, vê o texto pronto e pode mudar. Nome, valor e atendimento são trocados para cada uma.
- Sai uma mensagem por vez, com intervalo, pelo WhatsApp do negócio. A tela diz o que saiu e o que não saiu, e por quê.
- Quem está sem telefone fica de fora, e isso é dito antes de enviar.

## Quando a cliente responde

A IA segue a conversa sabendo da cobrança:

| Cliente diz | IA |
| --- | --- |
| "Já paguei" ou combina uma data | agradece e pergunta à profissional |
| Contesta ou se incomoda | passa a conversa para a profissional |
| Pede desconto ou parcelamento | não decide: passa para a profissional |
| Muda de assunto | atende normalmente, sem repetir a cobrança |

Ela nunca diz que o pagamento foi recebido: quem dá baixa é a profissional.

## Fora

Receber pelo Avenly, link de pagamento, juros, sinal e cobrança automática por data.
