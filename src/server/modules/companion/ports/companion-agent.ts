import type { CompanionMessage } from '../domain/companion';
import type { ManualTradeProposal } from '../../manual-trading/domain/manual-trade-proposal';

export interface CompanionAgentResult {
  content: string;
  tradeProposal?: ManualTradeProposal;
}

export interface CompanionAgentPort {
  answer(message: string, history: CompanionMessage[]): Promise<CompanionAgentResult>;
}
