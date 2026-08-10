export interface ExchangeRatePort {
  getRate(base: string, quote: string): Promise<{ rate: number; asOf: string }>;
}
