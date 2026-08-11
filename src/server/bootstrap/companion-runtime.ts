import { createCompanionService, type CompanionService } from '@/server/modules/companion/application/companion-service';
import { LangGraphCloudflareAgent } from '@/server/modules/companion/adapters/langgraph-cloudflare-agent';
import {
  companionInspections,
  type CompanionQuestion,
  type ProactiveInsight,
} from '@/server/modules/companion/domain/companion';
import { NodeScheduler } from '@/server/modules/trading/adapters/node-scheduler';
import { createManualTradeProposalBook } from '@/server/modules/manual-trading/application/manual-trade-proposal-book';
import { ManagedSpotManualTradeAdapter } from '@/server/modules/manual-trading/adapters/managed-spot-manual-trade';
import type { ManualTradeProposalBook } from '@/server/modules/manual-trading/application/manual-trade-proposal-book';

import { readRuntimeEnvironment } from './runtime-environment';
import { getTradingRuntime } from './trading-runtime';

export interface CompanionStatus {
  configured: boolean;
  model: string;
  reviewIntervalMs: number;
  inspections: string[];
  latestInsights: ProactiveInsight[];
}

class CompanionRuntime {
  private readonly proposalBook: ManualTradeProposalBook;
  private readonly service: CompanionService;
  private readonly model: string;
  private readonly reviewIntervalMs: number;
  private cancelSchedule: (() => void) | null = null;
  private latestInsights: ProactiveInsight[] = [];

  constructor() {
    const trading = getTradingRuntime();
    const manualTrading = new ManagedSpotManualTradeAdapter(trading.engine, trading.accountObservation);
    this.proposalBook = createManualTradeProposalBook({
      execute: (proposal) => manualTrading.execute(proposal),
    });
    const { accountId, apiToken, model, reviewIntervalMs } = readRuntimeEnvironment().companion;
    this.model = model;
    this.reviewIntervalMs = reviewIntervalMs;
    const agent = accountId && apiToken
      ? new LangGraphCloudflareAgent({
          accountId,
          apiToken,
          model: this.model,
          getSnapshot: () => trading.engine.snapshot(),
          marketData: trading.marketData,
          proposalBook: this.proposalBook,
        })
      : null;
    this.service = createCompanionService({ getSnapshot: () => trading.engine.snapshot(), agent });
  }

  ensureStarted() {
    if (this.cancelSchedule) return;
    this.cancelSchedule = new NodeScheduler().every(this.reviewIntervalMs, async () => {
      if (getTradingRuntime().engine.snapshot().status !== 'running') return;
      try {
        const answer = await this.service.proactiveReview();
        if (answer) this.latestInsights = [{ ...answer, id: crypto.randomUUID() }, ...this.latestInsights].slice(0, 5);
      } catch {
        // Background insight failure must never affect trading cycle.
      }
    });
  }

  ask(question: CompanionQuestion) {
    return this.service.ask(question);
  }

  resolveTradeProposal(id: string, action: 'confirm' | 'cancel') {
    return action === 'confirm' ? this.proposalBook.confirm(id) : this.proposalBook.cancel(id);
  }

  status(): CompanionStatus {
    return {
      configured: this.service.isConfigured(),
      model: this.model,
      reviewIntervalMs: this.reviewIntervalMs,
      inspections: Object.values(companionInspections).map((inspection) => inspection.label),
      latestInsights: this.latestInsights.map((insight) => ({ ...insight })),
    };
  }
}

const companionGlobal = globalThis as typeof globalThis & { __tradingWorksCompanion?: CompanionRuntime };

export function getCompanionRuntime() {
  companionGlobal.__tradingWorksCompanion ??= new CompanionRuntime();
  return companionGlobal.__tradingWorksCompanion;
}
