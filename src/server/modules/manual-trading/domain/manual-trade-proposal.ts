export type ManualTradeAmount = { kind: 'exact'; value: number } | { kind: 'all' };
export type ManualTradeAction = 'buy' | 'sell' | 'convert';
export type ManualTradeProposalStatus = 'needs-confirmation' | 'confirmed' | 'cancelled';

export interface ManualTradeProposal {
  id: string;
  status: ManualTradeProposalStatus;
  action: ManualTradeAction;
  fromAsset: string;
  toAsset: string;
  amount: ManualTradeAmount;
  createdAt: string;
  expiresAt: string;
}

export interface PrepareManualTrade {
  fromAsset: string;
  toAsset: string;
  amount: string | number;
}
