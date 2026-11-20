import {
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import Decimal from 'decimal.js';

type ExchangeRateResponse = {
  date: string;
  base: string;
  quote: string;
  rate: number;
};

type CachedExchangeRate = {
  rate: number;
  date: string;
  expiresAt: number;
};

export type CurrencyConversionResult = {
  amount: number;
  rate: number;
  date: string;
  fromCurrency: string;
  toCurrency: string;
};

@Injectable()
export class CurrencyExchangeService {
  private readonly cache = new Map<string, CachedExchangeRate>();
  private readonly cacheDurationMs = 24 * 60 * 60 * 1000;

  async convert(
    amount: number,
    fromCurrency: string,
    toCurrency: string,
  ): Promise<CurrencyConversionResult> {
    const from = this.normalizeCurrency(fromCurrency);
    const to = this.normalizeCurrency(toCurrency);

    if (!Number.isFinite(amount) || amount < 0) {
      throw new Error('The amount must be a valid non-negative number.');
    }

    if (from === to || amount === 0) {
      return {
        amount: this.roundAmount(amount, to),
        rate: 1,
        date: new Date().toISOString().slice(0, 10),
        fromCurrency: from,
        toCurrency: to,
      };
    }

    const rateData = await this.getExchangeRate(from, to);

    const convertedAmount = new Decimal(amount)
      .mul(rateData.rate)
      .toDecimalPlaces(
        this.getCurrencyFractionDigits(to),
        Decimal.ROUND_HALF_UP,
      );

    return {
      amount: convertedAmount.toNumber(),
      rate: rateData.rate,
      date: rateData.date,
      fromCurrency: from,
      toCurrency: to,
    };
  }

  private async getExchangeRate(
    from: string,
    to: string,
  ): Promise<CachedExchangeRate> {
    const cacheKey = `${from}_${to}`;
    const cached = this.cache.get(cacheKey);

    if (cached && cached.expiresAt > Date.now()) {
      return cached;
    }

    try {
      const response = await fetch(
        `https://api.frankfurter.dev/v2/rate/${from}/${to}`,
        {
          signal: AbortSignal.timeout(10000),
        },
      );

      if (!response.ok) {
        throw new Error(`Exchange-rate API returned ${response.status}.`);
      }

      const data = (await response.json()) as ExchangeRateResponse;

      if (
        data.base !== from ||
        data.quote !== to ||
        !Number.isFinite(data.rate) ||
        data.rate <= 0 ||
        !data.date
      ) {
        throw new Error('The exchange-rate API returned invalid data.');
      }

      const rateData: CachedExchangeRate = {
        rate: data.rate,
        date: data.date,
        expiresAt: Date.now() + this.cacheDurationMs,
      };

      this.cache.set(cacheKey, rateData);

      return rateData;
    } catch {
      if (cached) {
        return cached;
      }

      throw new ServiceUnavailableException(
        `Exchange rate for ${from} to ${to} is currently unavailable.`,
      );
    }
  }

  private normalizeCurrency(currency: string): string {
    const normalized = currency?.trim().toUpperCase();

    if (!normalized || !/^[A-Z]{3}$/.test(normalized)) {
      throw new Error('A valid three-letter currency code is required.');
    }

    return normalized;
  }

  private getCurrencyFractionDigits(currency: string): number {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
    }).resolvedOptions().maximumFractionDigits ?? 2;
  }

  private roundAmount(amount: number, currency: string): number {
    return new Decimal(amount)
      .toDecimalPlaces(
        this.getCurrencyFractionDigits(currency),
        Decimal.ROUND_HALF_UP,
      )
      .toNumber();
  }
}

