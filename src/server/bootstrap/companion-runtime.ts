import { createCompanionService, type CompanionService } from '@/server/modules/companion/application/companion-service';
import { LangGraphCloudflareAgent } from '@/server/modules/companion/adapters/langgraph-cloudflare-agent';
import type { CompanionRequest, ProactiveInsight } from '@/server/modules/companion/domain/companion';
import { NodeScheduler } from '@/server/modules/trading/adapters/node-scheduler';

import { getTradingRuntime } from './trading-runtime';

const DEFAULT_MODEL = '@cf/openai/gpt-oss-120b';
const DEFAULT_REVIEW_INTERVAL_MS = 5 * 60_000;

export interface CompanionStatus {
  configured: boolean;
  model: string;
  reviewIntervalMs: number;
  tools: string[];
  latestInsights: ProactiveInsight[];
}

class CompanionRuntime {
  private readonly service: CompanionService;
  private readonly model: string;
  private readonly reviewIntervalMs: number;
  private cancelSchedule: (() => void) | null = null;
  private latestInsights: ProactiveInsight[] = [];

  constructor() {
    const trading = getTradingRuntime();
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim() ?? '';
    const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim() ?? '';
    this.model = process.env.CLOUDFLARE_AI_MODEL?.trim() || DEFAULT_MODEL;
    this.reviewIntervalMs = parseReviewInterval(process.env.AI_REVIEW_INTERVAL_MS);
    const agent = accountId && apiToken
      ? new LangGraphCloudflareAgent({
          accountId,
          apiToken,
          model: this.model,
          getSnapshot: () => trading.engine.snapshot(),
          marketData: trading.marketData,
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

  ask(request: CompanionRequest) {
    return this.service.ask(request);
  }

  status(): CompanionStatus {
    return {
      configured: this.service.isConfigured(),
      model: this.model,
      reviewIntervalMs: this.reviewIntervalMs,
      tools: ['Trading Session', 'Market watch', 'Risk glossary'],
      latestInsights: this.latestInsights.map((insight) => ({ ...insight })),
    };
  }
}

const companionGlobal = globalThis as typeof globalThis & { __tradingWorksCompanion?: CompanionRuntime };

export function getCompanionRuntime() {
  companionGlobal.__tradingWorksCompanion ??= new CompanionRuntime();
  return companionGlobal.__tradingWorksCompanion;
}

function parseReviewInterval(value?: string) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_REVIEW_INTERVAL_MS;
  return Math.min(60 * 60_000, Math.max(60_000, Math.trunc(parsed)));
}
