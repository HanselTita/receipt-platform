import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { PaymentsModule } from '../payments/payments.module';
import { PrismaModule } from '../prisma/prisma.module';

import { SubscriptionPaymentsController } from './subscription-payments.controller';
import { SubscriptionReceiptService } from './subscription-receipt.service';
import { SubscriptionsController } from './subscriptions.controller';
import { SubscriptionsService } from './subscriptions.service';

import { SubscriptionReconciliationScheduler } from './subscription-reconciliation.scheduler';
import { SubscriptionAuditService } from './subscription-audit.service';
import { GooglePlayBillingService } from './google-play-billing/google-play-billing.service';
import { GooglePlayTokenEncryptionService } from './google-play-billing/google-play-token-encryption.service';
import { CurrencyExchangeService } from './currency-exchange.service';

@Module({
  imports: [PrismaModule, AuthModule, PaymentsModule],

  controllers: [SubscriptionsController, SubscriptionPaymentsController],

  providers: [
    SubscriptionsService,
    SubscriptionReceiptService,
    SubscriptionReconciliationScheduler,
    SubscriptionAuditService,
    GooglePlayBillingService,
    GooglePlayTokenEncryptionService,
    CurrencyExchangeService,
  ],

  exports: [SubscriptionsService],
})
export class SubscriptionsModule {}

