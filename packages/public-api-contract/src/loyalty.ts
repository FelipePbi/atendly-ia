import { z } from "zod";

import { businessLogoImageSchema } from "./business-logo.js";
import {
  areaCoverImageSchema,
  areaDesignSchema,
  loyaltyAppearanceSchema,
} from "./loyalty-design.js";
import { referralSchema } from "./referral.js";

// --- Fidelidade (D-247) -------------------------------------------------------
// Espelha `/v1/loyalty/*` em PUBLIC_API_V1.md. Só as contas com a função
// `LOYALTY` enxergam estas rotas; para as outras elas não existem (D-248).

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const isoDateTimeSchema = z.iso.datetime({ offset: true });
const idSchema = z.string().min(1).max(128);

export const LOYALTY_STAMPS_MIN = 3;
export const LOYALTY_STAMPS_MAX = 30;
export const LOYALTY_ON_TIME_BONUS_MAX = 5;
export const LOYALTY_REASON_MAX_LENGTH = 200;
export const LOYALTY_APPOINTMENTS_MAX = 100;

/** O que já vem preenchido na montagem do cartão. */
export const LOYALTY_DEFAULTS = {
  stampsRequired: 10,
  onTimeBonus: 1,
  expiryNoticeDays: 30,
  rewardValidDays: 90,
  reminderLine: true,
} as const;

const rewardKindSchema = z.enum(["DISCOUNT", "SERVICE"]);

export const loyaltyRewardInputSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("DISCOUNT"),
      amount: z
        .number()
        .positive()
        .max(99_999)
        .refine(
          (value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6,
          { message: "Expected at most two decimal places." },
        ),
    })
    .strict(),
  z.object({ kind: z.literal("SERVICE"), serviceId: idSchema }).strict(),
]);

