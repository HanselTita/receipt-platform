import * as https from 'node:https';

import { BadGatewayException, Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type {
  InitializePaymentInput,
  InitializePaymentResult,
  PaymentProviderAdapter,
  VerifiedPaymentResult,
  VerifyPaymentInput,
} from '../payment-provider.interface';

/*
 * ============================================================
 * HTTP RESPONSE TYPE
 * ============================================================
 */

type PayUnitHttpResponse = {
  status: number;
  ok: boolean;
  json: () => Promise<unknown>;
};

/*
 * ============================================================
 * PAYUNIT INITIALIZE RESPONSE
 * ============================================================
 */

type PayUnitInitializeResponse = {
  status?: string;
  statusCode?: number;
  message?: string;

  data?: {
    redirect?: string;
  } | null;
};

/*
 * ============================================================
 * PAYUNIT CHECKOUT STATUS
 * ============================================================
 */

type PayUnitTransactionStatus =
  | 'INITIATE'
  | 'INITIATED'
  | 'PENDING'
  | 'PROCESSING'
  | 'FAILED'
  | 'CANCELLED'
  | 'CANCELED'
  | 'SUCCESS';

type PayUnitCheckoutTransaction = {
  id?: number;
  transaction_id?: string;
  card_payment_url?: string | null;
  amount?: number | string;
  currency?: string;
  mode?: string;
  username?: string;
  message?: string | null;
  status?: PayUnitTransactionStatus | string;
  updated_at?: string;
  created_at?: string;
  deleted_at?: string | null;
};

type PayUnitStatusResponse = {
  status?: string;
  statusCode?: number;
  message?: string;

  data?: {
    id?: number;
    checkout_id?: string;
    transaction_id?: string;
    mode?: string;
    checkout_mode?: string;
    status?: PayUnitTransactionStatus | string;
    phone_number_collection?: boolean;
    address_collection?: boolean;
    notify_url?: string | null;
    checkout_card_redirect_url?: string | null;
    cancel_url?: string | null;
    success_url?: string | null;
    total_amount?: number | string;
    currency?: string;
    updated_at?: string;
    transaction?: PayUnitCheckoutTransaction | null;
  } | null;
};

@Injectable()
export class PayUnitProvider implements PaymentProviderAdapter {
  private readonly baseUrl = 'https://gateway.payunit.net';

  constructor(private readonly configService: ConfigService) {}

  /*
   * ============================================================
   * NATIVE HTTPS REQUEST
   * ============================================================
   *
   * Uses Node.js native HTTPS instead of global fetch().
   *
   * This avoids the Undici connection timeout encountered
   * with PayUnit's gateway infrastructure.
   */

  private requestPayUnit(
    url: string,
    method: 'GET' | 'POST',
    headers: Record<string, string>,
    body?: unknown,
  ): Promise<PayUnitHttpResponse> {
    return new Promise((resolve, reject) => {
      let parsedUrl: URL;

      try {
        parsedUrl = new URL(url);

        if (parsedUrl.protocol !== 'https:') {
          reject(new Error('PayUnit requests must use HTTPS.'));
          return;
        }
      } catch (error) {
        reject(error);
        return;
      }

      const requestBody = body !== undefined ? JSON.stringify(body) : undefined;

      const requestHeaders = { ...headers };

      if (requestBody !== undefined) {
        requestHeaders['Content-Length'] = String(Buffer.byteLength(requestBody));
      }

      const request = https.request(
        parsedUrl,
        {
          method,
          headers: requestHeaders,
          timeout: 30000,
        },
        (response) => {
          const chunks: Buffer[] = [];

          response.on('data', (chunk: Buffer | string) => {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          });

          response.on('error', reject);

          response.on('end', () => {
            const responseText = Buffer.concat(chunks).toString('utf8');

            resolve({
              status: response.statusCode ?? 0,

              ok: (response.statusCode ?? 0) >= 200 && (response.statusCode ?? 0) < 300,

              json: async () => JSON.parse(responseText) as unknown,
            });
          });
        },
      );

      request.on('timeout', () => {
        request.destroy(new Error('PayUnit request timed out.'));
      });

      request.on('error', reject);

      if (requestBody !== undefined) {
        request.write(requestBody);
      }

      request.end();
    });
  }

  /*
   * ============================================================
   * INITIALIZE PAYMENT
   * ============================================================
   */

  async initializePayment(input: InitializePaymentInput): Promise<InitializePaymentResult> {
    const credentials = this.getCredentials();

    const successUrl = this.getRequiredConfig('PAYUNIT_SUCCESS_URL');

    const cancelUrl = this.getRequiredConfig('PAYUNIT_CANCEL_URL');

    const notifyUrl = this.getRequiredConfig('PAYUNIT_NOTIFY_URL');

    const amount = Number(input.amount);

    if (!Number.isFinite(amount) || amount <= 0) {
      throw new InternalServerErrorException('Invalid payment amount.');
    }

    let response: PayUnitHttpResponse;

    try {
      response = await this.requestPayUnit(
        `${this.baseUrl}/api/gateway/checkout/initialize`,
        'POST',
        {
          Authorization: credentials.authorization,
          'x-api-key': credentials.applicationToken,
          mode: credentials.mode,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        {
          cancel_url: cancelUrl,
          success_url: successUrl,
          notify_url: notifyUrl,
          currency: input.currency,

          /*
           * Checkout mode is different from the test/live header.
           */
          mode: 'payment',

          transaction_id: input.reference,
          total_amount: amount,

          items: [
            {
              price_description: {
                unit_amount: amount,
              },

              product_description: {
                name: input.description,

                image_url: 'https://via.placeholder.com/512',

                about_product: input.description,
              },

              quantity: 1,
            },
          ],

          meta: {
            phone_number_collection: true,
            address_collection: false,
          },
        },
      );
    } catch (error) {
      console.error('PayUnit initialization network error', {
        reference: input.reference,

        message: error instanceof Error ? error.message : 'Unknown network error',
      });

      throw new BadGatewayException('Unable to connect to PayUnit.');
    }

    const responseBody = await this.readJsonResponse<PayUnitInitializeResponse>(response);

    if (!response.ok || responseBody?.status?.trim().toUpperCase() !== 'SUCCESS') {
      console.error('PayUnit initialization failed', {
        reference: input.reference,
        httpStatus: response.status,
        status: responseBody?.status ?? null,
        statusCode: responseBody?.statusCode ?? null,
        message: responseBody?.message ?? null,
      });

      throw new BadGatewayException(
        responseBody?.message || 'Unable to initialize PayUnit payment.',
      );
    }

    const checkoutUrl = responseBody.data?.redirect;

    if (!checkoutUrl) {
      console.error('PayUnit initialization response contained no redirect URL:', responseBody);

      throw new BadGatewayException('PayUnit did not return a checkout URL.');
    }

    /*
     * ============================================================
     * EXTRACT PAYUNIT CHECKOUT ID
     * ============================================================
     */

    const checkoutId = this.extractCheckoutId(checkoutUrl);

    if (!checkoutId) {
      console.error('Unable to determine PayUnit checkout ID', {
        reference: input.reference,
        checkoutUrl,
      });

      throw new BadGatewayException('PayUnit returned an invalid checkout identifier.');
    }

    console.log('PayUnit checkout initialized', {
      reference: input.reference,
      checkoutId,
    });

    return {
      checkoutUrl,

      providerReference: input.reference,

      providerTransactionId: checkoutId,
    };
  }

  /*
   * ============================================================
   * VERIFY PAYMENT
   * ============================================================
   */

  async verifyPayment(input: VerifyPaymentInput): Promise<VerifiedPaymentResult> {
    const credentials = this.getCredentials();

    const checkoutId = input.providerTransactionId?.trim();

    if (!checkoutId) {
      console.error('Cannot verify PayUnit checkout: checkout ID missing', {
        reference: input.reference,
        providerReference: input.providerReference ?? null,
      });

      throw new BadGatewayException('PayUnit checkout ID is missing for this payment.');
    }

    if (!checkoutId.startsWith('PU_')) {
      console.error('Invalid PayUnit checkout ID', {
        reference: input.reference,
        checkoutId,
      });

      throw new BadGatewayException('Stored PayUnit checkout identifier is invalid.');
    }

    let response: PayUnitHttpResponse;

    try {
      response = await this.requestPayUnit(
        `${this.baseUrl}/api/gateway/checkout/status/${encodeURIComponent(checkoutId)}`,
        'GET',
        {
          Authorization: credentials.authorization,
          'x-api-key': credentials.applicationToken,
          mode: credentials.mode,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
      );
    } catch (error) {
      console.error('PayUnit verification network error', {
        reference: input.reference,
        checkoutId,

        message: error instanceof Error ? error.message : 'Unknown network error',
      });

      throw new BadGatewayException('Unable to verify payment with PayUnit.');
    }

    const responseBody = await this.readJsonResponse<PayUnitStatusResponse>(response);

    console.log('PayUnit verification response', {
      reference: input.reference,
      checkoutId,
      requestStatus: responseBody?.status ?? null,
      checkoutStatus: responseBody?.data?.status ?? null,
      transactionStatus: responseBody?.data?.transaction?.status ?? null,
      returnedCheckoutId: responseBody?.data?.checkout_id ?? null,
      returnedTransactionId: responseBody?.data?.transaction_id ?? null,
    });

    if (!response.ok) {
      console.error('PayUnit checkout status HTTP failure', {
        reference: input.reference,
        checkoutId,
        httpStatus: response.status,
        providerStatus: responseBody?.status ?? null,
        providerStatusCode: responseBody?.statusCode ?? null,
        message: responseBody?.message ?? null,
      });

      throw new BadGatewayException(
        responseBody?.message ||
          `PayUnit payment verification failed with HTTP ${response.status}.`,
      );
    }

    const requestStatus = responseBody?.status?.trim().toUpperCase();

    if (requestStatus && requestStatus !== 'SUCCESS') {
      console.error('PayUnit checkout status request rejected', {
        reference: input.reference,
        checkoutId,
        responseBody,
      });

      throw new BadGatewayException(
        responseBody?.message || 'PayUnit rejected the payment verification request.',
      );
    }

    if (!responseBody?.data) {
      console.warn('PayUnit checkout status succeeded but returned no checkout data', {
        reference: input.reference,
        checkoutId,
      });

      return {
        successful: false,
        amount: '0',
        currency: '',
        providerTransactionId: checkoutId,
        providerReference: input.providerReference ?? input.reference,
        rawStatus: 'PENDING',
      };
    }

    const data = responseBody.data;

    /*
     * ============================================================
     * PAYMENT STATUS
     * ============================================================
     */

    const checkoutStatus = data.status?.trim().toUpperCase();

    const nestedTransactionStatus = data.transaction?.status?.trim().toUpperCase();

    const rawStatus = checkoutStatus ?? nestedTransactionStatus ?? 'PENDING';

    const successful = rawStatus === 'SUCCESS';

    /*
     * ============================================================
     * AMOUNT
     * ============================================================
     */

    const amount =
      data.total_amount !== undefined && data.total_amount !== null
        ? String(data.total_amount)
        : data.transaction?.amount !== undefined && data.transaction?.amount !== null
          ? String(data.transaction.amount)
          : '0';

    /*
     * ============================================================
     * CURRENCY
     * ============================================================
     */

    const currency =
      data.currency?.trim().toUpperCase() ?? data.transaction?.currency?.trim().toUpperCase() ?? '';

    /*
     * ============================================================
     * IDENTIFIERS
     * ============================================================
     */

    const returnedCheckoutId = data.checkout_id?.trim() || checkoutId;

    const providerReference =
      data.transaction_id?.trim() || input.providerReference || input.reference;

    return {
      successful,
      amount,
      currency,
      providerTransactionId: returnedCheckoutId,
      providerReference,
      rawStatus,
    };
  }

  /*
   * ============================================================
   * EXTRACT CHECKOUT ID
   * ============================================================
   */

  private extractCheckoutId(checkoutUrl: string): string | null {
    try {
      const parsedUrl = new URL(checkoutUrl);

      const pathParts = parsedUrl.pathname
        .split('/')
        .map((part) => part.trim())
        .filter((part) => part.length > 0);

      const candidate = pathParts[pathParts.length - 1];

      if (candidate?.startsWith('PU_')) {
        return candidate;
      }
    } catch (error) {
      console.warn('Unable to parse PayUnit checkout URL normally', {
        checkoutUrl,

        message: error instanceof Error ? error.message : 'Unknown URL parsing error',
      });
    }

    const match = checkoutUrl.match(/PU_[A-Za-z0-9_-]+/);

    return match?.[0] ?? null;
  }

  /*
   * ============================================================
   * READ JSON RESPONSE
   * ============================================================
   */

  private async readJsonResponse<T>(response: PayUnitHttpResponse): Promise<T | undefined> {
    try {
      return (await response.json()) as T;
    } catch (error) {
      console.error('PayUnit returned a non-JSON response', {
        httpStatus: response.status,

        message: error instanceof Error ? error.message : 'Unknown JSON parsing error',
      });

      return undefined;
    }
  }

  /*
   * ============================================================
   * CREDENTIALS
   * ============================================================
   */

  private getCredentials() {
    const apiUser = this.getRequiredConfig('PAYUNIT_API_USER');

    const apiPassword = this.getRequiredConfig('PAYUNIT_API_PASSWORD');

    const applicationToken = this.getRequiredConfig('PAYUNIT_APPLICATION_TOKEN');

    const mode = this.configService.get<string>('PAYUNIT_MODE', 'test').trim().toLowerCase();

    if (mode !== 'test' && mode !== 'live') {
      throw new InternalServerErrorException('PAYUNIT_MODE must be either "test" or "live".');
    }

    const encodedCredentials = Buffer.from(`${apiUser}:${apiPassword}`).toString('base64');

    return {
      authorization: `Basic ${encodedCredentials}`,
      applicationToken,
      mode,
    };
  }

  /*
   * ============================================================
   * REQUIRED CONFIG
   * ============================================================
   */

  private getRequiredConfig(name: string): string {
    const value = this.configService.get<string>(name);

    if (!value?.trim()) {
      throw new InternalServerErrorException(`${name} is not configured.`);
    }

    return value.trim();
  }
}
