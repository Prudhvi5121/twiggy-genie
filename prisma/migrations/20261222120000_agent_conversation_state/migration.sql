ALTER TABLE "Conversation" ADD COLUMN "state" TEXT NOT NULL DEFAULT '{}';

ALTER TABLE "ConversationMessage" ADD COLUMN "requestId" TEXT;
ALTER TABLE "ConversationMessage" ADD COLUMN "turnId" TEXT;

CREATE UNIQUE INDEX "ConversationMessage_requestId_key" ON "ConversationMessage"("requestId");
CREATE UNIQUE INDEX "ConversationMessage_turnId_key" ON "ConversationMessage"("turnId");
CREATE INDEX "ConversationMessage_conversationId_createdAt_idx" ON "ConversationMessage"("conversationId", "createdAt");