const programFields = {
  stampsRequired: z.number().int().min(LOYALTY_STAMPS_MIN).max(LOYALTY_STAMPS_MAX),
  /** Vazio: todos os serviços contam. */
  eligibleServiceIds: z.array(idSchema).max(200),
  onTimeBonus: z.number().int().min(0).max(LOYALTY_ON_TIME_BONUS_MAX),
  expiryNoticeDays: z.number().int().min(1).max(180),
  rewardValidDays: z.number().int().min(7).max(365),
  reminderLine: z.boolean(),
  cardColor: z.string().regex(/^#[0-9a-f]{6}$/i),
};

export const loyaltyProgramInputSchema = z
  .object({ ...programFields, reward: loyaltyRewardInputSchema })
  .strict();

export const loyaltyProgramSchema = z.object({
  ...programFields,
  id: idSchema,
  reward: z.object({
    kind: rewardKindSchema,
    serviceId: z.string().nullable(),
    name: z.string(),
    amount: z.number().nullable(),
  }),
  activatedAt: isoDateTimeSchema,
});

export const loyaltyProgramStateSchema = z.object({
  program: loyaltyProgramSchema.nullable(),
  /** Cartões que ainda podem completar, mesmo com o programa desligado. */
  openCards: z.number().int().min(0),
});

export const loyaltyTurnedOffSchema = loyaltyProgramStateSchema.pick({
  openCards: true,
});

export const loyaltyRewardSchema = z.object({
  id: idSchema,
  customerId: idSchema,
  customerName: z.string().nullable(),
  /** `TEXT` só existe na indicação: um mimo escrito pela profissional. */
  kind: z.enum(["DISCOUNT", "SERVICE", "TEXT"]),
  origin: z.enum(["CARD", "REFERRAL"]),
  serviceId: z.string().nullable(),
  name: z.string(),
  amount: z.number().nullable(),
  state: z.enum(["AVAILABLE", "CANCELLED", "EXPIRED", "RESERVED", "USED"]),
  issuedAt: isoDateTimeSchema,
  expiresOn: dateSchema,
  appointmentId: z.string().nullable(),
  appointmentDate: dateSchema.nullable(),
});

export const loyaltyCardSchema = z.object({
  id: idSchema,
  customerId: idSchema,
  customerName: z.string().nullable(),
  stamps: z.number().int().min(0),
  stampsRequired: z.number().int(),
  /** Visitas que faltam, voltando no prazo. */
  visitsLeft: z.number().int().min(0),
  rewardName: z.string(),
  expiresOn: dateSchema,
  expiringSoon: z.boolean(),
  nextVisitDate: dateSchema.nullable(),
  /** Dia em que completa pelos horários já marcados. */
  completesOn: dateSchema.nullable(),
});

export const loyaltyOverviewSchema = loyaltyProgramStateSchema.extend({
  today: dateSchema,
  rewards: z.array(loyaltyRewardSchema),
  /** Quem está mais perto do prêmio vem primeiro. */
  cards: z.array(loyaltyCardSchema),
  forecast: z.object({
    month: z.string().regex(/^\d{4}-\d{2}$/),
    rewards: z.number().int().min(0),
    minutes: z.number().int().min(0),
    value: z.number().min(0),
  }),
});

export const customerLoyaltySchema = z.object({
  /** `false` com o programa desligado: nenhum cartão novo nasce. */
  enabled: z.boolean(),
  holderId: idSchema,
  holderName: z.string().nullable(),
  isDependent: z.boolean(),
  participates: z.boolean(),
  leftBy: z.enum(["CUSTOMER", "OWNER"]).nullable(),
  card: loyaltyCardSchema.nullable(),
  rewards: z.array(loyaltyRewardSchema),
  entries: z.array(
    z.object({
      id: idSchema,
      kind: z.enum(["MANUAL", "ON_TIME", "REFERRAL", "VISIT", "WELCOME"]),
      quantity: z.number().int(),
      date: dateSchema,
      reason: z.string().nullable(),
      voided: z.boolean(),
      voidReason: z
        .enum(["APPOINTMENT_DELETED", "NO_SHOW", "OWNER", "REFERRAL_UNDONE"])
        .nullable(),
      /** O que a profissional escreveu ao cancelar. */
      voidNote: z.string().nullable(),
      voidedOn: dateSchema.nullable(),
      /** Do cartão que já completou, com o prêmio ainda por usar. */
      completedCard: z.boolean(),
    }),
  ),
});

export const loyaltyAdjustmentInputSchema = z
  .object({
    quantity: z
      .number()
      .int()
      .min(-LOYALTY_STAMPS_MAX)
      .max(LOYALTY_STAMPS_MAX)
      .refine((value) => value !== 0, { message: "Expected a change." }),
    reason: z.string().trim().min(1).max(LOYALTY_REASON_MAX_LENGTH),
    /**
     * Um por folha aberta, e não por toque: repetido por toque duplo ou rede
     * lenta, o selo entra uma vez só.
     */
    requestKey: z.string().min(8).max(64),
  })
  .strict();

export const loyaltyCancelStampInputSchema = z
  .object({
    reason: z.string().trim().min(1).max(LOYALTY_REASON_MAX_LENGTH),
  })
  .strict();

/** Medição do teste (D-250): cada cliente comparada com ela mesma. */
export const loyaltyMeasurementSchema = z.object({
  startedOn: dateSchema.nullable(),
  endsOn: dateSchema.nullable(),
  /** Já passaram três meses. */
  ready: z.boolean(),
  /** Dez pessoas ou mais comparadas; com menos, é só indício. */
  solid: z.boolean(),
  goalPercent: z.number(),
  customersWithCard: z.number().int().min(0),
  compared: z.number().int().min(0),
  notCompared: z.number().int().min(0),
  /** Da cliente do meio (mediana): uma que sumiu não muda o número. */
  beforeDays: z.number().nullable(),
  afterDays: z.number().nullable(),
  /** Negativo é voltar mais cedo. */
  changePercent: z.number().nullable(),
  earlier: z.number().int().min(0),
  later: z.number().int().min(0),
  rewardsIssued: z.number().int().min(0),
  rewardsUsed: z.number().int().min(0),
  leftProgram: z.number().int().min(0),
  friendsCame: z.number().int().min(0),
});
export type LoyaltyMeasurement = z.output<typeof loyaltyMeasurementSchema>;

export const loyaltyParticipationInputSchema = z
  .object({ participates: z.boolean() })
  .strict();

export const loyaltyUseRewardInputSchema = z
  .object({
    appointmentId: idSchema,
    /** Valor final confirmado pela profissional, já com o desconto. */
    finalValue: z.number().min(0).max(999_999).optional(),
    /** Libera o prêmio sem serviço pago junto. */
    standalone: z.boolean().optional(),
  })
  .strict();

export const appointmentLoyaltySchema = z.object({
  appointmentId: idSchema,
  attached: loyaltyRewardSchema.nullable(),
  available: z.array(loyaltyRewardSchema),
  completesCard: z.boolean(),
  /** Quem indicou, até a primeira visita dela (D-249). */
  referredBy: referralSchema.nullable(),
  canNoteReferral: z.boolean(),
});

export const loyaltyAreaLinkInputSchema = z
  .object({
    /** Troca o link: o anterior para de abrir. */
    rotate: z.boolean().optional(),
  })
  .strict();

export const loyaltyAreaLinkSchema = z.object({ url: z.url() });

// --- Área da cliente ----------------------------------------------------------
// Resposta pública, para quem tem o link. Lista fechada: nada de preço, valor
// pago, dívida, telefone da cliente, observação ou etiqueta entra aqui.

export const customerAreaInputSchema = z
  .object({ token: z.string().min(1).max(128) })
  .strict();

const areaVisitSchema = z.object({
  date: dateSchema,
  time: z.string().regex(/^\d{2}:\d{2}$/),
  services: z.array(z.string()),
  /** Quem é atendido, quando não é a dona do link. */
  person: z.string().nullable(),
});

/** O ano da cliente no negócio (D-267). Só visitas dela, e nunca valores. */
export const customerRecapSchema = z.object({
  year: z.number().int(),
  visits: z.number().int().min(1),
  /** De 1 a 12; nulo sem um mês à frente dos outros. */
  topMonth: z.number().int().min(1).max(12).nullable(),
  /** Nulo quando falta dado, há empate ou o preferido é discreto. */
  favoriteService: z.string().nullable(),
  /** Mês da primeira visita registrada. */
  since: z.string().regex(/^\d{4}-\d{2}$/),
});
export type CustomerRecap = z.output<typeof customerRecapSchema>;

export const customerAreaSchema = z.object({
  businessName: z.string(),
  businessLogo: businessLogoImageSchema.nullable(),
  /** Cartão e página; modelo e cor são os da cliente, se ela escolheu. */
  appearance: loyaltyAppearanceSchema,
  /** O que a profissional definiu, para ela poder voltar (D-265). */
  businessPage: areaDesignSchema,
  /** Número do negócio, para os botões que abrem a conversa. */
  whatsappNumber: z.string().nullable(),
  customerName: z.string().nullable(),
  cardColor: z.string(),
  /** `false` com o cartão desligado: a página não promete selo. */
  cardEnabled: z.boolean(),
  card: z
    .object({
      stamps: z.number().int().min(0),
      stampsRequired: z.number().int(),
      visitsLeft: z.number().int().min(0),
      rewardName: z.string(),
      expiresOn: dateSchema,
      expiringSoon: z.boolean(),
    })
    .nullable(),
  rewards: z.array(
    z.object({
      name: z.string(),
      expiresOn: dateSchema,
      reservedFor: dateSchema.nullable(),
    }),
  ),
  /** Indique e ganhe: quantas amigas vieram, nunca quais. */
  referral: z
    .object({
      friendOffer: z.string(),
      referrerOffer: z.string(),
      inviteUrl: z.url(),
      /** O código dela, para a amiga dizer na conversa. */
      shareCode: z.string(),
      came: z.number().int().min(0),
    })
    .nullable(),
  /** Nulo fora da época, sem a função ou com poucas visitas. */
  recap: customerRecapSchema.nullable().default(null),
  upcoming: z.array(areaVisitSchema),
  history: z.array(areaVisitSchema),
});

export type CustomerArea = z.output<typeof customerAreaSchema>;

// --- O visual que a cliente escolhe (D-265) -------------------------------------

export const customerAreaLookInputSchema = customerAreaInputSchema
  .extend({
    /** Nulo volta ao da profissional. */
    look: areaDesignSchema.nullable(),
  })
  .strict();
export const customerAreaLookSchema = z.object({ page: areaDesignSchema });
export type CustomerAreaLookInput = z.output<typeof customerAreaLookInputSchema>;

// --- A foto da cliente na página dela (D-263) ----------------------------------

export const customerAreaPhotoInputSchema = customerAreaInputSchema
  .extend({
    choice: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("WHATSAPP") }).strict(),
      z.object({ kind: z.literal("HIDDEN") }).strict(),
      z.object({ kind: z.literal("OWN"), photo: areaCoverImageSchema }).strict(),
    ]),
  })
  .strict();
