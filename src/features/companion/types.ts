export interface CompanionMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  source?: 'cloudflare' | 'local';
  createdAt: string;
}

export interface CompanionStatus {
  configured: boolean;
  model: string;
  reviewIntervalMs: number;
  inspections: string[];
  latestInsights: Array<{
    id: string;
    content: string;
    source: 'cloudflare' | 'local';
    createdAt: string;
  }>;
}

export interface CompanionAnswer {
  content: string;
  source: 'cloudflare' | 'local';
  createdAt: string;
  tradeProposal?: ManualTradeProposal;
}

export interface ManualTradeProposal {
  id: string;
  status: 'needs-confirmation' | 'confirmed' | 'cancelled';
  action: 'buy' | 'sell' | 'convert';
  fromAsset: string;
  toAsset: string;
  amount: { kind: 'exact'; value: number } | { kind: 'all' };
  createdAt: string;
  expiresAt: string;
}
