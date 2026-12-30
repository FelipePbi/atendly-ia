import { type BffHttpClient, routeSchema } from "../http/BffHttpClient";
import type {
  AppointmentLoyalty,
  AreaCover,
  AreaDesign,
  BusinessLogo,
  CardArt,
  CustomerArea,
  CustomerAreaLookInput,
  CustomerAreaPhoto,
  CustomerAreaPhotoInput,
  CustomerAreaVisitInput,
  CustomerAreaVisits,
  CustomerLoyalty,
  CustomerReferrals,
  InvitePhoto,
  LoyaltyAdjustmentInput,
  LoyaltyAppearance,
  LoyaltyAppearanceInput,
  LoyaltyMeasurement,
  LoyaltyOverview,
  LoyaltyProgram,
  LoyaltyProgramInput,
  LoyaltyProgramState,
  LoyaltyReward,
  LoyaltyUseRewardInput,
  RecapSettings,
  RecentAreaVisits,
  Referral,
  ReferralInput,
  ReferralInviteLink,
  ReferralInvitePage,
  ReferralOverview,
  ReferralProgramInput,
  ReferralProgramState,
  ReferralQuestions,
  ReferrerChoice,
} from "../mappers/publicApiSchemas";

/** Fidelidade (D-247): cartão, selos e prêmios. */
export class BffLoyaltyService {
  constructor(private readonly http: BffHttpClient) {}

  program(signal?: AbortSignal) {
    return this.http.request({
      path: "/v1/loyalty/program",
      schema: routeSchema<LoyaltyProgramState>("GET", "/v1/loyalty/program"),
      signal,
    });
  }

  saveProgram(input: LoyaltyProgramInput) {
    return this.http.request({
      body: input,
      method: "PUT",
      path: "/v1/loyalty/program",
      schema: routeSchema<LoyaltyProgram>("PUT", "/v1/loyalty/program"),
    });
  }

  /** Nenhum cartão novo nasce; os abertos seguem. */
  turnOff() {
    return this.http.request({
      method: "DELETE",
      path: "/v1/loyalty/program",
      schema: routeSchema<{ openCards: number }>(
        "DELETE",
        "/v1/loyalty/program",
      ),
    });
  }

  /** Logo do negócio, pronta para o `src` da imagem. */
  logo(signal?: AbortSignal) {
    return this.http.request({
      path: "/v1/loyalty/logo",
      schema: routeSchema<BusinessLogo>("GET", "/v1/loyalty/logo"),
      signal,
    });
  }

  saveLogo(logo: string) {
    return this.http.request({
      body: { logo },
      method: "PUT",
      path: "/v1/loyalty/logo",
      schema: routeSchema<BusinessLogo>("PUT", "/v1/loyalty/logo"),
    });
  }

  removeLogo() {
    return this.http.request({
      method: "DELETE",
      path: "/v1/loyalty/logo",
      schema: routeSchema<BusinessLogo>("DELETE", "/v1/loyalty/logo"),
    });
  }

  /** Visual do cartão e da página da cliente (D-254). */
  appearance(signal?: AbortSignal) {
    return this.http.request({
      path: "/v1/loyalty/appearance",
      schema: routeSchema<LoyaltyAppearance>("GET", "/v1/loyalty/appearance"),
      signal,
    });
  }

  saveAppearance(input: LoyaltyAppearanceInput) {
    return this.http.request({
      body: input,
      method: "PUT",
      path: "/v1/loyalty/appearance",
      schema: routeSchema<LoyaltyAppearance>("PUT", "/v1/loyalty/appearance"),
    });
  }

  saveCover(cover: string) {
    return this.http.request({
      body: { cover },
      method: "PUT",
      path: "/v1/loyalty/cover",
      schema: routeSchema<AreaCover>("PUT", "/v1/loyalty/cover"),
    });
  }

  removeCover() {
    return this.http.request({
      method: "DELETE",
      path: "/v1/loyalty/cover",
      schema: routeSchema<AreaCover>("DELETE", "/v1/loyalty/cover"),
    });
  }