export const customerAreaPhotoSchema = z.object({
  /** Pronta para o `src`; nula quando não há o que mostrar. */
  photo: z.string().nullable(),
  source: z.enum(["HIDDEN", "OWN", "WHATSAPP"]),
});
export type CustomerAreaPhoto = z.output<typeof customerAreaPhotoSchema>;
export type CustomerAreaPhotoInput = z.output<
  typeof customerAreaPhotoInputSchema
>;

// --- Retrospectiva, para a profissional (D-267) ---------------------------------

export const recapSettingsInputSchema = z.object({ on: z.boolean() }).strict();
export const recapSettingsSchema = z.object({
  /** A escolha dela; a função é da administração. */
  on: z.boolean(),
  /** Se é época e as clientes já podem ver. */
  open: z.boolean(),
  year: z.number().int(),
  /** Quantas clientes têm visitas bastantes. */
  customers: z.number().int().min(0),
  /** Contam como visita, mas não para o serviço preferido. */
  visitsWithoutService: z.number().int().min(0),
  /** Quantas clientes, e não quantas vezes, nesta edição (D-274). */
  used: z
    .object({
      opened: z.number().int().min(0),
      ownPhoto: z.number().int().min(0),
      shared: z.number().int().min(0),
    })
    .default({ opened: 0, ownPhoto: 0, shared: 0 }),
});
export type RecapSettings = z.output<typeof recapSettingsSchema>;

