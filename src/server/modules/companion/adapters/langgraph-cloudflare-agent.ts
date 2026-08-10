import { AIMessage, HumanMessage, SystemMessage, type BaseMessage } from '@langchain/core/messages';
import { tool } from '@langchain/core/tools';
import { MessagesAnnotation, START, StateGraph } from '@langchain/langgraph';
import { ToolNode, toolsCondition } from '@langchain/langgraph/prebuilt';
import { ChatOpenAI } from '@langchain/openai';
import { z } from 'zod';

import type { TradingSnapshot } from '../../trading/domain/trading-session';
import type { MarketDataPort } from '../../trading/ports/market-data';
import { companionInspections, type CompanionMessage } from '../domain/companion';
import type { CompanionAgentPort } from '../ports/companion-agent';

const SYSTEM_PROMPT = `You are Trading Works Companion, a calm read-only explainer for a beginner using an automated crypto trading MVP.

Rules:
- Use tools for every claim about current session, positions, prices, markets, or settings.
- Explain observations in plain language. Separate facts from uncertainty.
- Never present status as investment advice, a guarantee, or a recommendation to buy or sell.
- You cannot place orders, start or pause trading, change settings, or transfer money. Say so directly if asked.
- Loss Limit halts entries for the whole Trading Session and liquidates open Positions. Stop Loss exits one Position. Keep these terms distinct.
- Keep answers under 180 words unless the user explicitly asks for detail.`;

interface LangGraphCloudflareAgentOptions {
  accountId: string;
  apiToken: string;
  model: string;
  getSnapshot: () => TradingSnapshot;
  marketData: MarketDataPort;
}

export class LangGraphCloudflareAgent implements CompanionAgentPort {
  private readonly graph;

  constructor(options: LangGraphCloudflareAgentOptions) {
    const tools = createReadOnlyCompanionTools(options.getSnapshot, options.marketData);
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
    const messages: BaseMessage[] = history.slice(-10).map((item) =>
      item.role === 'user' ? new HumanMessage(item.content) : new AIMessage(item.content),
    );
    messages.push(new HumanMessage(message));
    const result = await this.graph.invoke({ messages }, { recursionLimit: 8 });
    const response = result.messages.at(-1);
    return contentAsText(response?.content) || 'I could not produce a plain-language summary. Please try a narrower question.';
  }
}

export function createReadOnlyCompanionTools(getSnapshot: () => TradingSnapshot, marketData: MarketDataPort) {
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
