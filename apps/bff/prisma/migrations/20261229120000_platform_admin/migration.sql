-- Area administrativa (D-245). ADITIVA: nenhuma linha existente muda.
ALTER TABLE "User" ADD COLUMN "suspendedAt" TIMESTAMP(3), ADD COLUMN "suspendedReason" TEXT;

CREATE TABLE "UserActivityHour" (
    "userId" TEXT NOT NULL,
    "hour" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "UserActivityHour_pkey" PRIMARY KEY ("userId", "hour")
);
CREATE INDEX "UserActivityHour_hour_idx" ON "UserActivityHour"("hour");
ALTER TABLE "UserActivityHour" ADD CONSTRAINT "UserActivityHour_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PlatformAdmin" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PlatformAdmin_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PlatformAdmin_email_key" ON "PlatformAdmin"("email");

CREATE TABLE "PlatformAdminSession" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    CONSTRAINT "PlatformAdminSession_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PlatformAdminSession_tokenHash_key" ON "PlatformAdminSession"("tokenHash");
CREATE INDEX "PlatformAdminSession_adminId_idx" ON "PlatformAdminSession"("adminId");
ALTER TABLE "PlatformAdminSession" ADD CONSTRAINT "PlatformAdminSession_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "PlatformAdmin"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PlatformAdminToken" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PlatformAdminToken_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PlatformAdminToken_tokenHash_key" ON "PlatformAdminToken"("tokenHash");
CREATE INDEX "PlatformAdminToken_adminId_idx" ON "PlatformAdminToken"("adminId");
ALTER TABLE "PlatformAdminToken" ADD CONSTRAINT "PlatformAdminToken_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "PlatformAdmin"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PlatformAdminAction" (
    "id" TEXT NOT NULL,
    "adminEmail" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetUserId" TEXT,
    "detail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PlatformAdminAction_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PlatformAdminAction_createdAt_idx" ON "PlatformAdminAction"("createdAt");
CREATE INDEX "PlatformAdminAction_targetUserId_createdAt_idx" ON "PlatformAdminAction"("targetUserId", "createdAt");

CREATE TABLE "AiBalanceReading" (
    "id" TEXT NOT NULL,
    "amountUsd" DECIMAL(12,2) NOT NULL,
    "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" TEXT NOT NULL,
    CONSTRAINT "AiBalanceReading_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AiBalanceReading_readAt_idx" ON "AiBalanceReading"("readAt");

CREATE TABLE "ServiceHealthHour" (
    "service" TEXT NOT NULL,
    "hour" TIMESTAMP(3) NOT NULL,
    "checks" INTEGER NOT NULL DEFAULT 0,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "latencyTotalMs" INTEGER NOT NULL DEFAULT 0,
    "latencyMaxMs" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "ServiceHealthHour_pkey" PRIMARY KEY ("service", "hour")
);
CREATE INDEX "ServiceHealthHour_hour_idx" ON "ServiceHealthHour"("hour");

CREATE TABLE "PlatformIncident" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "detail" TEXT,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    CONSTRAINT "PlatformIncident_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PlatformIncident_openedAt_idx" ON "PlatformIncident"("openedAt");
CREATE UNIQUE INDEX "PlatformIncident_open_key" ON "PlatformIncident"("key") WHERE "closedAt" IS NULL;
