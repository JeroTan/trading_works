export type OrderRequest =
  | {
      side: 'buy';
      symbol: string;
      quoteAmount: number;
      referencePrice: number;
    }
  | {
      side: 'sell';
      symbol: string;
      baseQuantity: number;
      referencePrice: number;
    };

export type ManualOrderRequest =
  | { side: 'buy'; symbol: string; quoteAmount: number | 'all' }
  | { side: 'sell'; symbol: string; baseQuantity: number | 'all' };

export interface OrderFill {
  id: string;
  intentId?: string;
  side: 'buy' | 'sell';
  symbol: string;
  quoteAmount: number;
  baseQuantity: number;
  price: number;
  filledAt: string;
}

export interface ExecutionPort {
  placeOrder(request: OrderRequest): Promise<OrderFill>;
  minimumBuyQuoteAmount?(symbol: string): Promise<number>;
  reconcilePending?(): Promise<OrderFill[]>;
  acknowledgeFill?(fill: OrderFill): Promise<void> | void;
  hasPendingOrders?(): boolean;
}
