import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

import { useDisplayCurrency } from '@/features/display-currency/display-currency';
import { tradingApi } from '@/features/trading/api/trading-api';
import type { TradingSnapshot } from '@/features/trading/types';
import type { PullbackResearchResponse } from '@/contracts/strategy-research';

import { SessionPerformance } from './SessionPerformance';
import { StrategyTestPanel } from './StrategyTestPanel';
import { strategyResearchApi } from '../api/strategy-research-api';

export function PerformanceWorkspace() {
  const [snapshot, setSnapshot] = useState<TradingSnapshot | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [research, setResearch] = useState<PullbackResearchResponse | null>(null);
  const [researchLoading, setResearchLoading] = useState(true);
  const [researchPending, setResearchPending] = useState(false);
  const [researchError, setResearchError] = useState<string | null>(null);
  const { format } = useDisplayCurrency();

  const load = useCallback(async (quiet = false) => {
    try {
      if (!quiet) setIsLoading(true);
      setSnapshot(await tradingApi.session());
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Current results could not load. Real trading was not changed. Try again.');
    } finally {
      if (!quiet) setIsLoading(false);
    }
  }, []);

  const loadResearch = useCallback(async (quiet = false) => {
    try {
      if (!quiet) setResearchLoading(true);
      setResearch(await strategyResearchApi.pullback());
      setResearchError(null);
    } catch (cause) {
      setResearchError(cause instanceof Error ? cause.message : 'Strategy test could not load. Real trading was not changed. Try again.');
    } finally {
      if (!quiet) setResearchLoading(false);
    }
  }, []);

  const toggleResearch = useCallback(async (enabled: boolean) => {
    try {
      setResearchPending(true);
      setResearch(await strategyResearchApi.setPullbackEnabled(enabled));
      setResearchError(null);
    } catch (cause) {
      setResearchError(cause instanceof Error ? cause.message : 'Strategy test setting could not be saved. Real trading was not changed. Try again.');
    } finally {
      setResearchPending(false);
    }
  }, []);

  useEffect(() => {
    void load();
    void loadResearch();
    const sessionTimer = window.setInterval(() => void load(true), 5_000);
    const researchTimer = window.setInterval(() => void loadResearch(true), 15_000);
    return () => {
      window.clearInterval(sessionTimer);
      window.clearInterval(researchTimer);
    };
  }, [load, loadResearch]);

  if (isLoading && !snapshot) return <PerformanceSkeleton />;
  if (!snapshot) {
    return (
      <section className="panel grid min-h-[65dvh] place-items-center p-8 text-center" role="alert">
        <div className="max-w-md">
          <AlertCircle aria-hidden="true" className="mx-auto size-7 text-negative" strokeWidth={1.8} />
          <h1 className="mt-4 text-xl font-semibold">Results could not load</h1>
          <p className="mt-2 text-sm leading-6 text-ink-muted">{error ?? 'Current trading results could not load. Real trading was not changed. Try again.'}</p>
          <button type="button" onClick={() => void load()} className="mt-5 min-h-11 rounded-xl bg-brand px-4 text-sm font-bold text-app-bg hover:bg-brand-strong">
            Retry
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-3">
      {error && (
        <div className="flex flex-col gap-3 rounded-xl border border-negative/35 bg-negative/8 px-4 py-3 text-sm text-ink sm:flex-row sm:items-center sm:justify-between" role="alert">
          <span className="flex items-start gap-2"><AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-negative" />{error}</span>
          <button type="button" onClick={() => void load()} className="flex min-h-10 items-center justify-center gap-2 rounded-lg border border-negative/35 px-3 text-xs font-semibold hover:bg-negative/10">
            <RefreshCw aria-hidden="true" className="size-3.5" /> Retry
          </button>
        </div>
      )}
      <SessionPerformance snapshot={snapshot} formatDisplay={format} />
      <StrategyTestPanel
        snapshot={research}
        loading={researchLoading}
        pending={researchPending}
        error={researchError}
        onToggle={toggleResearch}
        onRetry={() => loadResearch()}
      />
      <p className="px-1 pt-1 text-center text-xs leading-5 text-ink-faint">
        Live money values refresh every five seconds. Strategy-test results are observation only. Trading can lose money; this app gives no investment advice.
      </p>
    </div>
  );
}

function PerformanceSkeleton() {
  return (
    <div className="space-y-3" aria-label="Loading trading results">
      <div className="panel h-28 animate-pulse bg-surface-soft motion-reduce:animate-none" />
      <div className="panel h-72 animate-pulse bg-surface-soft motion-reduce:animate-none" />
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => <div key={index} className="panel h-24 animate-pulse bg-surface-soft motion-reduce:animate-none" />)}
      </div>
    </div>
  );
}
