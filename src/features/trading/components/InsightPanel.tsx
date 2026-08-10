import { ArrowRight, Bot, CircleCheck, Clock3, ShieldCheck, Sparkles } from 'lucide-react';

import { useCompanionStatus } from '@/features/companion/hooks/use-companion-status';

import type { MarketQuote, TradingSnapshot } from '../types';

interface InsightPanelProps {
  snapshot: TradingSnapshot;
  quotes: MarketQuote[];
}

export function InsightPanel({ snapshot, quotes }: InsightPanelProps) {
  const { status } = useCompanionStatus();
  const lead = [...quotes].sort((left, right) => right.momentumPercent - left.momentumPercent)[0];
  const proactiveInsight = status?.latestInsights[0];
  const insight = proactiveInsight?.content ?? buildInsight(snapshot, lead);

  return (
    <aside className="space-y-3" aria-label="Trading insights">
      <section className="panel overflow-hidden">
        <header className="border-b border-line p-4">
          <div className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-lg bg-brand/10 text-brand" aria-hidden="true"><Sparkles className="size-4.5" strokeWidth={1.8} /></span>
            <div>
              <h2 className="text-sm font-semibold">AI market brief</h2>
              <p className="mt-0.5 text-xs text-ink-faint">Read-only companion</p>
            </div>
          </div>
        </header>
        <div className="p-4">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-app-bg px-2 py-1 text-[0.68rem] font-semibold text-ink-muted">
            <Bot aria-hidden="true" className="size-3" />
            {proactiveInsight ? 'Cloudflare AI' : 'Local summary'}
          </span>
          <p className="mt-3 text-sm leading-6 text-ink">{insight}</p>
          <p className="mt-3 text-xs leading-5 text-ink-faint">{status?.configured ? 'GPT-OSS-120B reviews every five minutes while trading.' : 'Cloudflare GPT-OSS-120B activates after credentials are added.'} AI cannot place trades or change risk.</p>
          <a href="/companion" className="mt-4 flex min-h-11 items-center justify-between rounded-xl border border-line bg-surface-soft px-3 text-sm font-semibold text-ink-muted transition-colors duration-200 hover:border-line-strong hover:text-ink">
            Ask AI companion
            <ArrowRight aria-hidden="true" className="size-4" strokeWidth={1.8} />
          </a>
        </div>
      </section>

      <section className="panel p-4" aria-labelledby="guardrails-heading">
        <div className="flex items-center gap-2">
          <ShieldCheck aria-hidden="true" className="size-4 text-positive" strokeWidth={1.8} />
          <h2 id="guardrails-heading" className="text-sm font-semibold">Guardrails</h2>
        </div>
        <ul className="mt-3 space-y-3 text-xs leading-5 text-ink-muted">
          <li className="flex gap-2"><CircleCheck aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-positive" />{executionGuardrail(snapshot)}</li>
          <li className="flex gap-2"><CircleCheck aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-positive" />Loss Limit closes positions and halts entries</li>
          <li className="flex gap-2"><Clock3 aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-info" />Market scan {cadenceLabel(snapshot)}</li>
        </ul>
      </section>
    </aside>
  );
}

function buildInsight(snapshot: TradingSnapshot, lead?: MarketQuote) {
  if (snapshot.status === 'halted') return snapshot.haltReason ?? 'Trading stopped after a guardrail was reached.';
  if (snapshot.status === 'paused') {
    return lead
      ? `${lead.symbol.replace('USDT', '')} currently leads the watched markets at ${signedPercent(lead.momentumPercent)} over ${snapshot.configuration.lookbackMinutes} minutes. New entries remain paused.`
      : 'Trading remains paused while market data loads. Review settings before starting.';
  }
  if (snapshot.positions.length) {
    const position = snapshot.positions[0];
    return `${position.symbol.replace('USDT', '')} is open at ${signedPercent(position.unrealizedPnlPercent)}. Current exit thresholds are ${position.stopLossThresholdPercent.toFixed(2)}% and ${position.takeProfitThresholdPercent.toFixed(2)}%.`;
  }
  return lead
    ? `Scanning ${quotesLabel(snapshot.latestQuotes.length)}. ${lead.symbol.replace('USDT', '')} leads at ${signedPercent(lead.momentumPercent)}, against a ${snapshot.configuration.momentumTriggerPercent}% entry trigger.`
    : 'Automation is running. No eligible market has completed a scan yet.';
}

const signedPercent = (value: number) => `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
const quotesLabel = (count: number) => `${count || 'eligible'} market${count === 1 ? '' : 's'}`;

function executionGuardrail(snapshot: TradingSnapshot) {
  if (snapshot.executionMode === 'mainnet-live') {
    return `Real Spot buys capped at ${snapshot.configuration.orderSize.toFixed(2)} USDT; withdrawals unused`;
  }
  if (snapshot.executionMode === 'mainnet-readonly') return 'Production Orders locked';
  if (snapshot.executionMode === 'testnet') return 'Binance Spot Testnet Orders only';
  return 'Simulated Paper Orders only';
}

function cadenceLabel(snapshot: TradingSnapshot) {
  const seconds = Math.max(
    5,
    Math.round((snapshot.configuration.lookbackMinutes * 60) / snapshot.configuration.recheckInterval),
  );
  return `about every ${seconds} second${seconds === 1 ? '' : 's'}`;
}