  /** Imagem dela no lugar da ilustração do cartão (D-261). */
  saveArt(art: string) {
    return this.http.request({
      body: { art },
      method: "PUT",
      path: "/v1/loyalty/art",
      schema: routeSchema<CardArt>("PUT", "/v1/loyalty/art"),
    });
  }

  removeArt() {
    return this.http.request({
      method: "DELETE",
      path: "/v1/loyalty/art",
      schema: routeSchema<CardArt>("DELETE", "/v1/loyalty/art"),
    });
  }

  /** Foto só do convite (D-262). */
  saveInvitePhoto(invitePhoto: string) {
    return this.http.request({
      body: { invitePhoto },
      method: "PUT",
      path: "/v1/loyalty/invite-photo",
      schema: routeSchema<InvitePhoto>("PUT", "/v1/loyalty/invite-photo"),
    });
  }

  removeInvitePhoto() {
    return this.http.request({
      method: "DELETE",
      path: "/v1/loyalty/invite-photo",
      schema: routeSchema<InvitePhoto>("DELETE", "/v1/loyalty/invite-photo"),
    });
  }

  overview(signal?: AbortSignal) {
    return this.http.request({
      path: "/v1/loyalty/overview",
      schema: routeSchema<LoyaltyOverview>("GET", "/v1/loyalty/overview"),
      signal,
    });
  }

  customer(id: string, signal?: AbortSignal) {
    return this.http.request({
      path: `/v1/loyalty/customers/${encodeURIComponent(id)}`,
      schema: routeSchema<CustomerLoyalty>("GET", "/v1/loyalty/customers/:id"),
      signal,
    });
  }

  adjust(id: string, input: LoyaltyAdjustmentInput) {
    return this.http.request({
      body: input,
      method: "POST",
      path: `/v1/loyalty/customers/${encodeURIComponent(id)}/adjustments`,
      schema: routeSchema<CustomerLoyalty>(
        "POST",
        "/v1/loyalty/customers/:id/adjustments",
      ),
    });
  }

  /** Selo dado por engano: fica riscado no extrato, com o motivo. */
  cancelStamp(entryId: string, reason: string) {
    return this.http.request({
      body: { reason },
      method: "POST",
      path: `/v1/loyalty/stamps/${encodeURIComponent(entryId)}/cancel`,
      schema: routeSchema<CustomerLoyalty>(
        "POST",
        "/v1/loyalty/stamps/:id/cancel",
      ),
    });
  }

  measurement(signal?: AbortSignal) {
    return this.http.request({
      path: "/v1/loyalty/measurement",
      schema: routeSchema<LoyaltyMeasurement>(
        "GET",
        "/v1/loyalty/measurement",
      ),
      signal,
    });
  }

  setParticipation(id: string, participates: boolean) {
    return this.http.request({
      body: { participates },
      method: "PUT",
      path: `/v1/loyalty/customers/${encodeURIComponent(id)}/participation`,
      schema: routeSchema<CustomerLoyalty>(
        "PUT",
        "/v1/loyalty/customers/:id/participation",
      ),
    });
  }

  /** Link pessoal da área da cliente; `rotate` faz o anterior parar. */
  areaLink(id: string, rotate = false) {
    return this.http.request({
      body: { rotate },
      method: "POST",
      path: `/v1/loyalty/customers/${encodeURIComponent(id)}/area-link`,
      schema: routeSchema<{ url: string }>(
        "POST",
        "/v1/loyalty/customers/:id/area-link",
      ),
    });
  }

  /** A página pública da cliente, aberta pelo código do link. */
  customerArea(token: string, signal?: AbortSignal) {
    return this.http.request({
      body: { token },
      method: "POST",
      path: "/v1/customer-area",
      schema: routeSchema<CustomerArea>("POST", "/v1/customer-area"),
      signal,
    });
  }

