---
title: Refinamento da Fidelidade
aliases: [Pesquisa Fidelidade, Por que da Fidelidade]
tags: [avenly, fidelidade, pesquisa, decisoes]
status: referencia
---

# Refinamento da Fidelidade

Registro de como a ideia foi construída em 2026-12-29: o ponto de partida, a pesquisa, cada pergunta respondida e o que mudou no caminho. **A regra vigente está em [[02-Fluxos/08-Area-da-Cliente]]**; se houver diferença, vale ela.

## Ponto de partida

O usuário trouxe um plano chamado Customer Hub, com cartão fidelidade, reagendamento automático e Indique e Ganhe, e dois sites de inspiração (Voltei e Torna). A parte de arquitetura do plano foi ignorada a pedido dele.

O que o plano pedia e já existia:

- **lembrete automático de retorno:** é o [[02-Fluxos/06-Retorno-de-Clientes]], com aprovação da profissional;
- **prazo de volta por serviço:** é a recorrência do serviço;
- **conversa da IA depois do convite:** já faz parte do Retorno.

## O que os outros fazem

Lido nos sites em 2026-12-29. No Voltei, o assistente pede WhatsApp e e-mail no segundo passo e não foi preenchido; o resto veio dos textos públicos do site.

| | Voltei | Torna | Booksy |
| --- | --- | --- | --- |
| Onde fica o cartão | Navegador, com atalho na tela inicial | Apple Wallet e Google Wallet | Aplicativo deles |
| Como dá selo | A profissional lê o QR Code ou digita o código; ou a cliente encosta o celular numa tag em até 60 segundos | A equipe lê o QR Code pelo celular | Automático por atendimento |
| Contra fraude | Só o estabelecimento carimba; histórico com motivo; prêmio pendente trava novo selo | Espera mínima entre selos; PIN por pessoa; registro de quem deu | Valor mínimo por atendimento |
| Outros recursos | Selos de boas-vindas, modelos por segmento | Pontos, cashback, níveis, aviso por proximidade, convite de amiga, avaliação no Google, relatório semanal | Aviso de recompensa ganha |
| Cobrança | Pagamento único | A partir de € 13,90 por mês | Incluído na assinatura |

**Aproveitado:** montagem rápida com cartão ao vivo, selos iniciais, aviso de "falta 1".

**Diferente dos três:** selo extra por voltar no prazo, IA que conhece o cartão, cartão família e previsão de prêmios pela agenda.

**Por que selos iniciais:** num estudo com um lava-rápido, 34% completaram o cartão de 10 que já vinha com 2 selos, contra 19% do cartão de 8 vazio, com o mesmo esforço. O efeito depende de haver um motivo para os selos; aqui, são as visitas que a cliente já fez.

## Carteira do celular

| | Apple | Google |
| --- | --- | --- |
| Conta | Apple Developer Program | Conta de emissor da Google Wallet |
| Custo | US$ 99 por ano | Nenhuma taxa encontrada nas páginas oficiais, nem frase dizendo que é grátis |
| Quem se inscreve | Empresa, com D-U-N-S (até 5 dias úteis, mais 2 para chegar à Apple), ou pessoa física, que é o caminho do empresário individual | Pessoa ou empresa, com perfil de negócio e de pagamentos |
| Aprovação | Verifica a conta; pode revisar ou revogar um cartão a qualquer momento | Analisa antes de liberar ao público, sem prazo publicado |
| Emitir para vários negócios | Sem resposta clara; o contrato proíbe assinar cartão de terceiro | Previsto nos termos, com autorização de cada negócio |
| Avisos | A orientação de design proíbe marketing no aviso do cartão | Até 3 em 24 horas |

