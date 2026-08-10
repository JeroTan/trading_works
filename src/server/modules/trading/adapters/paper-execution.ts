import type { ExecutionPort, OrderFill, OrderRequest } from '../ports/execution';

interface PaperExecutionOptions {
  now?: () => Date;
  createId?: () => string;
}

export class PaperExecutionAdapter implements ExecutionPort {
  private readonly now: () => Date;
  private readonly createId: () => string;

  constructor(options: PaperExecutionOptions = {}) {
    this.now = options.now ?? (() => new Date());
    this.createId = options.createId ?? (() => crypto.randomUUID());
  }

  async placeOrder(request: OrderRequest): Promise<OrderFill> {
    const baseQuantity =
      request.side === 'buy' ? request.quoteAmount / request.referencePrice : request.baseQuantity;
    const quoteAmount =
      request.side === 'buy' ? request.quoteAmount : request.baseQuantity * request.referencePrice;

    return {
      id: this.createId(),
      side: request.side,
      symbol: request.symbol,
      quoteAmount,
      baseQuantity,
      price: request.referencePrice,
      filledAt: this.now().toISOString(),
    };
  }
}