  /** Modelo e cor da página dela (D-265); `look` nulo volta ao original. */
  chooseCustomerAreaLook(input: CustomerAreaLookInput) {
    return this.http.request({
      body: input,
      method: "PUT",
      path: "/v1/customer-area/look",
      schema: routeSchema<{ page: AreaDesign }>("PUT", "/v1/customer-area/look"),
    });
  }

  /** A foto dela no topo da página (D-263). */
  customerAreaPhoto(token: string, signal?: AbortSignal) {
    return this.http.request({
      body: { token },
      method: "POST",
      path: "/v1/customer-area/photo",
      schema: routeSchema<CustomerAreaPhoto>("POST", "/v1/customer-area/photo"),
      signal,
    });
  }

  chooseCustomerAreaPhoto(input: CustomerAreaPhotoInput) {
    return this.http.request({
      body: input,
      method: "PUT",
      path: "/v1/customer-area/photo",
      schema: routeSchema<CustomerAreaPhoto>("PUT", "/v1/customer-area/photo"),
    });
  }

  /** A página conta que foi aberta (D-260), mesmo se ela sair em seguida. */
  areaVisit(input: CustomerAreaVisitInput) {
    return this.http.request({
      body: input,
      keepalive: true,
      method: "POST",
      path: "/v1/customer-area/visit",
      schema: routeSchema<{ received: true }>(
        "POST",
        "/v1/customer-area/visit",
      ),
    });
  }

  /** Retrospectiva (D-267): a escolha dela e quantas clientes a têm. */
  recap(signal?: AbortSignal) {
    return this.http.request({
      path: "/v1/loyalty/recap",
      schema: routeSchema<RecapSettings>("GET", "/v1/loyalty/recap"),
      signal,
    });
  }

  chooseRecap(on: boolean) {
    return this.http.request({
      body: { on },
      method: "PUT",
      path: "/v1/loyalty/recap",
      schema: routeSchema<RecapSettings>("PUT", "/v1/loyalty/recap"),
    });
  }

  /** Quem abriu a própria página nos últimos dias. */
  areaVisits(signal?: AbortSignal) {
    return this.http.request({
      path: "/v1/loyalty/area-visits",
      schema: routeSchema<RecentAreaVisits>("GET", "/v1/loyalty/area-visits"),
      signal,
    });
  }

  customerAreaVisits(id: string, signal?: AbortSignal) {
    return this.http.request({
      path: `/v1/loyalty/customers/${encodeURIComponent(id)}/area-visits`,
      schema: routeSchema<CustomerAreaVisits>(
        "GET",
        "/v1/loyalty/customers/:id/area-visits",
      ),
      signal,
    });
  }

  useReward(id: string, input: LoyaltyUseRewardInput) {
    return this.http.request({
      body: input,
      method: "POST",
      path: `/v1/loyalty/rewards/${encodeURIComponent(id)}/use`,
      schema: routeSchema<LoyaltyReward>("POST", "/v1/loyalty/rewards/:id/use"),
    });
  }

  undoReward(id: string) {
    return this.http.request({
      method: "POST",
      path: `/v1/loyalty/rewards/${encodeURIComponent(id)}/undo`,
      schema: routeSchema<LoyaltyReward>(
        "POST",
        "/v1/loyalty/rewards/:id/undo",
      ),
    });
  }

  /** Etiquetas de até 100 atendimentos. */
  appointments(ids: readonly string[], signal?: AbortSignal) {
    return this.http.request({
      path: `/v1/loyalty/appointments?ids=${ids.map(encodeURIComponent).join(",")}`,
      schema: routeSchema<AppointmentLoyalty[]>(
        "GET",
        "/v1/loyalty/appointments",
      ),
      signal,
    });
  }

  // --- Indique e ganhe (D-249) ------------------------------------------------

  referralProgram(signal?: AbortSignal) {
    return this.http.request({
      path: "/v1/loyalty/referral-program",
      schema: routeSchema<ReferralProgramState>(
        "GET",
        "/v1/loyalty/referral-program",
      ),
      signal,
    });
  }

