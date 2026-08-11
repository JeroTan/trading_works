import { AsyncLocalStorage } from 'node:async_hooks';

import { AIMessage, HumanMessage, SystemMessage, type BaseMessage } from '@langchain/core/messages';
import { tool } from '@langchain/core/tools';
import { MessagesAnnotation, START, StateGraph } from '@langchain/langgraph';
import { ToolNode, toolsCondition } from '@langchain/langgraph/prebuilt';
import { ChatOpenAI } from '@langchain/openai';
import { z } from 'zod';

import type { TradingSnapshot } from '../../trading/domain/trading-session';
import type { MarketDataPort } from '../../trading/ports/market-data';
import type { ManualTradeProposalBook } from '../../manual-trading/application/manual-trade-proposal-book';
import type { ManualTradeProposal } from '../../manual-trading/domain/manual-trade-proposal';
import { companionInspections, type CompanionMessage } from '../domain/companion';
import type { CompanionAgentPort } from '../ports/companion-agent';

const SYSTEM_PROMPT = `You are Trading Works Companion, a calm read-only explainer for a beginner using an automated crypto trading MVP.

Rules:
- Use tools for every claim about current session, positions, prices, markets, or settings.
- Explain observations in plain language. Separate facts from uncertainty.
- Never present status as investment advice, a guarantee, or a recommendation to buy or sell.
- You cannot place orders, start or pause trading, change settings, or transfer money.
- You may use prepare_spot_trade when the user clearly asks to buy, sell, swap, or convert coins. It creates a proposal only. State that no trade happened and explicit confirmation is still required.
- “Buy all into BTC” means spend all available USDT for BTC. “Sell all BTC” means sell all available BTC for USDT. Never guess a missing destination for other conversions.
- Loss Limit halts entries for the whole Trading Session and liquidates open Positions. Stop Loss exits one Position. Keep these terms distinct.
- Keep answers under 180 words unless the user explicitly asks for detail.`;

interface LangGraphCloudflareAgentOptions {
  accountId: string;
  apiToken: string;
  model: string;
  getSnapshot: () => TradingSnapshot;
  marketData: MarketDataPort;
  proposalBook?: ManualTradeProposalBook;
}

export class LangGraphCloudflareAgent implements CompanionAgentPort {
  private readonly graph;
  private readonly proposalContext = new AsyncLocalStorage<{ proposal?: ManualTradeProposal }>();

  constructor(options: LangGraphCloudflareAgentOptions) {
    const tools = createReadOnlyCompanionTools(
      options.getSnapshot,
      options.marketData,
      options.proposalBook,
      (proposal) => {
        const context = this.proposalContext.getStore();
        if (context) context.proposal = proposal;
      },
    );
    const model = new ChatOpenAI({
      apiKey: options.apiToken,
      model: options.model,
      temperature: 0.1,
      maxTokens: 700,
      maxRetries: 1,
      timeout: 30_000,
      useResponsesApi: false,
      configuration: {
        baseURL: `https://api.cloudflare.com/client/v4/accounts/${options.accountId}/ai/v1`,
      },
    });
    const modelWithTools = model.bindTools(tools);
    const callModel = async (state: typeof MessagesAnnotation.State) => {
      const response = await modelWithTools.invoke([new SystemMessage(SYSTEM_PROMPT), ...state.messages]);
      return { messages: [response] };
    };
    this.graph = new StateGraph(MessagesAnnotation)
      .addNode('model', callModel)
      .addNode('tools', new ToolNode(tools, { handleToolErrors: true }))
      .addEdge(START, 'model')
      .addConditionalEdges('model', toolsCondition)
      .addEdge('tools', 'model')
      .compile();
  }

  async answer(message: string, history: CompanionMessage[]) {
    return this.proposalContext.run({}, async () => {
      const messages: BaseMessage[] = history.slice(-10).map((item) =>
        item.role === 'user' ? new HumanMessage(item.content) : new AIMessage(item.content),
      );
      messages.push(new HumanMessage(message));
      const result = await this.graph.invoke({ messages }, { recursionLimit: 8 });
      const response = result.messages.at(-1);
      return {
        content: contentAsText(response?.content) || 'I could not produce a plain-language summary. Please try a narrower question.',
        tradeProposal: this.proposalContext.getStore()?.proposal,
      };
    });
  }
}

