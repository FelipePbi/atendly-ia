-- Isolamento entre negocios no proprio banco (D-246). Segunda tranca, alem do
-- "tenantId" de cada consulta: sem app.tenant_id definido nenhuma linha e lida
-- nem gravada, e '*' e o acesso explicito a todos (administracao e trabalho de
-- fundo). FORCE faz valer tambem para o dono das tabelas, que e o papel do
-- servico. Nada e apagado nem reescrito.
--
-- Volta imediata, sem mexer nas tabelas (o codigo anterior nao define o valor):
--   ALTER ROLE <papel do servico> SET app.tenant_id = '*';

ALTER TABLE "ActivationTestMilestone" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ActivationTestMilestone" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "ActivationTestMilestone"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "ActivationTestRun" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ActivationTestRun" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "ActivationTestRun"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "ActivityLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ActivityLog" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "ActivityLog"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "AiRun" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AiRun" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "AiRun"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "AiTenantConfig" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AiTenantConfig" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "AiTenantConfig"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "AiToolCall" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AiToolCall" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "AiToolCall"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "AiUsageEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AiUsageEvent" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "AiUsageEvent"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "ChannelConnection" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ChannelConnection" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "ChannelConnection"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "Contact" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Contact" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "Contact"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "Conversation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Conversation" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "Conversation"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "ConversationSession" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ConversationSession" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "ConversationSession"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "ConversationUsageHour" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ConversationUsageHour" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "ConversationUsageHour"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "CustomerMemory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CustomerMemory" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "CustomerMemory"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "Handoff" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Handoff" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "Handoff"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "HumanTakeover" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "HumanTakeover" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "HumanTakeover"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "KnowledgeChunk" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "KnowledgeChunk" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "KnowledgeChunk"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "KnowledgeDocument" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "KnowledgeDocument" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "KnowledgeDocument"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "Message" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Message" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "Message"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "MessageAttachment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MessageAttachment" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "MessageAttachment"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "OwnerQuestion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "OwnerQuestion" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "OwnerQuestion"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "ProcessedEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ProcessedEvent" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "ProcessedEvent"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');

ALTER TABLE "ReturnInvitation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReturnInvitation" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "ReturnInvitation"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');
