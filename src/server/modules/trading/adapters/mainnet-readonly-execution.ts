import type { ExecutionPort, OrderFill, OrderRequest } from '../ports/execution';

export class MainnetReadOnlyExecutionAdapter implements ExecutionPort {
  async placeOrder(_request: OrderRequest): Promise<OrderFill> {
    throw new Error('Mainnet read-only mode cannot place Orders.');
  }
}
