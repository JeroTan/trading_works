import {
  BinanceSpotExecutionAdapter,
  type BinanceSpotExecutionOptions,
} from './binance-testnet-execution';
import type { OrderRequest } from '../ports/execution';

interface BinanceMainnetExecutionOptions
  extends Omit<BinanceSpotExecutionOptions, 'baseUrl' | 'environmentName'> {
  baseUrl?: string;
  maxBuyQuoteAmount: number;
}

export class BinanceMainnetExecutionAdapter extends BinanceSpotExecutionAdapter {
  private readonly mainnetFetcher: typeof fetch;
  private readonly mainnetBaseUrl: string;
  private readonly liveMaxBuyQuoteAmount: number;
  private readonly marketRules = new Map<string, MarketRules>();

  constructor(options: BinanceMainnetExecutionOptions) {
    const baseUrl = options.baseUrl ?? 'https://api.binance.com';
    super({
      ...options,
      baseUrl,
      environmentName: 'Binance mainnet',
    });
    this.mainnetFetcher = options.fetch ?? fetch;
    this.mainnetBaseUrl = baseUrl;
    this.liveMaxBuyQuoteAmount = options.maxBuyQuoteAmount;
  }

  async minimumBuyQuoteAmount(symbol: string) {
    return (await this.loadMarketRules(symbol.toUpperCase())).minNotional;
  }

  override async placeOrder(request: OrderRequest) {
    if (request.side === 'buy') {
      if (request.quoteAmount > this.liveMaxBuyQuoteAmount) {
        throw new Error(
          `Binance mainnet buy ${request.quoteAmount.toFixed(2)} USDT exceeds live Order limit of ${this.liveMaxBuyQuoteAmount.toFixed(2)} USDT.`,
        );
      }
      const rules = await this.loadMarketRules(request.symbol.toUpperCase());
      if (request.quoteAmount < rules.minNotional) {
        throw new Error(`Binance mainnet buy is below ${request.symbol.toUpperCase()} minimum notional of ${rules.minNotional} USDT.`);
      }
      if (rules.maxNotional !== null && request.quoteAmount > rules.maxNotional) {
        throw new Error(`Binance mainnet buy exceeds ${request.symbol.toUpperCase()} maximum notional of ${rules.maxNotional} USDT.`);
      }
    }
    return super.placeOrder(request);
  }

  protected override async normalizeSellQuantity(symbol: string, baseQuantity: number) {
    const normalizedSymbol = symbol.toUpperCase();
    const lotSize = await this.loadMarketRules(normalizedSymbol);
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

  private async loadMarketRules(symbol: string) {
    const cached = this.marketRules.get(symbol);
    if (cached) return cached;
    const response = await this.mainnetFetcher(
      `${this.mainnetBaseUrl}/api/v3/exchangeInfo?symbol=${encodeURIComponent(symbol)}`,
      { signal: AbortSignal.timeout(10_000) },
    );
    const body = await response.json() as ExchangeInfoResponse;
    if (!response.ok) {
      throw new Error(`Binance mainnet exchange filters failed (${response.status}).`);
    }
    const market = body.symbols?.[0];
    if (!market || market.status !== 'TRADING' || market.quoteAsset !== 'USDT' || market.isSpotTradingAllowed === false) {
      throw new Error(`Binance mainnet market ${symbol} is not eligible for Spot trading.`);
    }
    if (market.orderTypes && !market.orderTypes.includes('MARKET')) {
      throw new Error(`Binance mainnet market ${symbol} does not support MARKET Orders.`);
    }
    if (market.quoteOrderQtyMarketAllowed === false) {
      throw new Error(`Binance mainnet market ${symbol} does not allow quote-sized MARKET Orders.`);
    }
    const filters = market.filters ?? [];
    const filter = filters.find((item) => item.filterType === 'MARKET_LOT_SIZE' && Number(item.stepSize) > 0) ??
      filters.find((item) => item.filterType === 'LOT_SIZE' && Number(item.stepSize) > 0);
    if (!filter) throw new Error(`Binance mainnet MARKET_LOT_SIZE is unavailable for ${symbol}.`);
    const notional = filters.find((item) => item.filterType === 'NOTIONAL')
      ?? filters.find((item) => item.filterType === 'MIN_NOTIONAL');
    const result = {
      minQty: positiveNumber(filter.minQty, 'minimum quantity'),
      maxQty: positiveNumber(filter.maxQty, 'maximum quantity'),
      stepSize: positiveNumber(filter.stepSize, 'step size'),
      precision: decimalPlaces(filter.stepSize),
      minNotional: optionalPositiveNumber(notional?.minNotional) ?? 0,
      maxNotional: optionalPositiveNumber(notional?.maxNotional),
    };
    this.marketRules.set(symbol, result);
    return result;
  }
}

interface ExchangeInfoResponse {
  symbols?: Array<{
    status?: string;
    quoteAsset?: string;
    isSpotTradingAllowed?: boolean;
    quoteOrderQtyMarketAllowed?: boolean;
    orderTypes?: string[];
    filters?: Array<{
      filterType?: string;
      minQty?: string;
      maxQty?: string;
      stepSize?: string;
      minNotional?: string;
      maxNotional?: string;
    }>;
  }>;
}

interface MarketRules {
  minQty: number;
  maxQty: number;
  stepSize: number;
  precision: number;
  minNotional: number;
  maxNotional: number | null;
}

function positiveNumber(value: string | undefined, label: string) {
  const parsed = Number(value);
  if (!(parsed > 0)) throw new Error(`Binance returned invalid MARKET_LOT_SIZE ${label}.`);
  return parsed;
}

function optionalPositiveNumber(value: string | undefined) {
  if (value === undefined) return null;
  const parsed = Number(value);
  return parsed > 0 ? parsed : null;
}

function decimalPlaces(value: string | undefined) {
  const fraction = value?.split('.')[1]?.replace(/0+$/, '') ?? '';
  return fraction.length;
}