export function createReadOnlyCompanionTools(
  getSnapshot: () => TradingSnapshot,
  marketData: MarketDataPort,
  proposalBook?: ManualTradeProposalBook,
  onPrepared?: (proposal: ManualTradeProposal) => void,
) {
  const getTradingSession = tool(
    async () => {
      const snapshot = getSnapshot();
      return JSON.stringify({
        status: snapshot.status,
        executionMode: snapshot.executionMode,
        equity: snapshot.equity,
        cashBalance: snapshot.cashBalance,
        realizedPnl: snapshot.realizedPnl,
        returnPercent: snapshot.returnPercent,
        positions: snapshot.positions,
        configuration: snapshot.configuration,
        lastScanAt: snapshot.lastScanAt,
        haltReason: snapshot.haltReason,
        recentActivity: snapshot.activity.slice(0, 6),
      });
    },
    {
      name: 'get_trading_session',
      description: companionInspections.tradingSession.description,
      schema: z.object({}),
    },
  );

  const getMarketWatch = tool(
    async ({ symbols }) => {
      const snapshot = getSnapshot();
      const requestedSymbols = symbols?.map((symbol) => symbol.toUpperCase());
      const quotes = await marketData.scanMarkets({
        universe: requestedSymbols?.length
          ? requestedSymbols
          : snapshot.configuration.autoUniverse
            ? 'auto'
            : snapshot.configuration.watchlist,
        lookbackMinutes: snapshot.configuration.lookbackMinutes,
        includeSymbols: snapshot.positions.map((position) => position.symbol),
      });
      return JSON.stringify(quotes.slice(0, 12));
    },
    {
      name: 'get_market_watch',
      description: companionInspections.marketWatch.description,
      schema: z.object({ symbols: z.array(z.string().regex(/^[A-Za-z0-9]{5,20}$/)).max(8).optional() }),
    },
  );

  const explainRiskSettings = tool(
    async () => JSON.stringify({
      lossLimit: 'Maximum Trading Session equity decline. Reaching it halts entries and liquidates open Positions; failed exits remain on close-only retry.',
      stopLoss: 'Per-Position decline from entry that triggers that Position exit.',
      takeProfit: 'Per-Position gain from entry that triggers that Position exit.',
      executionModes: 'Paper simulates fills. Testnet submits Binance Spot Testnet Orders. Mainnet read-only observes production balances without Orders. Mainnet live can submit capped real Binance Spot MARKET Orders after explicit Start and safety checks; withdrawals and transfers remain unused.',
    }),
    {
      name: 'explain_risk_settings',
      description: companionInspections.riskGlossary.description,
      schema: z.object({}),
    },
  );

  if (proposalBook) {
    const prepareSpotTrade = tool(
      async (input) => {
        const proposal = proposalBook.prepare(input);
        onPrepared?.(proposal);
        return JSON.stringify(proposal);
      },
      {
        name: 'prepare_spot_trade',
        description: 'Prepare a non-executing Binance Spot trade proposal. Use only when user clearly asks to buy, sell, swap, or convert. Amount is expressed in source coin and may be a positive number or “all”. Buy-all uses USDT as source; sell-all uses USDT as destination. This tool never places an order.',
        schema: z.object({
          fromAsset: z.string().trim().regex(/^[A-Za-z0-9]{2,10}$/).describe('Coin being spent or sold, such as USDT or BTC.'),
          toAsset: z.string().trim().regex(/^[A-Za-z0-9]{2,10}$/).describe('Coin user wants to receive, such as BTC or USDT.'),
          amount: z.union([z.string().trim().min(1).max(30), z.number().positive()]).describe('Amount in source coin, or all/all in/everything/100%.'),
        }),
      },
    );
    return [getTradingSession, getMarketWatch, explainRiskSettings, prepareSpotTrade];
  }
  return [getTradingSession, getMarketWatch, explainRiskSettings];
}

function contentAsText(content: BaseMessage['content'] | undefined) {
  if (typeof content === 'string') return content.trim();
  if (!content) return '';
  return content
    .flatMap((part) => (typeof part === 'string' ? [part] : part.type === 'text' && 'text' in part ? [String(part.text)] : []))
    .join('\n')
    .trim();
}
