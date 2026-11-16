-- CreateTable
CREATE TABLE "GooglePlaySubscription" (
    "id" TEXT NOT NULL,
    "purchaseTokenEncrypted" TEXT NOT NULL,
    "purchaseTokenHash" TEXT NOT NULL,
    "linkedPurchaseTokenHash" TEXT,
    "productId" TEXT NOT NULL,
    "basePlanId" TEXT NOT NULL,
    "latestOrderId" TEXT,
    "subscriptionState" TEXT NOT NULL,
    "autoRenewEnabled" BOOLEAN NOT NULL DEFAULT false,
    "startTime" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "acknowledgementState" TEXT,
    "lastVerifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "businessId" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,

    CONSTRAINT "GooglePlaySubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GooglePlayNotification" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "notificationType" INTEGER,
    "eventTime" TIMESTAMP(3),
    "purchaseTokenHash" TEXT,
    "productId" TEXT,
    "processingStatus" TEXT NOT NULL DEFAULT 'RECEIVED',
    "processedAt" TIMESTAMP(3),
    "errorMessage" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "businessId" TEXT,
    "googlePlaySubscriptionId" TEXT,

    CONSTRAINT "GooglePlayNotification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GooglePlaySubscription_purchaseTokenHash_key" ON "GooglePlaySubscription"("purchaseTokenHash");

-- CreateIndex
CREATE INDEX "GooglePlaySubscription_businessId_idx" ON "GooglePlaySubscription"("businessId");

-- CreateIndex
CREATE INDEX "GooglePlaySubscription_subscriptionId_idx" ON "GooglePlaySubscription"("subscriptionId");

-- CreateIndex
CREATE INDEX "GooglePlaySubscription_linkedPurchaseTokenHash_idx" ON "GooglePlaySubscription"("linkedPurchaseTokenHash");

-- CreateIndex
CREATE INDEX "GooglePlaySubscription_subscriptionState_idx" ON "GooglePlaySubscription"("subscriptionState");

-- CreateIndex
CREATE INDEX "GooglePlaySubscription_expiresAt_idx" ON "GooglePlaySubscription"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "GooglePlayNotification_messageId_key" ON "GooglePlayNotification"("messageId");

-- CreateIndex
CREATE INDEX "GooglePlayNotification_purchaseTokenHash_idx" ON "GooglePlayNotification"("purchaseTokenHash");

-- CreateIndex
CREATE INDEX "GooglePlayNotification_businessId_idx" ON "GooglePlayNotification"("businessId");

-- CreateIndex
CREATE INDEX "GooglePlayNotification_processingStatus_idx" ON "GooglePlayNotification"("processingStatus");

-- CreateIndex
CREATE INDEX "GooglePlayNotification_receivedAt_idx" ON "GooglePlayNotification"("receivedAt");

-- AddForeignKey
ALTER TABLE "GooglePlaySubscription" ADD CONSTRAINT "GooglePlaySubscription_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GooglePlaySubscription" ADD CONSTRAINT "GooglePlaySubscription_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GooglePlayNotification" ADD CONSTRAINT "GooglePlayNotification_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GooglePlayNotification" ADD CONSTRAINT "GooglePlayNotification_googlePlaySubscriptionId_fkey" FOREIGN KEY ("googlePlaySubscriptionId") REFERENCES "GooglePlaySubscription"("id") ON DELETE SET NULL ON UPDATE CASCADE;
