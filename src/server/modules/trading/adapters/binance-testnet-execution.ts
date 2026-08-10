import { createHmac } from 'node:crypto';

import type { ExecutionPort, OrderFill, OrderRequest } from '../ports/execution';

interface BinanceTestnetExecutionOptions {
  apiKey: string;
  apiSecret: string;
  fetch?: typeof fetch;
  baseUrl?: string;
  now?: () => Date;
}

interface BinanceOrderResponse {
  orderId: number;
  symbol: string;
  side: 'BUY' | 'SELL';
  transactTime: number;
  executedQty: string;
  cummulativeQuoteQty: string;
  fills?: Array<{ price: string; qty: string }>;
}

export class BinanceTestnetExecutionAdapter implements ExecutionPort {
  private readonly apiKey: string;
  private readonly apiSecret: string;
  private readonly fetcher: typeof fetch;
  private readonly baseUrl: string;
  private readonly now: () => Date;

  constructor(options: BinanceTestnetExecutionOptions) {
    if (!options.apiKey || !options.apiSecret) throw new Error('Binance Spot Testnet credentials are required.');
    this.apiKey = options.apiKey;
    this.apiSecret = options.apiSecret;
    this.fetcher = options.fetch ?? fetch;
    this.baseUrl = options.baseUrl ?? 'https://testnet.binance.vision';
    this.now = options.now ?? (() => new Date());
  }

  async placeOrder(request: OrderRequest): Promise<OrderFill> {
    const parameters = new URLSearchParams({
      symbol: request.symbol.toUpperCase(),
      side: request.side.toUpperCase(),
      type: 'MARKET',
      newOrderRespType: 'FULL',
      recvWindow: '5000',
      timestamp: String(this.now().getTime()),
    });
    if (request.side === 'buy') parameters.set('quoteOrderQty', trimDecimal(request.quoteAmount));
    else parameters.set('quantity', trimDecimal(request.baseQuantity));

    const signature = createHmac('sha256', this.apiSecret).update(parameters.toString()).digest('hex');
    parameters.set('signature', signature);
    const response = await this.fetcher(`${this.baseUrl}/api/v3/order`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
        'X-MBX-APIKEY': this.apiKey,
      },
      body: parameters,
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Binance Spot Testnet order failed (${response.status}): ${body.slice(0, 200)}`);
    }

    const order = (await response.json()) as BinanceOrderResponse;
    const baseQuantity = Number(order.executedQty);
    const quoteAmount = Number(order.cummulativeQuoteQty);
    const price = baseQuantity > 0 && quoteAmount > 0 ? quoteAmount / baseQuantity : request.referencePrice;
    return {
      id: String(order.orderId),
      side: order.side.toLowerCase() as OrderFill['side'],
      symbol: order.symbol,
      quoteAmount,
      baseQuantity,
      price,
      filledAt: new Date(order.transactTime).toISOString(),
    };
  }
}

function trimDecimal(value: number) {
  return value.toFixed(8).replace(/\.?0+$/, '');
}
