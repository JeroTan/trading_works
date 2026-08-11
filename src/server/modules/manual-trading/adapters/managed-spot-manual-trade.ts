import type { ManualTradeExecution, ManualTradeProposal } from '../domain/manual-trade-proposal';
import type { ManualTradeExecutionPort } from '../ports/manual-trade-execution';
import type { ManualOrderRequest, OrderFill } from '../../trading/ports/execution';
import type { AccountObservationService } from '../../trading/application/account-observation-service';
import { assessMainnetAccountSafety } from '../../trading/application/mainnet-live-start-policy';

interface ManagedOrderExecutor {
  executeManualOrder(request: ManualOrderRequest): Promise<OrderFill>;
  snapshot?: () => {
    executionMode: string;
    status: string;
    startedAt: string | null;
    positions: unknown[];
  };
  synchronizeCashBalance?: (cashBalance: number) => unknown;
}

export class ManagedSpotManualTradeAdapter implements ManualTradeExecutionPort {
  constructor(
    private readonly trading: ManagedOrderExecutor,
    private readonly accountObservation: AccountObservationService | null = null,
  ) {}

  async execute(proposal: ManualTradeProposal): Promise<ManualTradeExecution> {
    const liveCashBalance = await this.assertRealMoneyReady(proposal);
    if (proposal.fromAsset === 'USDT' && proposal.toAsset !== 'USDT') {
      const fill = await this.trading.executeManualOrder({
        side: 'buy',
        symbol: `${proposal.toAsset}USDT`,
        quoteAmount: proposal.amount.kind === 'all' ? liveCashBalance ?? 'all' : proposal.amount.value,
      });
      return toExecution(fill, 'USDT', proposal.toAsset);
    }
    if (proposal.toAsset === 'USDT' && proposal.fromAsset !== 'USDT') {
      const fill = await this.trading.executeManualOrder({
        side: 'sell',
        symbol: `${proposal.fromAsset}USDT`,
        baseQuantity: proposal.amount.kind === 'all' ? 'all' : proposal.amount.value,
      });
      return toExecution(fill, proposal.fromAsset, 'USDT');
    }
    throw new Error('Manual trading currently supports conversions between one coin and USDT.');
  }

  private async assertRealMoneyReady(proposal: ManualTradeProposal) {
    const snapshot = this.trading.snapshot?.();
    if (!snapshot || snapshot.executionMode !== 'mainnet-live') return null;
    if (!this.accountObservation || !this.trading.synchronizeCashBalance) {
      throw new Error('Real Binance account safety check is unavailable. No order was placed.');
    }
    const assessment = assessMainnetAccountSafety({
      account: await this.accountObservation.observe(),
      freshProcess: snapshot.startedAt === null,
      trackedPositionCount: snapshot.positions.length,
    });
    if (!assessment.ok) throw new Error(assessment.reason);
    if (proposal.fromAsset === 'USDT') {
      const amount = proposal.amount.kind === 'all' ? assessment.cashBalance : proposal.amount.value;
      if (amount > assessment.cashBalance) {
        throw new Error(`Not enough USDT. Available: ${assessment.cashBalance.toFixed(2)} USDT.`);
      }
    }
    if (snapshot.status !== 'running') this.trading.synchronizeCashBalance(assessment.cashBalance);
    return assessment.cashBalance;
  }
}

function toExecution(fill: OrderFill, fromAsset: string, toAsset: string): ManualTradeExecution {
  const buy = fill.side === 'buy';
  return {
    orderId: fill.id,
    symbol: fill.symbol,
    side: fill.side,
    spentAsset: fromAsset,
    spentAmount: buy ? fill.quoteAmount : fill.baseQuantity,
    receivedAsset: toAsset,
    receivedAmount: buy ? fill.baseQuantity : fill.quoteAmount,
    price: fill.price,
    filledAt: fill.filledAt,
  };
}
