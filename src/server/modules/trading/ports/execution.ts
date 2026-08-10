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

export interface OrderFill {
  id: string;
  side: 'buy' | 'sell';
  symbol: string;
  quoteAmount: number;
  baseQuantity: number;
  price: number;
  filledAt: string;
}

export interface ExecutionPort {
  placeOrder(request: OrderRequest): Promise<OrderFill>;
  reconcilePending?(): Promise<OrderFill[]>;
}
