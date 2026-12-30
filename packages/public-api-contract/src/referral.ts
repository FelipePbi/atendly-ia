import { z } from "zod";

import { businessLogoImageSchema } from "./business-logo.js";
import { areaDesignSchema } from "./loyalty-design.js";

// --- Indique e ganhe (D-249) --------------------------------------------------
// Parte da Fidelidade: mesma função por conta (`LOYALTY`).

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const idSchema = z.string().min(1).max(128);

export const REFERRAL_TEXT_MAX_LENGTH = 80;
export const REFERRAL_STAMPS_MAX = 10;
/** Recompensa pronta: desconto em reais, igual para as duas. */
export const REFERRAL_DEFAULTS = { amount: 20, rewardValidDays: 90 } as const;

export const referralRewardInputSchema = z.discriminatedUnion("kind", [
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
  z
    .object({
      kind: z.literal("STAMPS"),
      stamps: z.number().int().min(1).max(REFERRAL_STAMPS_MAX),
    })
    .strict(),
  z
    .object({
      kind: z.literal("TEXT"),
      text: z.string().trim().min(3).max(REFERRAL_TEXT_MAX_LENGTH),
    })
    .strict(),
]);

const validDaysSchema = z.number().int().min(7).max(365);

export const referralProgramInputSchema = z
  .object({
    friend: referralRewardInputSchema,
    referrer: referralRewardInputSchema,
    rewardValidDays: validDaysSchema,
  })
  .strict();

const referralRewardSchema = z.object({
  kind: z.enum(["DISCOUNT", "SERVICE", "STAMPS", "TEXT"]),
  name: z.string(),
  serviceId: z.string().nullable(),
  amount: z.number().nullable(),
  stamps: z.number().nullable(),
});

export const referralProgramStateSchema = z.object({
  /** Nulo para quem nunca montou; `enabled: false` guarda o que foi montado. */
  program: z
    .object({
      enabled: z.boolean(),
      friend: referralRewardSchema,
      referrer: referralRewardSchema,
      rewardValidDays: validDaysSchema,
    })
    .nullable(),
});

export const referralSchema = z.object({
  id: idSchema,
  /** `PENDING`: a amiga disse um nome e falta escolher qual cliente é. */
  status: z.enum(["COMPLETED", "CONFIRMED", "PENDING"]),
  source: z.enum(["CONVERSATION", "LINK", "OWNER"]),
  friendCustomerId: z.string().nullable(),
  friendName: z.string().nullable(),
  referrerId: z.string().nullable(),
  referrerName: z.string().nullable(),
  claimedName: z.string().nullable(),
  registeredOn: dateSchema,
  cameOn: dateSchema.nullable(),
  revenue: z.number().min(0),
});

export const referralQuestionsSchema = z.object({
  pending: z.array(
    z.object({
      id: idSchema,
      friendCustomerId: z.string().nullable(),
      friendName: z.string().nullable(),
      claimedName: z.string().nullable(),
      registeredOn: dateSchema,
    }),
  ),
  /** Quem veio pela primeira vez sem ninguém dizer quem indicou. */
  firstVisits: z.array(
    z.object({
      customerId: idSchema,
      customerName: z.string().nullable(),
      appointmentId: idSchema,
      visitedOn: dateSchema,
    }),
  ),
});

export const referralOverviewSchema = referralProgramStateSchema.extend({
  questions: referralQuestionsSchema,
  totals: z.object({
    came: z.number().int().min(0),
    waiting: z.number().int().min(0),
    revenue: z.number().min(0),
  }),
  ranking: z.array(
    z.object({
      customerId: idSchema,
      name: z.string().nullable(),
      came: z.number().int().min(0),
      waiting: z.number().int().min(0),
      revenue: z.number().min(0),
    }),
  ),
  items: z.array(referralSchema),
});

export const customerReferralsSchema = z.object({
  enabled: z.boolean(),
  canInvite: z.boolean(),
  referredBy: referralSchema.nullable(),
  /** Ainda dá para anotar quem indicou esta pessoa. */
  canNote: z.boolean(),
  referred: z.array(referralSchema),
});

/** Quem indicou: a cliente escolhida ou o código que a amiga trouxe. */
const referrerCodeSchema = z.string().trim().min(4).max(40);
export const referralInputSchema = z.union([
  z.object({ friendCustomerId: idSchema, referrerId: idSchema }).strict(),
  z
    .object({ friendCustomerId: idSchema, referrerCode: referrerCodeSchema })
    .strict(),
]);
export const referralReferrerInputSchema = z.union([
  z.object({ referrerId: idSchema }).strict(),
  z.object({ referrerCode: referrerCodeSchema }).strict(),
]);
export const referralDismissedSchema = z.object({ dismissed: z.literal(true) });
export const referralInviteLinkSchema = z.object({
  url: z.url(),
  /** Para dizer em voz alta: `MARIA4821`. */
  shareCode: z.string(),
});

/** Página pública do convite: só a oferta e para onde ir. */
export const referralInvitePageSchema = z.object({
  businessName: z.string(),
  businessLogo: businessLogoImageSchema.nullable(),
  page: areaDesignSchema,
  whatsappNumber: z.string().nullable(),
  offer: z.string(),
  /** O mesmo código que quem convidou vê: vai na mensagem da amiga (D-262). */
  shareCode: z.string().nullable(),
  /** O que ela escolheu mostrar; nula é a foto do modelo. */
  picture: z
    .object({ fit: z.enum(["contain", "cover"]), image: z.string() })
    .nullable(),
  showName: z.boolean(),
});

export type ReferralRewardInput = z.output<typeof referralRewardInputSchema>;
export type ReferralProgramInput = z.output<typeof referralProgramInputSchema>;
export type ReferralProgramState = z.output<typeof referralProgramStateSchema>;
export type ReferralReward = z.output<typeof referralRewardSchema>;
export type Referral = z.output<typeof referralSchema>;
export type ReferralQuestions = z.output<typeof referralQuestionsSchema>;
export type ReferralOverview = z.output<typeof referralOverviewSchema>;
export type CustomerReferrals = z.output<typeof customerReferralsSchema>;
export type ReferralInput = z.output<typeof referralInputSchema>;
export type ReferrerChoice = z.output<typeof referralReferrerInputSchema>;
export type ReferralInviteLink = z.output<typeof referralInviteLinkSchema>;
export type ReferralInvitePage = z.output<typeof referralInvitePageSchema>;
