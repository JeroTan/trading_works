import {
  BinanceSpotExecutionAdapter,
  type BinanceSpotExecutionOptions,
} from './binance-testnet-execution';

interface BinanceMainnetExecutionOptions
  extends Omit<BinanceSpotExecutionOptions, 'baseUrl' | 'environmentName'> {
  baseUrl?: string;
  maxBuyQuoteAmount: number;
}

export class BinanceMainnetExecutionAdapter extends BinanceSpotExecutionAdapter {
  private readonly mainnetFetcher: typeof fetch;
  private readonly mainnetBaseUrl: string;
  private readonly marketLotSizes = new Map<string, MarketLotSize>();

  constructor(options: BinanceMainnetExecutionOptions) {
    const baseUrl = options.baseUrl ?? 'https://api.binance.com';
    super({
      ...options,
      baseUrl,
      environmentName: 'Binance mainnet',
    });
    this.mainnetFetcher = options.fetch ?? fetch;
    this.mainnetBaseUrl = baseUrl;
  }

  protected override async normalizeSellQuantity(symbol: string, baseQuantity: number) {
    const normalizedSymbol = symbol.toUpperCase();
    const lotSize = this.marketLotSizes.get(normalizedSymbol) ?? await this.loadMarketLotSize(normalizedSymbol);
    if (baseQuantity > lotSize.maxQty) {
      throw new Error(`Binance mainnet sell quantity exceeds MARKET_LOT_SIZE maximum for ${normalizedSymbol}.`);
    }
    const units = Math.floor(baseQuantity / lotSize.stepSize + 1e-9);
    const normalized = Number((units * lotSize.stepSize).toFixed(lotSize.precision));
    if (normalized < lotSize.minQty) {
      throw new Error(`Binance mainnet sell quantity is below MARKET_LOT_SIZE minimum for ${normalizedSymbol}.`);
    }
    return normalized;
  }

  protected override async signedTimestamp() {
    const response = await this.mainnetFetcher(`${this.mainnetBaseUrl}/api/v3/time`, {
      signal: AbortSignal.timeout(10_000),
    });
    const body = await response.json() as { serverTime?: number };
    if (!response.ok || !Number.isFinite(body.serverTime)) {
      throw new Error(`Binance mainnet time check failed (${response.status}).`);
    }
    return body.serverTime as number;
  }

  private async loadMarketLotSize(symbol: string) {
    const response = await this.mainnetFetcher(
      `${this.mainnetBaseUrl}/api/v3/exchangeInfo?symbol=${encodeURIComponent(symbol)}`,
      { signal: AbortSignal.timeout(10_000) },
    );
    const body = await response.json() as ExchangeInfoResponse;
    if (!response.ok) {
      throw new Error(`Binance mainnet exchange filters failed (${response.status}).`);
    }
    const filters = body.symbols?.[0]?.filters ?? [];
    const filter = filters.find((item) => item.filterType === 'MARKET_LOT_SIZE' && Number(item.stepSize) > 0) ??
      filters.find((item) => item.filterType === 'LOT_SIZE' && Number(item.stepSize) > 0);
    if (!filter) throw new Error(`Binance mainnet MARKET_LOT_SIZE is unavailable for ${symbol}.`);
    const result = {
      minQty: positiveNumber(filter.minQty, 'minimum quantity'),
      maxQty: positiveNumber(filter.maxQty, 'maximum quantity'),
      stepSize: positiveNumber(filter.stepSize, 'step size'),
      precision: decimalPlaces(filter.stepSize),
    };
    this.marketLotSizes.set(symbol, result);
    return result;
  }
}

interface ExchangeInfoResponse {
  symbols?: Array<{
    filters?: Array<{
      filterType?: string;
      minQty?: string;
      maxQty?: string;
      stepSize?: string;
    }>;
  }>;
}

interface MarketLotSize {
  minQty: number;
  maxQty: number;
  stepSize: number;
  precision: number;
}

function positiveNumber(value: string | undefined, label: string) {
  const parsed = Number(value);
  if (!(parsed > 0)) throw new Error(`Binance returned invalid MARKET_LOT_SIZE ${label}.`);
  return parsed;
}

function decimalPlaces(value: string | undefined) {
  const fraction = value?.split('.')[1]?.replace(/0+$/, '') ?? '';
  return fraction.length;
}
