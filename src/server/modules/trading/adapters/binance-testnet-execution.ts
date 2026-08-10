import { createHmac } from 'node:crypto';

import type { OrderIntentRepository, PersistedOrderIntent } from '../ports/order-intent-repository';
import type { ExecutionPort, OrderFill, OrderRequest } from '../ports/execution';
import { InMemoryOrderIntentRepository } from './in-memory-order-intent-repository';

export interface BinanceSpotExecutionOptions {
  apiKey: string;
  apiSecret: string;
  fetch?: typeof fetch;
  baseUrl?: string;
  now?: () => Date;
  createClientOrderId?: () => string;
  environmentName?: string;
  maxBuyQuoteAmount?: number;
  intentRepository?: OrderIntentRepository;
  intentScope?: string;
}

interface BinanceOrderResponse {
  orderId: number;
  symbol: string;
  side: 'BUY' | 'SELL';
  transactTime: number;
  executedQty: string;
  cummulativeQuoteQty: string;
  fills?: Array<{
    price: string;
    qty: string;
    commission?: string;
    commissionAsset?: string;
  }>;
  time?: number;
  updateTime?: number;
}

const RECONCILIATION_GRACE_MS = 30_000;

export class BinanceSpotExecutionAdapter implements ExecutionPort {
  private readonly apiKey: string;
  private readonly apiSecret: string;
  private readonly fetcher: typeof fetch;
  private readonly baseUrl: string;
  private readonly now: () => Date;
  private readonly createClientOrderId: () => string;
  private readonly environmentName: string;
  private readonly maxBuyQuoteAmount: number | null;
  private readonly intentRepository: OrderIntentRepository;
  private readonly intentScope: string;

  constructor(options: BinanceSpotExecutionOptions) {
    const environmentName = options.environmentName ?? 'Binance Spot Testnet';
    if (!options.apiKey || !options.apiSecret) throw new Error(`${environmentName} credentials are required.`);
    this.apiKey = options.apiKey;
    this.apiSecret = options.apiSecret;
    this.fetcher = options.fetch ?? fetch;
    this.baseUrl = options.baseUrl ?? 'https://testnet.binance.vision';
    this.now = options.now ?? (() => new Date());
    this.createClientOrderId = options.createClientOrderId ?? (() => `tw-${crypto.randomUUID().replaceAll('-', '').slice(0, 28)}`);
    this.environmentName = environmentName;
    this.maxBuyQuoteAmount = options.maxBuyQuoteAmount ?? null;
    this.intentRepository = options.intentRepository ?? new InMemoryOrderIntentRepository();
    this.intentScope = options.intentScope ?? environmentName;
  }

