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

interface ExchangeInfoResponse {
  symbols?: ExchangeSymbol[];
}

interface ExchangeSymbol {
  symbol: string;
  status: string;
  baseAsset: string;
  quoteAsset: string;
  isSpotTradingAllowed?: boolean;
  orderTypes?: string[];
}

type BinanceKline = [number, string, string, string, string, string, ...unknown[]];

export class BinanceMarketDataAdapter implements MarketDataPort {
  private readonly fetcher: typeof fetch;
  private readonly baseUrl: string;
  private readonly maxAutoMarkets: number | null;
  private readonly now: () => Date;
  private readonly priceHistory: PriceSnapshot[] = [];
  private marketCatalog: { expiresAtMs: number; symbols: Set<string> } | null = null;

  constructor(options: BinanceMarketDataOptions = {}) {
    this.fetcher = options.fetch ?? fetch;
    this.baseUrl = options.baseUrl ?? DEFAULT_BASE_URL;
    this.maxAutoMarkets = options.maxAutoMarkets ?? null;
    this.now = options.now ?? (() => new Date());
  }

  async scanMarkets(request: MarketScanRequest): Promise<MarketQuote[]> {
    const tickers = await this.getMiniTickers();
    const eligibleSymbols = await this.getEligibleSymbols();
    const tickerBySymbol = new Map(tickers.map((ticker) => [ticker.symbol, ticker]));
    const observedAt = this.now();
    this.capturePrices(tickers, observedAt.getTime());
    const heldSymbols = normalizeSymbols(request.includeSymbols ?? []);
    const autoSymbols = tickers
      .filter((ticker) => eligibleSymbols.has(ticker.symbol))
      .sort((left, right) => Number(right.quoteVolume) - Number(left.quoteVolume))
      .map((ticker) => ticker.symbol);
    const universeSymbols = request.universe === 'auto'
      ? this.maxAutoMarkets === null ? autoSymbols : autoSymbols.slice(0, this.maxAutoMarkets)
      : normalizeSymbols(request.universe).filter((symbol) => eligibleSymbols.has(symbol) || heldSymbols.includes(symbol));
    const symbols = normalizeSymbols([...heldSymbols, ...universeSymbols]);
    const quotes = symbols.flatMap((symbol): MarketQuote[] => {
      const ticker = tickerBySymbol.get(symbol);
      const price = Number(ticker?.lastPrice);
      if (!ticker || !(price > 0)) return [];
      return [{
        symbol,
        price,
        momentumPercent: this.windowMomentum(symbol, request.lookbackMinutes, observedAt.getTime()),
        change24hPercent: percentChange(Number(ticker.openPrice), price),
        quoteVolume: Number(ticker.quoteVolume) || 0,
        observedAt: observedAt.toISOString(),
      }];
    });
    const returnedSymbols = new Set(quotes.map((quote) => quote.symbol));
    const missingHeldSymbols = heldSymbols.filter((symbol) => !returnedSymbols.has(symbol));
    if (missingHeldSymbols.length) {
      throw new Error(`Held-position market data unavailable: ${missingHeldSymbols.join(', ')}.`);
    }
    return quotes;
  }

  private capturePrices(tickers: MiniTicker[], observedAtMs: number) {
    const prices = new Map<string, number>();
    for (const ticker of tickers) {
      const price = Number(ticker.lastPrice);
      if (price > 0) prices.set(ticker.symbol, price);
    }
    this.priceHistory.push({ observedAtMs, prices });
    const cutoff = observedAtMs - 60 * 60_000;
    while (this.priceHistory[0] && this.priceHistory[0].observedAtMs < cutoff) this.priceHistory.shift();
  }

  private windowMomentum(symbol: string, lookbackMinutes: number, observedAtMs: number) {
    const cutoff = observedAtMs - lookbackMinutes * 60_000;
    const points = this.priceHistory.flatMap((snapshot) => {
      const price = snapshot.prices.get(symbol);
      return snapshot.observedAtMs >= cutoff && price !== undefined
        ? [{ price, observedAtMs: snapshot.observedAtMs }]
        : [];
    });
    if (points.length < 2) return 0;
    let minimum = points[0];
    let maximum = points[0];
    for (const point of points.slice(1)) {
      if (point.price < minimum.price) minimum = point;
      if (point.price > maximum.price) maximum = point;
    }
    const direction = minimum.observedAtMs > maximum.observedAtMs ? -1 : 1;
    return roundPercent(direction * ((maximum.price - minimum.price) / minimum.price) * 100);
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

  private async getEligibleSymbols() {
    const nowMs = this.now().getTime();
    if (this.marketCatalog && this.marketCatalog.expiresAtMs > nowMs) return this.marketCatalog.symbols;
    const exchange = await this.request<ExchangeInfoResponse>(
      '/api/v3/exchangeInfo?permissions=SPOT&symbolStatus=TRADING&showPermissionSets=false',
    );
    const symbols = new Set((exchange.symbols ?? []).filter(isEligibleSpotMarket).map((market) => market.symbol));
    this.marketCatalog = { expiresAtMs: nowMs + 15 * 60_000, symbols };
    return symbols;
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
  return [...new Set(symbols.map(normalizeSymbol))];
}

function normalizeSymbol(symbol: string) {
  const normalized = symbol.trim().toUpperCase();
  if (!/^[A-Z0-9]{5,20}$/.test(normalized)) throw new Error(`Unsupported Binance symbol: ${symbol}`);
  return normalized;
}

function isEligibleSpotMarket(market: ExchangeSymbol) {
  if (market.status !== 'TRADING' || market.quoteAsset !== 'USDT') return false;
  if (!/^[A-Z0-9]{1,16}USDT$/.test(market.symbol)) return false;
  if (market.isSpotTradingAllowed === false) return false;
  if (market.orderTypes && !market.orderTypes.includes('MARKET')) return false;
  if (EXCLUDED_BASE_ASSETS.has(market.baseAsset)) return false;
  return !LEVERAGED_SUFFIXES.some(
    (suffix) => market.baseAsset.endsWith(suffix) && market.baseAsset.length - suffix.length >= 3,
  );
}

function percentChange(start: number, end: number) {
  if (!Number.isFinite(start) || start === 0 || !Number.isFinite(end)) return 0;
  return roundPercent(((end - start) / start) * 100);
}

interface PriceSnapshot {
  observedAtMs: number;
  prices: Map<string, number>;
}

const roundPercent = (value: number) => Math.round(value * 100) / 100;
