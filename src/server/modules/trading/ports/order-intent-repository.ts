import type { OrderFill, OrderRequest } from './execution';

export interface PersistedOrderIntent {
  clientOrderId: string;
  request: OrderRequest;
  createdAtMs: number;
  fill: OrderFill | null;
}

export interface OrderIntentRepository {
  listOrderIntents(scope: string): PersistedOrderIntent[];
  saveOrderIntent(scope: string, intent: PersistedOrderIntent): void;
  removeOrderIntent(scope: string, clientOrderId: string): void;
}
