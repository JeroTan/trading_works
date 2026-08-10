import type { OrderIntentRepository, PersistedOrderIntent } from '../ports/order-intent-repository';

export class InMemoryOrderIntentRepository implements OrderIntentRepository {
  private readonly intents = new Map<string, PersistedOrderIntent>();

  listOrderIntents(scope: string) {
    return [...this.intents.entries()]
      .filter(([key]) => key.startsWith(`${scope}:`))
      .map(([, intent]) => structuredClone(intent));
  }

  saveOrderIntent(scope: string, intent: PersistedOrderIntent) {
    this.intents.set(`${scope}:${intent.clientOrderId}`, structuredClone(intent));
  }

  removeOrderIntent(scope: string, clientOrderId: string) {
    this.intents.delete(`${scope}:${clientOrderId}`);
  }
}
