import type { ExchangeRatePort } from '../ports/exchange-rate';

interface FrankfurterExchangeRateOptions {
  fetch?: typeof fetch;
  baseUrl?: string;
}

interface FrankfurterRateResponse {
  date: string;
  base: string;
  quote: string;
  rate: number;
}

export class FrankfurterExchangeRateAdapter implements ExchangeRatePort {
  private readonly fetcher: typeof fetch;
  private readonly baseUrl: string;

  constructor(options: FrankfurterExchangeRateOptions = {}) {
    this.fetcher = options.fetch ?? fetch;
    this.baseUrl = options.baseUrl ?? 'https://api.frankfurter.dev/v2';
  }

  async getRate(base: string, quote: string) {
    const response = await this.fetcher(`${this.baseUrl}/rate/${base.toUpperCase()}/${quote.toUpperCase()}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) throw new Error(`Currency rate failed (${response.status}).`);
    const payload = (await response.json()) as FrankfurterRateResponse;
    return { rate: payload.rate, asOf: payload.date };
  }
}
