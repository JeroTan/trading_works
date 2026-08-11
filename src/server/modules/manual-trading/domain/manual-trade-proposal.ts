export type ManualTradeAmount = { kind: 'exact'; value: number } | { kind: 'all' };
export type ManualTradeAction = 'buy' | 'sell' | 'convert';
export type ManualTradeProposalStatus = 'needs-confirmation' | 'executing' | 'filled' | 'failed' | 'cancelled';

export interface ManualTradeExecution {
  orderId: string;
  symbol: string;
  side: 'buy' | 'sell';
  spentAsset: string;
  spentAmount: number;
  receivedAsset: string;
  receivedAmount: number;
  price: number;
  filledAt: string;
}

export interface ManualTradeProposal {
  id: string;
  status: ManualTradeProposalStatus;
  action: ManualTradeAction;
  fromAsset: string;
  toAsset: string;
  amount: ManualTradeAmount;
  createdAt: string;
  expiresAt: string;
  execution?: ManualTradeExecution;
  failure?: string;
}

export interface PrepareManualTrade {
  fromAsset: string;
  toAsset: string;
  amount: string | number;
}
