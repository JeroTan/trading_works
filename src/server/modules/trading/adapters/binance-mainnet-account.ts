import { createHmac } from 'node:crypto';

import type {
  AccountObservation,
  AccountObservationPort,
  AccountSafeguards,
} from '../ports/account-observation';

interface BinanceMainnetAccountOptions {
  apiKey: string;
  apiSecret: string;
  fetch?: typeof fetch;
  baseUrl?: string;
  now?: () => Date;
}

interface SpotAccountResponse {
  balances?: AssetBalance[];
}

interface AssetBalance {
  asset?: string;
  free?: string;
  locked?: string;
  freeze?: string;
  withdrawing?: string;
}

interface ApiRestrictionsResponse {
  ipRestrict?: boolean;
  enableReading?: boolean;
  enableSpotAndMarginTrading?: boolean;
  enableWithdrawals?: boolean;
  enableInternalTransfer?: boolean;
  permitsUniversalTransfer?: boolean;
}

interface TickerPriceResponse {
  price?: string;
}

interface ExchangeInfoResponse {
  symbols?: Array<{
    status?: string;
    quoteAsset?: string;
    filters?: Array<{ filterType?: string; minNotional?: string }>;
  }>;
}

const DEFAULT_BASE_URL = 'https://api.binance.com';
const OBSERVATION_TTL_MS = 15_000;

export class BinanceMainnetAccountAdapter implements AccountObservationPort {
  private readonly apiKey: string;
  private readonly apiSecret: string;
  private readonly fetcher: typeof fetch;
  private readonly baseUrl: string;
  private readonly now: () => Date;
  private cached: AccountObservation | null = null;
  private pending: Promise<AccountObservation> | null = null;

  constructor(options: BinanceMainnetAccountOptions) {
    if (!options.apiKey || !options.apiSecret) throw new Error('Binance mainnet credentials are required.');
    this.apiKey = options.apiKey;
    this.apiSecret = options.apiSecret;
    this.fetcher = options.fetch ?? fetch;
    this.baseUrl = options.baseUrl ?? DEFAULT_BASE_URL;
    this.now = options.now ?? (() => new Date());
  }

  observe(): Promise<AccountObservation> {
    if (this.cached && this.now().getTime() - Date.parse(this.cached.observedAt) < OBSERVATION_TTL_MS) {
      return Promise.resolve(this.cached);
    }
    this.pending ??= this.loadObservation().then((observation) => {
      this.cached = observation;
      return observation;
    }).finally(() => {
      this.pending = null;
    });
    return this.pending;
  }

  private async loadObservation(): Promise<AccountObservation> {
    const serverTime = await this.readServerTime();
    const [spot, funding, restrictions] = await Promise.all([
      this.signedGet<SpotAccountResponse>('/api/v3/account', serverTime),
      this.signedPost<AssetBalance[]>('/sapi/v1/asset/get-funding-asset', serverTime, {
        needBtcValuation: 'false',
      }),
      this.signedGet<ApiRestrictionsResponse>('/sapi/v1/account/apiRestrictions', serverTime),
    ]);
    const spotUsdt = sumAsset(spot.balances, 'USDT');
    const spotAvailableUsdt = freeAsset(spot.balances, 'USDT');
    const fundingUsdt = sumAsset(funding, 'USDT');
    const nonUsdtSpotAssetCount = await this.countMaterialNonUsdtAssets(spot.balances);

    return {
      environment: 'binance-mainnet',
      observedAt: this.now().toISOString(),
      spotUsdt,
      spotAvailableUsdt,
      fundingUsdt,
      totalUsdt: roundAsset(spotUsdt + fundingUsdt),
      nonUsdtSpotAssetCount,
      safeguards: toSafeguards(restrictions),
    };
  }

  private async readServerTime() {
    const response = await this.fetcher(`${this.baseUrl}/api/v3/time`, {
      signal: AbortSignal.timeout(10_000),
    });
    const body = await response.json() as { serverTime?: number; msg?: string };
    if (!response.ok || !Number.isFinite(body.serverTime)) {
      throw new Error(`Binance mainnet time check failed (${response.status}): ${body.msg ?? 'Invalid response.'}`);
    }
    return body.serverTime as number;
  }

