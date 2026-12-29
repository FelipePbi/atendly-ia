# AGENTS.md — AI Orchestrator

## Fonte de produto

Leia `../../docs/product-vault/01-Regras/03-IA-e-Conversas.md`, `04-Clientes-e-Memoria.md`, `05-WhatsApp.md` e os fluxos relacionados antes de alterar comportamento da IA.

## Identidade

- Avenly é a plataforma.
- A automação é chamada de `IA`.
- Não criar nome/persona própria.
- Se cliente perguntar se está falando com uma pessoa, responder com transparência que é uma assistente virtual do negócio.

## Estilos vigentes

1. `Profissional`
2. `Equilibrada` — padrão
3. `Descontraída`

No estilo Descontraído são permitidas informalidades naturais como `Oiii`, `confirmadoo`, `fechouu`, sem copiar erros aleatórios.

## Guardrails conversacionais

- não inventar preço, serviço, disponibilidade ou política;
- não confirmar operação antes de conclusão real;
- não negociar desconto;
- não criar encaixe fora da disponibilidade;
- não responder com conhecimento geral quando informação material do negócio não estiver cadastrada;
- preservar contexto quando cliente muda de assunto;
- reavaliar estado ao retomar depois de atendimento humano;
- não enviar “só um instante enquanto consulto” como rotina.

## Conversas

Categorias:

- Comercial
- Não classificadas
- Pessoal

Estados operacionais visíveis:

- IA atendendo
- Aguardando você
- Você atendendo

Contato em `Ignorar IA` não deve ser atendido/processado pela IA.

Quando humano envia mensagem manual, IA pausa naquela conversa. Canal, status e lista de transmissão não viram conversa.

Nova sessão após aproximadamente 24h pode voltar à IA quando aplicável.

## Mensagem ambígua

Exemplo: `Oi`.

- não responder imediatamente;
- aguardar contexto por cerca de 2 minutos;
- mensagens ainda ambíguas podem prolongar a espera até aproximadamente 5 minutos desde a primeira;
- depois, uma saudação neutra pode ser enviada;
- se ficar claro que é pessoal, IA sai de cena.

## Handoff

Handoff quando:

- cliente pede humano;
- não há confiança suficiente;
- há negociação de preço, ou exceção que não se resolve com um sim ou não;
- informação crítica não está cadastrada;
- imagem exige interpretação;
- há falha operacional;
- ameaça/assédio persistente;
- regra do serviço exige humano.

Pedido fora do padrão que se resolve com um sim ou não da profissional (depois do horário, feriado, fiado) **não** é handoff: use `ask_owner`, e a conversa continua (D-237).

## Áudio e mídia

- áudio: compreender e aceitar confirmação clara;
- imagem: não interpretar no MVP; handoff;
- documento: não interpretar no MVP;
- sticker/GIF: não iniciar fluxo operacional sem intenção clara.

## O que a cliente recebe

- A resposta do modelo é conferida pelo servidor antes de sair: horário, dia, valor, efeito e serviço (`reply-review.ts`, D-216). Erro novo se corrige com trava no código e eval, não só com frase no prompt.
- "Marcado", "remarcado" e "cancelado" só saem com o efeito gravado. Pergunta não vale como sim (D-234).
- Todo ponto que envia a cliente monta o provedor com o `tenantSandboxGate` e entra no inventário de `tests/sandbox/sandbox-provider.test.ts`.
- Mensagem composta pela plataforma sai em partes curtas ou numa só, conforme o negócio (D-208). Cobrança sai sempre numa só, com o texto que a profissional viu (D-244).
- A IA não confere pagamento: nunca diz que foi recebido.

## Memória

Usar histórico para reduzir atrito, não para assumir silenciosamente decisões relevantes.

Exemplo aceitável:

> Seria para o corte novamente?

Preferências e observações privadas só podem ser usadas conforme autorização definida no produto.
