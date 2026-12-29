-- Isolamento entre negocios no proprio banco (D-246). Segunda tranca, alem do
-- "tenantId" de cada consulta: sem app.tenant_id definido nenhuma linha e lida
-- nem gravada, e '*' e o acesso explicito a todos (administracao e trabalho de
-- fundo). FORCE faz valer tambem para o dono das tabelas, que e o papel do
-- servico. Nada e apagado nem reescrito.
--
-- Volta imediata, sem mexer nas tabelas (o codigo anterior nao define o valor):
--   ALTER ROLE <papel do servico> SET app.tenant_id = '*';

ALTER TABLE "ActivityLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ActivityLog" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "ActivityLog"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "Appointment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Appointment" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "Appointment"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "AppointmentEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AppointmentEvent" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "AppointmentEvent"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "AppointmentHold" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AppointmentHold" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "AppointmentHold"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "AppointmentItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AppointmentItem" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "AppointmentItem"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "AppointmentNotificationIntent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AppointmentNotificationIntent" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "AppointmentNotificationIntent"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "AppointmentSeries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AppointmentSeries" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "AppointmentSeries"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "AvailabilityException" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AvailabilityException" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "AvailabilityException"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "AvailabilityRule" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AvailabilityRule" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "AvailabilityRule"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "BlockSeries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "BlockSeries" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "BlockSeries"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "BookingGrant" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "BookingGrant" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "BookingGrant"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "CalendarMutationIdempotency" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CalendarMutationIdempotency" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "CalendarMutationIdempotency"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "CalendarSettings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CalendarSettings" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "CalendarSettings"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "Charge" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Charge" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "Charge"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "Customer" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Customer" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "Customer"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "CustomerNote" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CustomerNote" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "CustomerNote"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "CustomerRelation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CustomerRelation" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "CustomerRelation"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "CustomerTag" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CustomerTag" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "CustomerTag"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "ExternalEntityMap" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ExternalEntityMap" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "ExternalEntityMap"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "ImportDecision" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ImportDecision" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "ImportDecision"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "ImportItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ImportItem" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "ImportItem"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "ImportSession" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ImportSession" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "ImportSession"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "ImportSessionCategory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ImportSessionCategory" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "ImportSessionCategory"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "IntegrationConnection" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "IntegrationConnection" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "IntegrationConnection"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "MigrationConflict" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MigrationConflict" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "MigrationConflict"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "MigrationJob" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MigrationJob" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "MigrationJob"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "ReminderRule" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReminderRule" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "ReminderRule"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "ReminderSettings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReminderSettings" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "ReminderSettings"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "ReturnCampaign" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReturnCampaign" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "ReturnCampaign"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "ReturnCampaignTarget" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReturnCampaignTarget" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "ReturnCampaignTarget"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "ReturnSettings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReturnSettings" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "ReturnSettings"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "Service" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Service" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "Service"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "TimeBlock" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TimeBlock" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "TimeBlock"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');
