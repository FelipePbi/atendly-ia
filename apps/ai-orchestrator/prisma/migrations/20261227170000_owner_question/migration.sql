-- Pergunta da IA a profissional (2026-12-27, D-237). ADITIVA.
CREATE TABLE "OwnerQuestion" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "requestedDate" TEXT,
    "requestedTime" TEXT,
    "replyYes" TEXT NOT NULL,
    "replyNo" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "answer" TEXT,
    "answerText" TEXT,
    "bookingGrantId" TEXT,
    "grantedDate" TEXT,
    "grantedTime" TEXT,
    "answeredAt" TIMESTAMP(3),
    "answeredBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OwnerQuestion_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "OwnerQuestion_status_check" CHECK ("status" IN ('PENDING', 'ANSWERED')),
    CONSTRAINT "OwnerQuestion_answer_check" CHECK (("status" = 'PENDING' AND "answer" IS NULL) OR ("status" = 'ANSWERED' AND "answer" IN ('YES', 'NO')))
);

CREATE INDEX "OwnerQuestion_tenantId_status_createdAt_idx" ON "OwnerQuestion"("tenantId", "status", "createdAt");
CREATE INDEX "OwnerQuestion_tenantId_conversationId_createdAt_idx" ON "OwnerQuestion"("tenantId", "conversationId", "createdAt");