// --- Acessos à área da cliente (D-260) ----------------------------------------
// O que a página conta: partes que apareceram na tela e botões tocados. Nada de
// IP, aparelho ou localização.

/** Partes da página, na ordem em que aparecem; `END` é o fim dela. */
export const AREA_PARTS = [
  "CARD",
  "UPCOMING",
  "REFERRAL",
  "HISTORY",
  "END",
] as const;
/** O que dá para tocar. Os de horário só abrem a conversa. */
export const AREA_ACTIONS = [
  "RECAP",
  "STORY",
  // Na retrospectiva (D-274): pôr uma foto própria, e compartilhar ou baixar.
  "OWN_PHOTO",
  "SHARE",
  "BOOK",
  "CHANGE",
  "CANCEL",
  "COPY_CODE",
  "INVITE",
  "LEAVE",
] as const;
const areaPartsSchema = z.array(z.enum(AREA_PARTS)).max(AREA_PARTS.length);
const areaActionsSchema = z
  .array(z.enum(AREA_ACTIONS))
  .max(AREA_ACTIONS.length);

export const customerAreaVisitInputSchema = customerAreaInputSchema
  .extend({ parts: areaPartsSchema, actions: areaActionsSchema })
  .strict();
export const customerAreaVisitReceivedSchema = z.object({
  received: z.literal(true),
});

export const areaVisitItemSchema = z.object({
  openedAt: z.iso.datetime(),
  parts: areaPartsSchema,
  actions: areaActionsSchema,
});
export const customerAreaVisitsSchema = z.object({
  total: z.number().int().min(0),
  /** Os mais novos primeiro, no máximo 10. */
  visits: z.array(areaVisitItemSchema),
});
export const recentAreaVisitsSchema = z.object({
  /** Quantos dias a lista cobre. */
  days: z.number().int(),
  /** Quantas clientes abriram a página no período. */
  total: z.number().int().min(0),
  customers: z.array(
    z.object({
      customerId: z.string(),
      customerName: z.string().nullable(),
      visits: z.number().int().min(1),
      last: areaVisitItemSchema,
    }),
  ),
});

export type AreaPart = (typeof AREA_PARTS)[number];
export type AreaAction = (typeof AREA_ACTIONS)[number];
export type AreaVisitItem = z.output<typeof areaVisitItemSchema>;
export type CustomerAreaVisitInput = z.output<
  typeof customerAreaVisitInputSchema
>;
export type CustomerAreaVisits = z.output<typeof customerAreaVisitsSchema>;
export type RecentAreaVisits = z.output<typeof recentAreaVisitsSchema>;
export type LoyaltyProgramInput = z.output<typeof loyaltyProgramInputSchema>;
export type LoyaltyProgram = z.output<typeof loyaltyProgramSchema>;
export type LoyaltyProgramState = z.output<typeof loyaltyProgramStateSchema>;
export type LoyaltyReward = z.output<typeof loyaltyRewardSchema>;
export type LoyaltyCard = z.output<typeof loyaltyCardSchema>;
export type LoyaltyOverview = z.output<typeof loyaltyOverviewSchema>;
export type CustomerLoyalty = z.output<typeof customerLoyaltySchema>;
export type LoyaltyAdjustmentInput = z.output<
  typeof loyaltyAdjustmentInputSchema
>;
export type LoyaltyUseRewardInput = z.output<
  typeof loyaltyUseRewardInputSchema
>;
export type AppointmentLoyalty = z.output<typeof appointmentLoyaltySchema>;
