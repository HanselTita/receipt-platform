import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Header,
  UseGuards,
} from '@nestjs/common';

import { Throttle, ThrottlerGuard } from '@nestjs/throttler';

import { SubscriptionsService } from './subscriptions.service';

@Controller('subscriptions/payments')
export class SubscriptionPaymentsController {
  constructor(private readonly subscriptionsService: SubscriptionsService) {}

  /*
   * ============================================================
   * PAYUNIT WEBHOOK
   * ============================================================
   *
   * Public server-to-server route.
   *
   * It does NOT trust the notification as proof of payment.
   * The transaction is independently verified with PayUnit
   * before any subscription is activated.
   */

  @Post('payunit/notify')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ThrottlerGuard)
  @Throttle({
    default: {
      limit: 30,
      ttl: 60_000,
    },
  })
  notifyPayUnit(
    @Body()
    payload: unknown,
  ) {
    return this.subscriptionsService.processPayUnitNotification(payload);
  }
  /*
   * ============================================================
   * PAYUNIT SUCCESS REDIRECT
   * ============================================================
   *
   * This route does NOT activate a subscription.
   */

  @Get('payunit/success')
  @Header('Content-Type', 'text/html; charset=utf-8')
  paymentSuccess() {
    return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>Returning to SwiftBiz</title>
        </head>
        <body>
          <h2>Payment completed</h2>
          <p>Returning you to SwiftBiz...</p>

          <a href="mobile://subscriptions">
            Return to SwiftBiz
          </a>

          <script>
            window.location.href = 'mobile://subscriptions';
          </script>
        </body>
      </html>
    `;
  }
  /*
   * ============================================================
   * PAYUNIT CANCEL REDIRECT
   * ============================================================
   */

  @Get('payunit/cancel')
  @HttpCode(HttpStatus.OK)
  paymentCancelled() {
    return {
      status: 'cancelled',
      message: 'Payment was cancelled. You can return to SwiftReceipt.',
    };
  }
}
