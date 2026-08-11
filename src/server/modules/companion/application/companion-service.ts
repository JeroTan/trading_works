import type { TradingSnapshot } from '../../trading/domain/trading-session';
import type { CompanionAnswer, CompanionQuestion } from '../domain/companion';
import type { CompanionAgentPort } from '../ports/companion-agent';

interface CompanionServiceDependencies {
  getSnapshot: () => TradingSnapshot;
  agent: CompanionAgentPort | null;
  now?: () => Date;
}

export interface CompanionService {
  ask(question: CompanionQuestion): Promise<CompanionAnswer>;
  proactiveReview(): Promise<CompanionAnswer | null>;
  isConfigured(): boolean;
}

export function createCompanionService({ getSnapshot, agent, now = () => new Date() }: CompanionServiceDependencies): CompanionService {
  return {
    async ask(question) {
      const result = agent
        ? await agent.answer(question.message, question.history)
        : { content: createLocalAnswer(question.message, getSnapshot()) };
      return { ...result, source: agent ? 'cloudflare' : 'local', createdAt: now().toISOString() };
    },
    async proactiveReview() {
      if (!agent) return null;
      const result = await agent.answer(
        'Review the running Trading Session. Use read-only tools. Report only the most important change, risk, or reason no trade occurred in at most three short sentences.',
        [],
      );
      return { content: result.content, source: 'cloudflare', createdAt: now().toISOString() };
    },
    isConfigured: () => agent !== null,
  };
}

function createLocalAnswer(question: string, snapshot: TradingSnapshot) {
  const normalized = question.toLowerCase();
  const config = snapshot.configuration;
  let answer: string;

  if (snapshot.executionMode === 'mainnet-live' && /start|risk|loss|stop|safe|trade|buy|order|nothing/.test(normalized)) {
    answer = `Starting mainnet live automation can place real Binance Spot Orders. Each buy is capped by server configuration; ${config.lossLimitPercent}% Loss Limit halts entries and exits tracked Positions. Withdrawals and transfers are not used.`;
  } else if (snapshot.executionMode === 'mainnet-live' && /wallet|balance|money|payout|income/.test(normalized)) {
    answer = 'Production balances are shown on Trading page. Only free Spot USDT becomes Trading Capital; Funding USDT is not spent by Spot Orders.';
  } else if (snapshot.executionMode === 'mainnet-readonly' && /wallet|balance|money|payout|income/.test(normalized)) {
    answer = 'The real Binance balance is shown on the Trading page from a read-only Account Observation. Production Orders and transfers are locked.';
  } else if (snapshot.executionMode === 'mainnet-readonly' && /risk|loss|stop|safe|why|trade|buy|nothing/.test(normalized)) {
    answer = 'Mainnet read-only mode can observe production balances and public markets, but Production Orders are locked. Switch to paper or Spot Testnet to run a Trading Session.';
  } else if (/risk|loss|stop|safe/.test(normalized)) {
    answer = `Current guardrails: ${config.lossLimitPercent}% Loss Limit halts entries and closes all positions, ${config.stopLossPercent}% Stop Loss exits one position, and ${config.takeProfitPercent}% Take Profit exits a winner. Order size is ${config.orderSize} USDT with at most ${config.maxOpenPositions} open positions.`;
  } else if (/why|trade|buy|nothing/.test(normalized)) {
    const leader = [...snapshot.latestQuotes].sort((left, right) => right.momentumPercent - left.momentumPercent)[0];
    answer = snapshot.status === 'halted' && snapshot.positions.length > 0
      ? `Trading is halted by Loss Limit and ${snapshot.positions.length} position${snapshot.positions.length === 1 ? ' is' : 's are'} still closing. Close-only retries continue; a new session cannot start yet.`
      : snapshot.status !== 'running'
        ? `Trading is ${snapshot.status}. Start the Trading Session before it can scan and open paper positions.`
      : leader
        ? `${leader.symbol} leads the latest scan at ${signedPercent(leader.momentumPercent)} over ${config.lookbackMinutes} minutes. Entry needs at least ${config.momentumTriggerPercent}%.`
        : 'Trading is running, but no market scan has completed yet.';
  } else if (/market|moving|coin|watch/.test(normalized)) {
    const leaders = [...snapshot.latestQuotes]
      .sort((left, right) => right.momentumPercent - left.momentumPercent)
      .slice(0, 3)
      .map((quote) => `${quote.symbol} ${signedPercent(quote.momentumPercent)}`);
    answer = leaders.length ? `Latest ${config.lookbackMinutes}-minute leaders: ${leaders.join(', ')}.` : 'No market observations are available yet.';
  } else if (/wallet|payout|income|maya|gcash|card/.test(normalized)) {
    answer = `Selected Payout Destination is ${config.payoutDestination}. Transfers are disabled in MVP; selection only prepares the provider translation path.`;
  } else if (snapshot.executionMode === 'mainnet-live') {
    answer = 'Mainnet live mode is connected to real Binance Spot execution. Start requires explicit confirmation and production safety checks.';
  } else if (snapshot.executionMode === 'mainnet-readonly') {
    answer = 'Production Binance Account Observation is active in mainnet read-only mode. Trading Session execution is locked.';
  } else {
    answer = `Trading is ${snapshot.status} in ${snapshot.executionMode} mode. Equity is ${snapshot.equity.toFixed(2)} USDT with ${snapshot.positions.length} open position${snapshot.positions.length === 1 ? '' : 's'}.`;
  }

  return `${answer} This is status information, not investment advice.`;
}

const signedPercent = (value: number) => `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
