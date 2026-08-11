export interface CompanionMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface CompanionQuestion {
  message: string;
  history: CompanionMessage[];
}

export interface CompanionAnswer {
  content: string;
  source: 'cloudflare' | 'local';
  createdAt: string;
  tradeProposal?: import('../../manual-trading/domain/manual-trade-proposal').ManualTradeProposal;
}

export interface ProactiveInsight extends CompanionAnswer {
  id: string;
}

export const companionInspections = {
  tradingSession: {
    id: 'trading-session',
    label: 'Trading Session',
    description: 'Read current Trading Session status, positions, risk settings, balance, and recent activity.',
  },
  marketWatch: {
    id: 'market-watch',
    label: 'Market watch',
    description: 'Read latest short-window Binance market observations and entry-trigger context.',
  },
  riskGlossary: {
    id: 'risk-glossary',
    label: 'Risk glossary',
    description: 'Read canonical beginner-friendly definitions for guardrails and Execution Modes.',
  },
} as const;

export type CompanionInspection = (typeof companionInspections)[keyof typeof companionInspections];
