import type { ManualTradeExecution, ManualTradeProposal } from '../domain/manual-trade-proposal';

export interface ManualTradeExecutionPort {
  execute(proposal: ManualTradeProposal): Promise<ManualTradeExecution>;
}
