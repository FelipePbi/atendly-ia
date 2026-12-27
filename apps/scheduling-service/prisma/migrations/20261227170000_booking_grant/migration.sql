-- Horario liberado pela profissional para um caso (2026-12-27, D-237). ADITIVA.
CREATE TABLE "BookingGrant" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BookingGrant_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "BookingGrant_tenantId_startAt_idx" ON "BookingGrant"("tenantId", "startAt");
