import type {
  Candle,
  CandleInterval,
  MarketDataPort,
  MarketQuote,
  MarketScanRequest,
} from '../ports/market-data';

const DEFAULT_BASE_URL = 'https://data-api.binance.vision';
const EXCLUDED_BASE_ASSETS = new Set([
  'AUD',
  'AEUR',
  'BIDR',
  'BUSD',
  'BRL',
  'DAI',
  'EUR',
  'FDUSD',
  'GBP',
  'GUSD',
  'IDRT',
  'LUSD',
  'NGN',
  'RUB',
  'BFUSD',
  'EURI',
  'PYUSD',
  'RLUSD',
  'SUSD',
  'TUSD',
  'TRY',
  'UAH',
  'USDC',
  'USDD',
  'USD0',
  'USD1',
  'USDE',
  'USDS',
  'USDP',
  'USTC',
  'WUSD',
  'XUSD',
  'ZAR',
]);
const LEVERAGED_SUFFIXES = ['UP', 'DOWN', 'BULL', 'BEAR'];

interface BinanceMarketDataOptions {
  fetch?: typeof fetch;
  baseUrl?: string;
  maxAutoMarkets?: number;
  now?: () => Date;
}

interface MiniTicker {
  symbol: string;
  openPrice: string;
  lastPrice: string;
  quoteVolume: string;
}

type BinanceKline = [number, string, string, string, string, string, ...unknown[]];

export class BinanceMarketDataAdapter implements MarketDataPort {
  private readonly fetcher: typeof fetch;
  private readonly baseUrl: string;
  private readonly maxAutoMarkets: number;
  private readonly now: () => Date;

  constructor(options: BinanceMarketDataOptions = {}) {
    this.fetcher = options.fetch ?? fetch;
    this.baseUrl = options.baseUrl ?? DEFAULT_BASE_URL;
    this.maxAutoMarkets = options.maxAutoMarkets ?? 12;
    this.now = options.now ?? (() => new Date());
  }

  async scanMarkets(request: MarketScanRequest): Promise<MarketQuote[]> {
    const tickers = await this.getMiniTickers();
    const tickerBySymbol = new Map(tickers.map((ticker) => [ticker.symbol, ticker]));
    const heldSymbols = normalizeSymbols(request.includeSymbols ?? []);
    const universeSymbols =
      request.universe === 'auto'
        ? tickers
            .filter((ticker) => isEligibleUsdtMarket(ticker.symbol))
            .sort((left, right) => Number(right.quoteVolume) - Number(left.quoteVolume))
            .slice(0, this.maxAutoMarkets)
            .map((ticker) => ticker.symbol)
        : normalizeSymbols(request.universe);
    const symbols = normalizeSymbols([...heldSymbols, ...universeSymbols]);

    const results = await Promise.allSettled(
      symbols.map(async (symbol): Promise<MarketQuote> => {
        const candles = await this.getCandles(symbol, '1m', Math.max(2, request.lookbackMinutes + 1));
        if (candles.length < 2) throw new Error(`Not enough candle data for ${symbol}.`);
        const first = candles[0];
        const last = candles.at(-1)!;
        const ticker = tickerBySymbol.get(symbol);
        return {
          symbol,
          price: last.close,
          momentumPercent: percentChange(first.open, last.close),
          change24hPercent: ticker ? percentChange(Number(ticker.openPrice), Number(ticker.lastPrice)) : 0,
          quoteVolume: Number(ticker?.quoteVolume ?? 0),
          observedAt: this.now().toISOString(),
        };
      }),
    );

    const quotes = results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
    const returnedSymbols = new Set(quotes.map((quote) => quote.symbol));
    const missingHeldSymbols = heldSymbols.filter((symbol) => !returnedSymbols.has(symbol));
    if (missingHeldSymbols.length) {
      throw new Error(`Held-position market data unavailable: ${missingHeldSymbols.join(', ')}.`);
    }
    return quotes;
  }

  async getCandles(symbol: string, interval: CandleInterval, limit: number): Promise<Candle[]> {
    const normalizedSymbol = normalizeSymbol(symbol);
    const safeLimit = Math.min(500, Math.max(2, Math.trunc(limit)));
    const rows = await this.request<BinanceKline[]>(
      `/api/v3/klines?symbol=${normalizedSymbol}&interval=${interval}&limit=${safeLimit}`,
    );

    return rows.map((row) => ({
      time: Math.floor(row[0] / 1_000),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5]),
    }));
  }

  private getMiniTickers() {
    return this.request<MiniTicker[]>('/api/v3/ticker/24hr?type=MINI');
  }

  private async request<T>(path: string): Promise<T> {
    const response = await this.fetcher(`${this.baseUrl}${path}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Binance market data failed (${response.status}): ${body.slice(0, 160)}`);
    }
    return (await response.json()) as T;
  }
}

function normalizeSymbols(symbols: string[]) {
  return [...new Set(symbols.map(normalizeSymbol))].slice(0, 20);
}

function normalizeSymbol(symbol: string) {
  const normalized = symbol.trim().toUpperCase();
  if (!/^[A-Z0-9]{5,20}$/.test(normalized)) throw new Error(`Unsupported Binance symbol: ${symbol}`);
  return normalized;
}

function isEligibleUsdtMarket(symbol: string) {
  if (!symbol.endsWith('USDT')) return false;
  const baseAsset = symbol.slice(0, -4);
  if (EXCLUDED_BASE_ASSETS.has(baseAsset)) return false;
  return !LEVERAGED_SUFFIXES.some(
    (suffix) => baseAsset.endsWith(suffix) && baseAsset.length - suffix.length >= 3,
  );
}

function percentChange(start: number, end: number) {
  if (!Number.isFinite(start) || start === 0 || !Number.isFinite(end)) return 0;
  return Math.round(((end - start) / start) * 10_000) / 100;
}