  async placeOrder(request: OrderRequest): Promise<OrderFill> {
    if (request.side === 'buy' && this.maxBuyQuoteAmount !== null && request.quoteAmount > this.maxBuyQuoteAmount) {
      throw new Error(
        `${this.environmentName} buy ${request.quoteAmount.toFixed(2)} USDT exceeds live Order limit of ${this.maxBuyQuoteAmount.toFixed(2)} USDT.`,
      );
    }
    const pendingKey = `${request.side}:${request.symbol.toUpperCase()}`;
    const pending = this.intentRepository
      .listOrderIntents(this.intentScope)
      .find((intent) => intentKey(intent) === pendingKey);
    if (pending) {
      if (pending.fill) return pending.fill;
      const reconciled = await this.findOrder(pending);
      if (reconciled) {
        const fill = orderToFill(reconciled, pending.request, this.environmentName, pending.clientOrderId);
        this.recordFill(pending, fill);
        return fill;
      }
      if (!this.canSettleMissing(pending)) {
        throw new Error(`${this.environmentName} order outcome remains unknown during reconciliation grace.`);
      }
      this.intentRepository.removeOrderIntent(this.intentScope, pending.clientOrderId);
    }

    const clientOrderId = this.createClientOrderId();
    const parameters = new URLSearchParams({
      symbol: request.symbol.toUpperCase(),
      side: request.side.toUpperCase(),
      type: 'MARKET',
      newOrderRespType: 'FULL',
      newClientOrderId: clientOrderId,
      recvWindow: '5000',
      timestamp: String(await this.signedTimestamp()),
    });
    if (request.side === 'buy') parameters.set('quoteOrderQty', trimDecimal(request.quoteAmount));
    else parameters.set('quantity', trimDecimal(await this.normalizeSellQuantity(request.symbol, request.baseQuantity)));

    const signature = createHmac('sha256', this.apiSecret).update(parameters.toString()).digest('hex');
    parameters.set('signature', signature);
    const pendingOrder = { clientOrderId, request, createdAtMs: this.now().getTime() };
    this.intentRepository.saveOrderIntent(this.intentScope, { ...pendingOrder, fill: null });
    let response: Response;
    try {
      response = await this.fetcher(`${this.baseUrl}/api/v3/order`, {
        method: 'POST',
        headers: this.headers(),
        body: parameters,
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      const reconciled = await this.findOrder(pendingOrder);
      if (reconciled) {
        const fill = orderToFill(reconciled, request, this.environmentName, clientOrderId);
        this.recordFill({ ...pendingOrder, fill: null }, fill);
        return fill;
      }
      throw new Error(`${this.environmentName} order outcome is unknown; it will be reconciled before retry. ${errorMessage(error)}`);
    }
    if (!response.ok) {
      const body = await response.text();
      if (response.status >= 500) {
        const reconciled = await this.findOrder(pendingOrder);
        if (reconciled) {
          const fill = orderToFill(reconciled, request, this.environmentName, clientOrderId);
          this.recordFill({ ...pendingOrder, fill: null }, fill);
          return fill;
        }
        throw new Error(`${this.environmentName} order outcome is unknown; it will be reconciled before retry. HTTP ${response.status}.`);
      }
      this.intentRepository.removeOrderIntent(this.intentScope, clientOrderId);
      throw new Error(`${this.environmentName} order failed (${response.status}): ${body.slice(0, 200)}`);
    }

    const order = (await response.json()) as BinanceOrderResponse;
    const fill = orderToFill(order, request, this.environmentName, clientOrderId);
    this.recordFill({ ...pendingOrder, fill: null }, fill);
    return fill;
  }

  async reconcilePending(): Promise<OrderFill[]> {
    const fills: OrderFill[] = [];
    for (const pending of this.intentRepository.listOrderIntents(this.intentScope)) {
      if (pending.fill) {
        fills.push(pending.fill);
        continue;
      }
      const order = await this.findOrder(pending);
      if (!order) {
        if (!this.canSettleMissing(pending)) {
          throw new Error(`${this.environmentName} order outcome remains unknown during reconciliation grace.`);
        }
        this.intentRepository.removeOrderIntent(this.intentScope, pending.clientOrderId);
        continue;
      }
      const fill = orderToFill(order, pending.request, this.environmentName, pending.clientOrderId);
      this.recordFill(pending, fill);
      fills.push(fill);
    }
    return fills;
  }

  acknowledgeFill(fill: OrderFill) {
    if (fill.intentId) this.intentRepository.removeOrderIntent(this.intentScope, fill.intentId);
  }

  hasPendingOrders() {
    return this.intentRepository.listOrderIntents(this.intentScope).length > 0;
  }

  private async findOrder(pending: Pick<PersistedOrderIntent, 'clientOrderId' | 'request'>): Promise<BinanceOrderResponse | null> {
    const parameters = new URLSearchParams({
      symbol: pending.request.symbol.toUpperCase(),
      origClientOrderId: pending.clientOrderId,
      recvWindow: '5000',
      timestamp: String(await this.signedTimestamp()),
    });
    const signature = createHmac('sha256', this.apiSecret).update(parameters.toString()).digest('hex');
    parameters.set('signature', signature);
    const response = await this.fetcher(`${this.baseUrl}/api/v3/order?${parameters}`, {
      method: 'GET',
      headers: this.headers(),
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) return (await response.json()) as BinanceOrderResponse;
    const body = await response.text();
    if (response.status === 400 && /"code"\s*:\s*-2013/.test(body)) return null;
    throw new Error(`${this.environmentName} reconciliation failed (${response.status}): ${body.slice(0, 200)}`);
  }

  private canSettleMissing(pending: Pick<PersistedOrderIntent, 'createdAtMs'>) {
    return this.now().getTime() - pending.createdAtMs >= RECONCILIATION_GRACE_MS;
  }

  private recordFill(intent: PersistedOrderIntent, fill: OrderFill) {
    this.intentRepository.saveOrderIntent(this.intentScope, { ...intent, fill });
  }

  protected normalizeSellQuantity(_symbol: string, baseQuantity: number): Promise<number> {
    return Promise.resolve(baseQuantity);
  }

  protected signedTimestamp(): Promise<number> {
    return Promise.resolve(this.now().getTime());
  }

  private headers() {
    return {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
      'X-MBX-APIKEY': this.apiKey,
    };
  }
}

type BinanceTestnetExecutionOptions = Omit<
  BinanceSpotExecutionOptions,
  'environmentName' | 'maxBuyQuoteAmount'
>;

export class BinanceTestnetExecutionAdapter extends BinanceSpotExecutionAdapter {
  constructor(options: BinanceTestnetExecutionOptions) {
    super({
      ...options,
      baseUrl: options.baseUrl ?? 'https://testnet.binance.vision',
      environmentName: 'Binance Spot Testnet',
    });
  }
}

function orderToFill(
  order: BinanceOrderResponse,
  request: OrderRequest,
  environmentName: string,
  intentId: string,
): OrderFill {
  const grossBaseQuantity = Number(order.executedQty);
  const grossQuoteAmount = Number(order.cummulativeQuoteQty);
  const quoteAsset = order.symbol.endsWith('USDT') ? 'USDT' : '';
  const baseAsset = quoteAsset ? order.symbol.slice(0, -quoteAsset.length) : '';
  const baseCommission = commissionFor(order, baseAsset);
  const quoteCommission = commissionFor(order, quoteAsset);
  const baseQuantity = request.side === 'buy' ? grossBaseQuantity - baseCommission : grossBaseQuantity;
  const quoteAmount = request.side === 'buy' ? grossQuoteAmount + quoteCommission : grossQuoteAmount - quoteCommission;
  if (!(baseQuantity > 0) || !(quoteAmount > 0)) throw new Error(`${environmentName} order ${order.orderId} is not filled yet.`);
  return {
    id: String(order.orderId),
    intentId,
    side: order.side.toLowerCase() as OrderFill['side'],
    symbol: order.symbol,
    quoteAmount,
    baseQuantity,
    price: quoteAmount / baseQuantity || request.referencePrice,
    filledAt: new Date(order.transactTime ?? order.updateTime ?? order.time ?? Date.now()).toISOString(),
  };
}

const intentKey = (intent: Pick<PersistedOrderIntent, 'request'>) =>
  `${intent.request.side}:${intent.request.symbol.toUpperCase()}`;

function commissionFor(order: BinanceOrderResponse, asset: string) {
  if (!asset) return 0;
  return order.fills?.reduce((total, fill) => {
    if (fill.commissionAsset !== asset) return total;
    const commission = Number(fill.commission ?? 0);
    if (!Number.isFinite(commission) || commission < 0) {
      throw new Error(`Binance returned an invalid ${asset} commission.`);
    }
    return total + commission;
  }, 0) ?? 0;
}

const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Unknown network error.';

function trimDecimal(value: number) {
  return value.toFixed(8).replace(/\.?0+$/, '');
}
