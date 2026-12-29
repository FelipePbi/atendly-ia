import {
  BffHttpClient,
  type BffHttpClientOptions,
} from "../http/BffHttpClient";
import { BffAccountService } from "./BffAccountService";
import { BffActivationTestService } from "./BffActivationTestService";
import { BffActivityService } from "./BffActivityService";
import { BffAuthService } from "./BffAuthService";
import { BffCalendarService } from "./BffCalendarService";
import { BffChargeService } from "./BffChargeService";
import { BffConversationService } from "./BffConversationService";
import { BffCustomerReturnService } from "./BffCustomerReturnService";
import { BffCustomerService } from "./BffCustomerService";
import { BffDashboardService } from "./BffDashboardService";
import { BffFeatureService } from "./BffFeatureService";
import { BffKnowledgeService } from "./BffKnowledgeService";
import { BffLoyaltyService } from "./BffLoyaltyService";
import { BffMigrationService } from "./BffMigrationService";
import { BffNotificationService } from "./BffNotificationService";
import { BffOnboardingService } from "./BffOnboardingService";
import { BffOwnerQuestionService } from "./BffOwnerQuestionService";
import { BffRetentionService } from "./BffRetentionService";
import { BffRevenueService } from "./BffRevenueService";
import { BffServiceCatalogService } from "./BffServiceCatalogService";
import { BffSettingsService } from "./BffSettingsService";
import { BffStatusService } from "./BffStatusService";
import { BffWhatsAppService } from "./BffWhatsAppService";

export interface BffServiceRegistry {
  account: BffAccountService;
  activationTest: BffActivationTestService;
  activity: BffActivityService;
  auth: BffAuthService;
  calendar: BffCalendarService;
  conversations: BffConversationService;
  customerReturn: BffCustomerReturnService;
  customers: BffCustomerService;
  dashboard: BffDashboardService;
  features: BffFeatureService;
  knowledge: BffKnowledgeService;
  loyalty: BffLoyaltyService;
  migration: BffMigrationService;
  notifications: BffNotificationService;
  onboarding: BffOnboardingService;
  charges: BffChargeService;
  ownerQuestions: BffOwnerQuestionService;
  retention: BffRetentionService;
  revenue: BffRevenueService;
  serviceCatalog: BffServiceCatalogService;
  settings: BffSettingsService;
  status: BffStatusService;
  whatsapp: BffWhatsAppService;
}

export interface BffServiceRegistryOptions extends Omit<
  BffHttpClientOptions,
  "baseUrl"
> {
  baseUrl?: string;
}

export function createBffServiceRegistry(
  options: BffServiceRegistryOptions = {},
): BffServiceRegistry {
  const http = new BffHttpClient({
    ...options,
    baseUrl: options.baseUrl ?? requiredBffBaseUrl(),
  });

  return {
    account: new BffAccountService(http),
    activationTest: new BffActivationTestService(http),
    activity: new BffActivityService(http),
    auth: new BffAuthService(http),
    calendar: new BffCalendarService(http),
    conversations: new BffConversationService(http),
    customerReturn: new BffCustomerReturnService(http),
    customers: new BffCustomerService(http),
    dashboard: new BffDashboardService(http),
    features: new BffFeatureService(http),
    knowledge: new BffKnowledgeService(http),
    loyalty: new BffLoyaltyService(http),
    migration: new BffMigrationService(http),
    notifications: new BffNotificationService(http),
    onboarding: new BffOnboardingService(http),
    charges: new BffChargeService(http),
    ownerQuestions: new BffOwnerQuestionService(http),
    retention: new BffRetentionService(http),
    revenue: new BffRevenueService(http),
    serviceCatalog: new BffServiceCatalogService(http),
    settings: new BffSettingsService(http),
    status: new BffStatusService(http),
    whatsapp: new BffWhatsAppService(http),
  };
}

function requiredBffBaseUrl(): string {
  const value = process.env.NEXT_PUBLIC_BFF_URL?.trim();
  if (!value) {
    throw new Error("NEXT_PUBLIC_BFF_URL is required to use BFF services.");
  }
  return value;
}