  saveReferralProgram(input: ReferralProgramInput) {
    return this.http.request({
      body: input,
      method: "PUT",
      path: "/v1/loyalty/referral-program",
      schema: routeSchema<ReferralProgramState>(
        "PUT",
        "/v1/loyalty/referral-program",
      ),
    });
  }

  turnOffReferrals() {
    return this.http.request({
      method: "DELETE",
      path: "/v1/loyalty/referral-program",
      schema: routeSchema<ReferralProgramState>(
        "DELETE",
        "/v1/loyalty/referral-program",
      ),
    });
  }

  referrals(signal?: AbortSignal) {
    return this.http.request({
      path: "/v1/loyalty/referrals",
      schema: routeSchema<ReferralOverview>("GET", "/v1/loyalty/referrals"),
      signal,
    });
  }

  referralQuestions(signal?: AbortSignal) {
    return this.http.request({
      path: "/v1/loyalty/referral-questions",
      schema: routeSchema<ReferralQuestions>(
        "GET",
        "/v1/loyalty/referral-questions",
      ),
      signal,
    });
  }

  registerReferral(input: ReferralInput) {
    return this.http.request({
      body: input,
      method: "POST",
      path: "/v1/loyalty/referrals",
      schema: routeSchema<Referral>("POST", "/v1/loyalty/referrals"),
    });
  }

  /** Qual cliente é a pessoa que a amiga citou. */
  resolveReferral(id: string, choice: ReferrerChoice) {
    return this.http.request({
      body: choice,
      method: "POST",
      path: `/v1/loyalty/referrals/${encodeURIComponent(id)}/referrer`,
      schema: routeSchema<Referral>(
        "POST",
        "/v1/loyalty/referrals/:id/referrer",
      ),
    });
  }

  /** Era outra pessoa: troca quem indicou uma indicação já registrada. */
  changeReferrer(id: string, choice: ReferrerChoice) {
    return this.http.request({
      body: choice,
      method: "PUT",
      path: `/v1/loyalty/referrals/${encodeURIComponent(id)}/referrer`,
      schema: routeSchema<Referral>("PUT", "/v1/loyalty/referrals/:id/referrer"),
    });
  }

  dismissReferral(id: string) {
    return this.http.request({
      method: "POST",
      path: `/v1/loyalty/referrals/${encodeURIComponent(id)}/dismiss`,
      schema: routeSchema<{ dismissed: true }>(
        "POST",
        "/v1/loyalty/referrals/:id/dismiss",
      ),
    });
  }

  customerReferrals(id: string, signal?: AbortSignal) {
    return this.http.request({
      path: `/v1/loyalty/customers/${encodeURIComponent(id)}/referrals`,
      schema: routeSchema<CustomerReferrals>(
        "GET",
        "/v1/loyalty/customers/:id/referrals",
      ),
      signal,
    });
  }

  /** "Ninguém indicou": a pergunta não volta. */
  noReferrer(id: string) {
    return this.http.request({
      method: "POST",
      path: `/v1/loyalty/customers/${encodeURIComponent(id)}/no-referrer`,
      schema: routeSchema<{ dismissed: true }>(
        "POST",
        "/v1/loyalty/customers/:id/no-referrer",
      ),
    });
  }

  /** O link do convite e o código para dizer em voz alta. */
  referralInvite(id: string) {
    return this.http.request({
      method: "POST",
      path: `/v1/loyalty/customers/${encodeURIComponent(id)}/invite`,
      schema: routeSchema<ReferralInviteLink>(
        "POST",
        "/v1/loyalty/customers/:id/invite",
      ),
    });
  }

  /** O convite aberto pela amiga, sem sessão. */
  referralInvitePage(token: string, signal?: AbortSignal) {
    return this.http.request({
      body: { token },
      method: "POST",
      path: "/v1/referral-invite",
      schema: routeSchema<ReferralInvitePage>("POST", "/v1/referral-invite"),
      signal,
    });
  }
}