  private async countMaterialNonUsdtAssets(balances: AssetBalance[] | undefined) {
    const holdings = balances?.filter((balance) => balance.asset !== 'USDT' && sumBalance(balance) > 0) ?? [];
    const material = await Promise.all(holdings.map(async (balance) => {
      const asset = balance.asset?.trim().toUpperCase();
      if (!asset) return true;
      const symbol = `${asset}USDT`;
      try {
        const [ticker, exchange] = await Promise.all([
          this.publicGet<TickerPriceResponse>(`/api/v3/ticker/price?symbol=${encodeURIComponent(symbol)}`),
          this.publicGet<ExchangeInfoResponse>(`/api/v3/exchangeInfo?symbol=${encodeURIComponent(symbol)}`),
        ]);
        const market = exchange.symbols?.[0];
        const notionalFilter = market?.filters?.find((filter) =>
          filter.filterType === 'NOTIONAL' || filter.filterType === 'MIN_NOTIONAL');
        const price = Number(ticker.price);
        const minNotional = Number(notionalFilter?.minNotional);
        if (market?.status !== 'TRADING' || market.quoteAsset !== 'USDT' || !(price > 0) || !(minNotional > 0)) {
          return true;
        }
        return sumBalance(balance) * price >= minNotional;
      } catch {
        return true;
      }
    }));
    return material.filter(Boolean).length;
  }

  private async publicGet<T>(path: string) {
    const response = await this.fetcher(`${this.baseUrl}${path}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
    const body = await response.json() as T & { msg?: string };
    if (!response.ok) throw new Error(`Binance public market query failed (${response.status}): ${body.msg ?? 'Unknown error.'}`);
    return body;
  }

  private signedGet<T>(path: string, serverTime: number) {
    const parameters = this.sign({ recvWindow: '5000', timestamp: String(serverTime) });
    return this.request<T>(`${path}?${parameters}`, { method: 'GET' });
  }

  private signedPost<T>(path: string, serverTime: number, values: Record<string, string>) {
    const body = this.sign({ ...values, recvWindow: '5000', timestamp: String(serverTime) });
    return this.request<T>(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
  }

  private sign(values: Record<string, string>) {
    const parameters = new URLSearchParams(values);
    parameters.set('signature', createHmac('sha256', this.apiSecret).update(parameters.toString()).digest('hex'));
    return parameters;
  }

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    const response = await this.fetcher(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        Accept: 'application/json',
        'X-MBX-APIKEY': this.apiKey,
        ...init.headers,
      },
      signal: AbortSignal.timeout(10_000),
    });
    const body = await response.json() as T & { msg?: string };
    if (!response.ok) {
      throw new Error(`Binance mainnet account observation failed (${response.status}): ${body.msg ?? 'Unknown error.'}`);
    }
    return body;
  }
}

function sumAsset(balances: AssetBalance[] | undefined, asset: string) {
  const balance = balances?.find((item) => item.asset === asset);
  if (!balance) return 0;
  return roundAsset(
    parseAmount(balance.free) +
      parseAmount(balance.locked) +
      parseAmount(balance.freeze) +
      parseAmount(balance.withdrawing),
  );
}

function freeAsset(balances: AssetBalance[] | undefined, asset: string) {
  return roundAsset(parseAmount(balances?.find((item) => item.asset === asset)?.free));
}

function sumBalance(balance: AssetBalance) {
  return parseAmount(balance.free) +
    parseAmount(balance.locked) +
    parseAmount(balance.freeze) +
    parseAmount(balance.withdrawing);
}

function parseAmount(value: string | undefined) {
  if (value === undefined) return 0;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) throw new Error('Binance returned an invalid account balance.');
  return amount;
}

function toSafeguards(response: ApiRestrictionsResponse): AccountSafeguards {
  return {
    ipRestricted: response.ipRestrict === true,
    readingEnabled: response.enableReading === true,
    spotTradingEnabled: response.enableSpotAndMarginTrading === true,
    withdrawalsEnabled: response.enableWithdrawals === true,
    transfersEnabled: response.enableInternalTransfer === true || response.permitsUniversalTransfer === true,
  };
}

const roundAsset = (value: number) => Math.round(value * 100_000_000) / 100_000_000;
