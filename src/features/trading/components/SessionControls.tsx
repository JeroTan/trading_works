import { AlertTriangle, LoaderCircle, Pause, Play } from 'lucide-react';
import { useEffect, useState } from 'react';

import type { TradingSnapshot } from '../types';

interface SessionControlsProps {
  snapshot: TradingSnapshot;
  pending: boolean;
  onControl: (action: 'start' | 'pause') => Promise<void>;
  onLossLimit: (lossLimitPercent: number) => Promise<void>;
}

export function SessionControls({ snapshot, pending, onControl, onLossLimit }: SessionControlsProps) {
  const [lossLimit, setLossLimit] = useState(String(snapshot.configuration.lossLimitPercent));
  useEffect(() => setLossLimit(String(snapshot.configuration.lossLimitPercent)), [snapshot.configuration.lossLimitPercent]);

  const running = snapshot.status === 'running';
  const closingAfterHalt = snapshot.status === 'halted' && snapshot.positions.length > 0;
  const saveLossLimit = () => {
    const next = Number(lossLimit);
    if (Number.isFinite(next) && next >= 0.5 && next <= 50 && next !== snapshot.configuration.lossLimitPercent) {
      void onLossLimit(next);
    } else {
      setLossLimit(String(snapshot.configuration.lossLimitPercent));
    }
  };

  return (
    <section className="panel flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between" aria-labelledby="session-heading">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`size-2.5 rounded-full ${running ? 'bg-positive shadow-[0_0_0_4px_rgb(98_214_166_/_0.12)]' : snapshot.status === 'halted' ? 'bg-negative' : 'bg-ink-faint'}`}
            aria-hidden="true"
          />
          <h1 id="session-heading" className="text-lg font-semibold tracking-tight">
            {running ? 'Automation running' : snapshot.status === 'halted' ? 'Session halted' : 'Automation paused'}
          </h1>
          <span className="rounded-full border border-line px-2 py-1 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-ink-muted">
            {snapshot.executionMode}
          </span>
        </div>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-muted">
          {closingAfterHalt
            ? `${snapshot.haltReason ?? 'Loss Limit reached.'} Retrying exits until all positions close.`
            : snapshot.haltReason ??
            (running
              ? 'Checking eligible markets every minute. Loss Limit closes positions and halts entries.'
              : 'Review risk settings, then start when ready. Paused positions are not monitored.')}
        </p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <label className="block min-w-36">
          <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
            <AlertTriangle aria-hidden="true" className="size-3.5" strokeWidth={1.8} />
            Loss Limit
          </span>
          <span className="flex min-h-12 items-center rounded-xl border border-line bg-app-bg px-3 focus-within:border-brand">
            <input
              value={lossLimit}
              onChange={(event) => setLossLimit(event.target.value)}
              onBlur={saveLossLimit}
              onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
              type="number"
              inputMode="decimal"
              min="0.5"
              max="50"
              step="0.5"
              aria-describedby="loss-limit-help"
              className="w-full bg-transparent text-right font-mono text-sm text-ink outline-none"
            />
            <span className="ml-1 text-sm text-ink-muted">%</span>
          </span>
          <span id="loss-limit-help" className="sr-only">Halts the entire session after this equity loss.</span>
        </label>
        <button
          type="button"
          disabled={pending || closingAfterHalt}
          onClick={() => void onControl(running ? 'pause' : 'start')}
          className={`flex min-h-12 min-w-40 items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold transition-colors duration-200 disabled:cursor-wait disabled:opacity-60 ${
            running
              ? 'border border-line-strong bg-surface-soft text-ink hover:border-negative hover:text-negative'
              : 'bg-brand text-app-bg hover:bg-brand-strong'
          }`}
        >
          {pending || closingAfterHalt ? (
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
          ) : running ? (
            <Pause aria-hidden="true" className="size-4 fill-current" />
          ) : (
            <Play aria-hidden="true" className="size-4 fill-current" />
          )}
          {closingAfterHalt ? 'Closing positions…' : pending ? 'Updating…' : running ? 'Pause trading' : snapshot.status === 'halted' ? 'Start new session' : 'Start trading'}
        </button>
      </div>
    </section>
  );
}
