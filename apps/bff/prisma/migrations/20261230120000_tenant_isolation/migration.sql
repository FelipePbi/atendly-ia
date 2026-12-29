-- Limite de tentativas por conta (D-246).
CREATE TABLE "AuthThrottle" (
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL,
    "blockedUntil" TIMESTAMPTZ(3),
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AuthThrottle_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "AuthThrottle_expiresAt_idx" ON "AuthThrottle"("expiresAt");

CREATE INDEX "AuthThrottle_blockedUntil_idx" ON "AuthThrottle"("blockedUntil");

-- Isolamento entre negocios no proprio banco (D-246). Segunda tranca, alem do
-- "tenantId" de cada consulta: sem app.tenant_id definido nenhuma linha e lida
-- nem gravada, e '*' e o acesso explicito a todos (administracao e trabalho de
-- fundo). FORCE faz valer tambem para o dono das tabelas, que e o papel do
-- servico. Nada e apagado nem reescrito.
--
-- Volta imediata, sem mexer nas tabelas (o codigo anterior nao define o valor):
--   ALTER ROLE <papel do servico> SET app.tenant_id = '*';

ALTER TABLE "AccountDeletion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AccountDeletion" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "AccountDeletion"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "ActivityLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ActivityLog" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "ActivityLog"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "AgendaViewPreference" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AgendaViewPreference" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "AgendaViewPreference"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "AiSettings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AiSettings" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "AiSettings"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "BusinessProfile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "BusinessProfile" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "BusinessProfile"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "NotificationPreference" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "NotificationPreference" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "NotificationPreference"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "NotificationSyncState" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "NotificationSyncState" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "NotificationSyncState"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "RetentionSettings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RetentionSettings" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "RetentionSettings"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "RetentionSweepState" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RetentionSweepState" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "RetentionSweepState"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "Tenant" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Tenant" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "Tenant"
  USING ("id" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("id" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "TenantMember" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TenantMember" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "TenantMember"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "TenantNotification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TenantNotification" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "TenantNotification"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "WhatsAppInstance" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WhatsAppInstance" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "WhatsAppInstance"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');
