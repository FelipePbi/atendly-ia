import type { LegalDetails } from "@/config/legal-details";
import {
  PRIVACY_POLICY_EFFECTIVE_DATE,
  PRIVACY_POLICY_LAST_UPDATED_DATE,
  PRIVACY_POLICY_VERSION,
} from "@/config/legal-versions";

import type { LegalDocumentContent } from "./types";

export function createPrivacyPolicy(
  details: LegalDetails,
): LegalDocumentContent {
  return {
    title: "Política de Privacidade",
    intro:
      "Esta Política explica como dados pessoais são tratados no uso da Avenly e apresenta os direitos previstos na Lei Geral de Proteção de Dados Pessoais (LGPD).",
    version: PRIVACY_POLICY_VERSION,
    effectiveDate: PRIVACY_POLICY_EFFECTIVE_DATE,
    lastUpdatedDate: PRIVACY_POLICY_LAST_UPDATED_DATE,
    sections: [
      {
        id: "controlador",
        title: "1. Controlador e canal de privacidade",
        paragraphs: [
          `${details.legalName}, nome fantasia ${details.tradeName}, CNPJ ${details.cnpj}, endereço ${details.address}, atua como controladora dos dados de cadastro, conta e relacionamento direto com seus Usuários.`,
          `Canal de privacidade: ${details.privacyEmail}. Responsável ou encarregado: ${details.privacyOfficer}.`,
          "Para dados de Contatos inseridos pelo Cliente, os papéis de controlador e operador dependem da atividade concreta. Em geral, o Cliente define finalidades e meios essenciais do atendimento e a Avenly trata os dados segundo suas instruções, sem afastar responsabilidades próprias previstas em lei.",
        ],
      },
      {
        id: "escopo",
        title: "2. Escopo",
        paragraphs: [
          "Esta Política se aplica ao site, painel, cadastro, suporte, integrações e funcionalidades da Avenly. Serviços de Terceiros possuem políticas próprias, que devem ser consultadas pelo Usuário.",
        ],
      },
      {
        id: "dados-coletados",
        title: "3. Categorias de dados tratados",
        subsections: [
          {
            title: "Dados de cadastro, negócio e conta",
            bullets: [
              "E-mail, credenciais protegidas por hash, nome e dados de perfil.",
              "Nome e logo do negócio, informações profissionais, endereço comercial, preferências e configurações.",
              "Dados de assinatura, plano e histórico administrativo, quando aplicável.",
            ],
          },
          {
            title: "WhatsApp, contatos e conversas",
            bullets: [
              "Identificadores e status da instância, número vinculado, QR ou código transitório e metadados de conexão.",
              "Identificadores de Contatos, nomes exibidos, mensagens, anexos, horários e histórico de conversa quando necessários ao serviço configurado pelo Cliente.",
            ],
          },
          {
            title: "Fidelidade, indicações e página pessoal",
            bullets: [
              "Visitas concluídas, serviços, datas, selos, prêmios, validade e correções feitas pelo Cliente, com o motivo.",
              "Vínculo entre responsável e dependente, quando os dois usam o mesmo cartão.",
              "Código de indicação e controle do link pessoal de cada Contato.",
              "Foto que o Contato escolhe para a própria página. A foto de perfil do WhatsApp pode ser exibida ali, sem ser gravada.",
              "Acessos do Contato à própria página: data e hora, até onde ela foi vista e em quais botões ele tocou.",
              "Nome e telefone de quem foi indicado, quem indicou ou o nome informado na conversa, benefício e data da primeira visita.",
            ],
          },
          {
            title: "Uso, dispositivo, logs e segurança",
            bullets: [
              "Eventos de uso, falhas, registros técnicos, data e hora, identificadores de sessão e informações necessárias para segurança, prevenção a fraude e diagnóstico.",
              "Cookies essenciais de sessão e, se habilitados separadamente, cookies opcionais de medição ou preferência.",
            ],
          },
        ],
      },
      {
        id: "finalidades",
        title: "4. Finalidades do tratamento",
        bullets: [
          "Criar, autenticar e administrar contas.",
          "Configurar o negócio, conectar canais e entregar atendimento automatizado e humano.",
          "Processar mensagens, contexto, agenda e integrações solicitadas pelo Cliente.",
          "Enviar, em nome do Cliente, lembretes de horário e mensagens de retorno a quem ele já atendeu, respeitando o pedido de parar.",
          "Manter o cartão fidelidade, as indicações e a página pessoal do Contato, quando o Cliente ativa essas funções.",
          "Medir o resultado dessas funções com números sem nome, como o intervalo entre visitas.",
          "Prestar suporte, responder solicitações e comunicar mudanças operacionais.",
          "Proteger contas, prevenir abuso, investigar incidentes e manter registros de auditoria.",
          "Cumprir obrigações legais, regulatórias e ordens válidas.",
          "Medir e melhorar desempenho e experiência com dados agregados ou minimizados quando possível.",
          "Enviar marketing somente quando houver base legal adequada e controle separado de oposição ou consentimento.",
        ],
      },
      {
        id: "bases-legais",
        title: "5. Bases legais",
        subsections: [
          {
            title: "Execução de contrato e procedimentos preliminares",
            paragraphs: [
              "Cadastro, autenticação, suporte contratado, conexão de canais, processamento de conversas e entrega das funcionalidades solicitadas pelo Usuário.",
            ],
          },
          {
            title: "Cumprimento de obrigação legal ou regulatória",
            paragraphs: [
              "Registros fiscais, atendimento de autoridades, exercício de direitos obrigatórios e guarda exigida pela legislação.",
            ],
          },
          {
            title: "Legítimo interesse",
            paragraphs: [
              "Segurança, prevenção a fraude, melhoria técnica e comunicações operacionais, após avaliação de necessidade, balanceamento e salvaguardas aos direitos dos titulares.",
              "No cartão fidelidade, nas indicações e nas mensagens de retorno, cabe ao Cliente, como controlador, definir a base legal. Em geral, é o interesse legítimo em manter o relacionamento com quem ele já atende, com saída simples a qualquer momento.",
            ],
          },
          {
            title: "Exercício regular de direitos",
            paragraphs: [
              "Conservação e uso de registros necessários em processos judiciais, administrativos ou arbitrais.",
            ],
          },
          {
            title: "Consentimento",
            paragraphs: [
              "Usado apenas quando apropriado, como marketing ou cookies opcionais. É livre, destacado, revogável e não condiciona a conta quando o tratamento não é necessário ao serviço.",
            ],
          },
        ],
      },
      {
        id: "ia",
        title: "6. Inteligência artificial e decisões automatizadas",
        paragraphs: [
          `Conteúdo e instruções podem ser enviados a ${details.aiProvider} para gerar respostas, classificar contexto ou acionar ferramentas configuradas. A Avenly aplica minimização e controles contratuais e técnicos compatíveis com a operação.`,
          "A Plataforma automatiza respostas e fluxos, mas não deve ser configurada para decisão exclusivamente automatizada que produza efeitos jurídicos ou significativamente afete pessoas sem avaliação, transparência e supervisão adequadas.",
          "Quando a fidelidade está ativa, a IA recebe os selos, os prêmios e a situação da indicação de quem está conversando, para responder e marcar o horário. Ela não dá nem tira selos e não recebe o nome registrado de quem indicou.",
          `Pedidos de informação ou revisão sobre tratamento automatizado podem ser enviados para ${details.privacyEmail}.`,
        ],
      },
      {
        id: "compartilhamento",
        title: "7. Fornecedores e operadores",
        paragraphs: [
          "Dados podem ser compartilhados com operadores estritamente necessários, sujeitos a contrato, confidencialidade, segurança e instruções compatíveis com esta Política.",
          "Não vendemos dados pessoais. Eventual reorganização societária observará finalidade, transparência e direitos aplicáveis.",
        ],
      },
      {
        id: "meta-whatsapp",
        title: "8. WhatsApp e Meta",
        paragraphs: [
          "A conexão ao WhatsApp envolve sistemas e regras da Meta e do provedor do canal. Metadados, mensagens e identificadores podem transitar por esses serviços conforme a configuração do Cliente e as políticas próprias desses terceiros.",
          "O Cliente deve informar seus Contatos sobre o tratamento realizado em seu atendimento e manter base legal adequada.",
        ],
      },
      {
        id: "provedores",
        title: "9. IA, hospedagem, analytics e suporte",
        bullets: [
          `Provedor de IA: ${details.aiProvider}.`,
          `Hospedagem e infraestrutura: ${details.hostingProvider}.`,
          `Analytics: ${details.analyticsProviders}.`,
          `Suporte e atendimento: canal ${details.supportEmail} e fornecedores que venham a operar esse canal.`,
        ],
      },
      {
        id: "transferencias-internacionais",
        title: "10. Transferências internacionais",
        paragraphs: [
          "Alguns fornecedores podem tratar dados fora do Brasil. Nesses casos, serão adotados mecanismos permitidos pela LGPD, avaliação do destino e salvaguardas contratuais e técnicas adequadas.",
          "Os fornecedores envolvidos e os países onde atuam são os indicados na seção 9.",
        ],
      },
      {
        id: "fidelidade",
        title: "11. Fidelidade, indicações e sua página pessoal",
        paragraphs: [
          "Esta seção fala com você, que é atendido por um negócio que usa a Avenly. É o negócio que decide ativar o cartão fidelidade e as indicações e que define as regras e os prêmios. A Avenly opera essas funções para ele.",
          "Cada negócio vê apenas os próprios clientes. Seus selos, visitas e indicações em um negócio não aparecem para outro.",
        ],
        subsections: [
          {
            title: "Cartão fidelidade",
            bullets: [
              "Quando o negócio ativa o cartão, quem é atendido por ele participa automaticamente: as visitas concluídas viram selos, sem cadastro à parte.",
              "As visitas de quem depende de você, com o vínculo confirmado, contam no seu cartão.",
              "O lembrete do seu horário pode dizer quantos selos você tem e trazer o link da sua página.",
            ],
          },
          {
            title: "Sua página pessoal",
            bullets: [
              "Mostra seu primeiro nome, seus próximos horários, o cartão, os prêmios, quantas pessoas vieram pela sua indicação e as 10 últimas visitas. Se você é responsável por alguém, mostra também o primeiro nome, os horários e as visitas dessa pessoa.",
              "Não mostra preço, valor pago, dívida, telefone nem anotações do negócio. O negócio pode esconder o nome de um serviço, que aparece só como “Atendimento”.",
              "Ela não pede senha: quem tiver o link consegue abrir. Trate o link como pessoal. Se ele foi parar com outra pessoa, peça um novo ao negócio, e o anterior deixa de funcionar.",
              "Se o negócio escolher, o topo da página mostra sua foto de perfil do WhatsApp, buscada na hora e não gravada. Na própria página você pode pôr outra foto, voltar à do WhatsApp ou não mostrar nenhuma. A foto que você põe é guardada só para isso e é apagada quando você a tira.",
              "De dezembro a 10 de janeiro, se o negócio ativar, sua página traz a retrospectiva: quantas vezes você veio no ano, o mês em que mais veio, o serviço que mais fez e desde quando é cliente, também com visitas de antes da Avenly que o negócio importou. Ela não mostra valores nem visitas de quem depende de você. A imagem para postar é criada no seu aparelho, com o que você marcar, e não é enviada à Avenly. Se você puser fotos suas, elas também ficam só no seu aparelho.",
              "Você também pode escolher o modelo e a cor da sua página, que valem no presente que você manda para as amigas. A escolha fica guardada até você voltar ao visual original.",
              "Fora o visual e a foto, pela página ninguém altera nada. Os botões abrem o WhatsApp do negócio com uma mensagem pronta, que só é enviada se você quiser.",
              "O negócio vê quando sua página foi aberta, até onde ela foi vista e em quais botões você tocou, para saber se ela é útil. Esse registro não guarda sua localização, seu aparelho nem seu endereço de internet, e é apagado depois de 12 meses.",
            ],
          },
          {
            title: "Indicações",
            bullets: [
              "O link de presente que você compartilha não abre sua página nem mostra suas visitas. Seu código de indicação leva seu primeiro nome, então quem o recebe pode saber que foi você.",
              "Você vê quantas pessoas vieram, sem nomes. O negócio vê quem indicou quem.",
              "Se você chegou por um presente, por um código ou dizendo quem indicou, essa informação fica registrada com seu nome e telefone, mesmo antes do primeiro atendimento, para o benefício valer.",
            ],
          },
          {
            title: "Como sair ou pedir exclusão",
            bullets: [
              "Toque em “Não quero mais participar”, no fim da sua página, e envie a mensagem, ou peça isso ao negócio. Registrado o pedido, a contagem para e a página deixa de abrir.",
              "Sair não apaga o que já existia: selos e prêmios ficam guardados até vencerem, caso você volte. O negócio também mantém o histórico dos seus atendimentos.",
              `Para acessar, corrigir ou eliminar seus dados, fale com o negócio ou escreva para ${details.privacyEmail}, como explica a seção 15.`,
            ],
          },
        ],
      },
      {
        id: "retencao",
        title: "12. Retenção, descarte e anonimização",
        paragraphs: [
          `Prazo geral de retenção: ${details.retentionPeriod}.`,
          "Dados são mantidos pelo tempo necessário às finalidades informadas, à execução contratual, a obrigações legais e ao exercício regular de direitos. Encerrada a necessidade, serão eliminados ou anonimizados, salvo conservação permitida ou exigida por lei.",
          "Selos deixam de valer após 12 meses sem visita, e prêmios, no prazo definido pelo Cliente. O registro deles e das indicações é mantido enquanto o Cliente usar a Avenly, ou até uma eliminação válida.",
          "Quando o Cliente exclui a conta, há 7 dias para desistir. Depois disso, os dados do negócio são apagados, inclusive clientes, conversas, cartões, indicações e logo. Cópias de segurança expiram em até 30 dias.",
          "Prazos podem variar conforme categoria, instrução do Cliente, backup seguro, litígio ou obrigação aplicável.",
        ],
      },
      {
        id: "seguranca",
        title: "13. Segurança",
        paragraphs: [
          "Adotamos medidas administrativas e técnicas proporcionais ao risco, incluindo controle de acesso, proteção de credenciais, segregação de ambientes, registros de segurança, gestão de vulnerabilidades e resposta a incidentes.",
          "Nenhum sistema é infalível. Incidentes relevantes serão avaliados e comunicados aos titulares e à Autoridade Nacional de Proteção de Dados quando exigido pela LGPD.",
        ],
      },
      {
        id: "direitos",
        title: "14. Direitos dos titulares",
        bullets: [
          "Confirmação da existência de tratamento e acesso aos dados.",
          "Correção de dados incompletos, inexatos ou desatualizados.",
          "Anonimização, bloqueio ou eliminação de dados desnecessários, excessivos ou tratados em desconformidade.",
          "Portabilidade, observadas regulamentação, segredos comercial e industrial.",
          "Informação sobre compartilhamentos e sobre a possibilidade de não consentir, quando aplicável.",
          "Revogação do consentimento e eliminação dos dados tratados com essa base, ressalvadas hipóteses legais de conservação.",
          "Oposição a tratamento irregular e revisão de decisões exclusivamente automatizadas, nos termos da LGPD.",
          "Petição perante a Autoridade Nacional de Proteção de Dados.",
        ],
      },
      {
        id: "solicitacoes",
        title: "15. Como exercer seus direitos",
        paragraphs: [
          `Envie a solicitação para ${details.privacyEmail}, descrevendo o direito e o contexto. Poderemos pedir confirmação proporcional de identidade para impedir fraude, sem coletar dados excessivos.`,
          "Quando a Avenly atuar apenas como operadora de dados de um Contato, encaminharemos a solicitação ao Cliente controlador ou orientaremos o titular a procurá-lo. Respostas observarão prazos e exceções legais.",
        ],
      },
      {
        id: "cookies",
        title: "16. Cookies e tecnologias semelhantes",
        paragraphs: [
          "Cookies estritamente necessários sustentam autenticação, segurança e preferências essenciais. Eles não dependem de consentimento quando indispensáveis à funcionalidade solicitada.",
          "Cookies opcionais de analytics, publicidade ou personalização, se usados, terão controle separado, desmarcado por padrão quando exigido, e poderão ser revogados sem impedir o serviço essencial.",
        ],
      },
      {
        id: "criancas",
        title: "17. Crianças e adolescentes",
        paragraphs: [
          "A conta Avenly é destinada a pessoas capazes de contratar e não é dirigida a crianças. O Cliente não deve usar a Plataforma para tratar dados de crianças ou adolescentes sem avaliar o melhor interesse, a base legal e as salvaguardas específicas exigidas.",
          "Quando um dependente é atendido, a página e o cartão ficam com a pessoa responsável. Cabe ao Cliente confirmar esse vínculo.",
          `Se identificar tratamento indevido, contate ${details.privacyEmail}.`,
        ],
      },
      {
        id: "alteracoes",
        title: "18. Alterações, versão e vigência",
        paragraphs: [
          "Mudanças relevantes serão identificadas por versão, data de vigência e última atualização. Avisos adicionais ou nova ciência serão solicitados quando exigidos pela natureza da mudança ou pela lei.",
        ],
      },
      {
        id: "contato",
        title: "19. Contato de privacidade",
        paragraphs: [
          `Responsável ou encarregado: ${details.privacyOfficer}. E-mail: ${details.privacyEmail}. Canal geral de suporte: ${details.supportEmail}.`,
        ],
      },
    ],
  };
}
