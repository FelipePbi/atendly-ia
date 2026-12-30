-- Senha temporaria para a administracao entrar numa conta (D-259).
CREATE TABLE "SupportAccess" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "adminEmail" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),

    CONSTRAINT "SupportAccess_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SupportAccess_passwordHash_key" ON "SupportAccess"("passwordHash");
CREATE INDEX "SupportAccess_userId_idx" ON "SupportAccess"("userId");

ALTER TABLE "SupportAccess" ADD CONSTRAINT "SupportAccess_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Quem da administracao abriu a sessao; nulo na sessao da propria pessoa.
ALTER TABLE "UserSession" ADD COLUMN "supportAdminEmail" TEXT;