**Decisão:** Google na segunda etapa, Apple fora por agora. O motivo completo está em [[02-Fluxos/08-Area-da-Cliente#Fora por agora]].

## Perguntas e respostas

Todas aceitas pelo usuário.

### Objetivo e participação

1. **Qual dor vem primeiro?** Cliente que some ou demora a voltar. Por isso o cartão vem antes da indicação.
2. **Como saber que deu certo?** A cliente volta em menos dias, comparada com ela mesma antes.
3. **Quem entra?** Todas, sozinhas. Pedir aceite é um passo em que muita gente para.
4. **O prêmio sai sozinho?** Não, junto de um serviço pago. Sozinho, ocuparia um horário inteiro sem entrar dinheiro.
5. **Quantos jeitos de ganhar selo?** Dois: visita e volta no prazo. Dia em dobro atrai mais quem já viria.
6. **Como a cliente lembra do cartão?** Uma linha no lembrete que já sai. Página que ninguém abre não traz ninguém de volta.

### Selos e prêmio

7. **Qual meta?** 10. Com o selo extra, meta 6 acabaria em 3 visitas e o prêmio custaria 22%.
8. **Selos iniciais?** Até 2, só no primeiro cartão e só para quem já era cliente. (Desde 31/12/2026, 1 só: D-280.)
9. **O que é "no prazo"?** Até 7 dias depois da data esperada, ou antes. Adiamento pela profissional não tira o selo.
10. **Visita com prêmio dá selo?** Sim, se teve serviço pago.
11. **Quando se decide usar o prêmio?** No agendamento, para reservar o tempo.
12. **De quem é o cartão da criança?** Da responsável, com um selo por pessoa atendida.
13. **A linha do lembrete sai sempre?** Sim; o link, só em três momentos. A profissional pode desligar a linha.

### Indicação e área da cliente

14. **Quando a amiga recebe?** Já na primeira visita. Quem indicou, depois dela.
15. **Qual recompensa vem pronta?** Desconto em reais, igual para as duas: se entende na hora e tem custo fixo.
16. **Prêmio e indicação juntos?** A cliente escolhe um por visita; o outro fica guardado.
17. **"A Maria me indicou", e há quatro Marias?** A profissional resolve. A IA não lista nomes nem confirma quem é cliente.
18. **A cliente vê o nome da amiga?** Não, só a quantidade.
19. **Quanto do histórico aparece?** As 10 últimas visitas. Serviço íntimo aparece como "Atendimento".
20. **A área existe sem cartão nem indicação?** Não: repetiria o lembrete.
21. **Como sair do programa?** Pelo WhatsApp, com link discreto na página.

### Profissional e lançamento

22. **O que ela vê primeiro?** Prêmios a usar e quem está a 1 visita.
23. **Como chamar quem está perto?** Pelo Retorno, sem um terceiro tipo de mensagem.
24. **O prêmio pode ser desconto?** Sim, serviço ou desconto em reais. Quem faz só cílios pode não ter outro serviço para dar.
25. **Quantas perguntas para montar?** Três passos; o resto em "Ajustes".
26. **Logo na primeira versão?** Não. Entra com a Carteira do Google. *(Antecipada a pedido do usuário em 2026-12-30, [[../../migration/DECISIONS#D-252|D-252]]. O visual virou estúdio, também a pedido dele, na [[../../migration/DECISIONS#D-254|D-254]].)*
27. **Desligar encerra os cartões?** Não. Impede cartão novo, e a tela avisa quantos ainda podem completar.
28. **Casos de borda.** Falta tardia cancela só prêmio não usado; mesma pessoa no mesmo dia ganha 1 selo; vencimento aparece na página e no lembrete.
29. **Como avisar as clientes atuais?** Sem disparo. Texto pronto para a profissional postar.
30. **Como é o teste?** Uma conta, 4 meses, meta de voltar 10% mais cedo.

## O que mudou no caminho

| Antes | Agora | Por quê |
| --- | --- | --- |
| Marcar pela página, direto na agenda, depois com código de confirmação | Página só de consulta; marcar abre o WhatsApp | Quem tivesse o link mexeria na agenda da cliente |
| Indicação paga só em selo | A profissional escolhe | Pedido do usuário |
| Apple e Google juntos | Só Google, na segunda etapa | Contrato da Apple |
| Meta de 6 selos | Meta de 10 | A conta de 11% ignorava os selos extras |
| Nome da amiga na página | Só a quantidade | Contaria a outra pessoa que ela foi atendida |
| Só o nome de quem indicou, para a profissional conferir | Código pessoal (`MARIA4821`), e o nome quando não houver | Resolve "qual Maria?" na hora; pedido do usuário |
| Link do convite direto para o WhatsApp | Página com a oferta e um botão | A amiga vê o que ganha antes, e trocar de número não quebra o convite |
| Recompensa da amiga depois da primeira visita | Já na primeira visita | É o que a convence a vir |
| Selo em dobro em dia fraco | Fora | Regras demais para explicar no balcão |
| Teste de 3 meses | 4 meses | Ninguém chegaria a usar um prêmio |

## Fontes

- Voltei: <https://www.voltei.app/criar-cartao> e <https://www.voltei.app/privacidade>
- Torna: <https://tornaclub.com/pt/com-funciona> e <https://tornaclub.com/pt/preus>
- Booksy: <https://biz.booksy.com/es-es/funcionalidades/tarjetas-de-fidelidad-digitales>
- Contrato da Apple: <https://developer.apple.com/support/terms/apple-developer-program-license-agreement/>
- Inscrição na Apple: <https://developer.apple.com/programs/enroll/> e <https://developer.apple.com/br/help/account/membership/D-U-N-S/>
- Orientação de design da Apple Wallet: <https://developer.apple.com/design/human-interface-guidelines/wallet>
- Pergunta sem resposta no fórum da Apple: <https://developer.apple.com/forums/thread/864304>
- Termos da Google Wallet: <https://developers.google.com/wallet/terms-of-service>
- Liberação da Google Wallet: <https://developers.google.com/wallet/retail/loyalty-cards/test-and-go-live/request-publishing-access>
- Avisos da Google Wallet: <https://developers.google.com/wallet/retail/loyalty-cards/use-cases/trigger-push-notifications>
- Estudo dos selos iniciais (Nunes e Drèze, 2006), por resumo de terceiros: <https://www.coglode.com/nuggets/endowed-progress-effect>

## Relacionado

- [[02-Fluxos/08-Area-da-Cliente]]
- [[02-Fluxos/06-Retorno-de-Clientes]]
- [[04-Referencia/03-Temas-Adiados]]
