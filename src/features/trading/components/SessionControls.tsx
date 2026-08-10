import { AlertTriangle, LoaderCircle, LockKeyhole, Pause, Play } from 'lucide-react';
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
  const mainnetReadOnly = snapshot.executionMode === 'mainnet-readonly';
  const mainnetLive = snapshot.executionMode === 'mainnet-live';
  const mainnetConnected = mainnetReadOnly && snapshot.account?.status === 'connected';
  const closingAfterHalt = snapshot.status === 'halted' && snapshot.positions.length > 0;
  const saveLossLimit = () => {
    const next = Number(lossLimit);
    if (Number.isFinite(next) && next >= 0.5 && next <= 50 && next !== snapshot.configuration.lossLimitPercent) {
      void onLossLimit(next);
    } else {
      setLossLimit(String(snapshot.configuration.lossLimitPercent));
    }
  };
  const handleControl = () => {
    if (mainnetLive && !running) {
      const confirmed = window.confirm(
        'Start LIVE Binance trading? Real Spot market orders can lose money. Withdrawals remain unused.',
      );
      if (!confirmed) return;
    }
    void onControl(running ? 'pause' : 'start');
  };

  return (
    <section className="panel flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between" aria-labelledby="session-heading">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`size-2.5 rounded-full ${
              running || mainnetConnected
                ? 'bg-positive shadow-[0_0_0_4px_rgb(98_214_166_/_0.12)]'
                : snapshot.status === 'halted' || mainnetReadOnly || mainnetLive ? 'bg-negative' : 'bg-ink-faint'
            }`}
            aria-hidden="true"
          />
          <h1 id="session-heading" className="text-lg font-semibold tracking-tight">
            {mainnetReadOnly
              ? mainnetConnected ? 'Production account connected' : 'Production account unavailable'
              : snapshot.status === 'halted'
                ? mainnetLive ? 'Live session halted' : 'Session halted'
                : mainnetLive
                  ? running ? 'Live automation running' : 'Live automation paused'
                  : running ? 'Automation running' : 'Automation paused'}
          </h1>
          <span className="rounded-full border border-line px-2 py-1 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-ink-muted">
            {mainnetReadOnly ? 'MAINNET · READ ONLY' : mainnetLive ? 'LIVE · REAL MONEY' : snapshot.executionMode}
          </span>
        </div>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-muted">
          {mainnetReadOnly
            ? 'Live Binance balances are visible. Production order execution is locked in this mode.'
            : snapshot.status === 'halted'
              ? closingAfterHalt
                ? `${snapshot.haltReason ?? 'Loss Limit reached.'} Retrying exits until all positions close.`
                : snapshot.haltReason ?? 'Loss Limit halted this session.'
              : mainnetLive
                ? 'Real Binance Spot market orders are enabled after confirmation. Pausing blocks buys while managed risk exits continue.'
                : running
                  ? 'Checking eligible markets on the configured cadence. Loss Limit closes positions and halts entries.'
                  : snapshot.positions.length > 0
                    ? 'New entries are paused. Stop Loss, Take Profit, trailing exits, and Loss Limit protection remain active.'
                    : 'Review risk settings, then start when ready.'}
        </p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        {mainnetReadOnly ? (
          <button
            type="button"
            disabled
            className="flex min-h-12 min-w-40 cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-line-strong bg-surface-soft px-5 text-sm font-bold text-ink-muted opacity-80"
          >
            <LockKeyhole aria-hidden="true" className="size-4" />
            Trading locked
          </button>
        ) : (
          <>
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
              <span id="loss-limit-help" className="sr-only">Halts entire session after this equity loss.</span>
            </label>
            <button
              type="button"
              disabled={pending || closingAfterHalt}
              onClick={handleControl}
              className={`flex min-h-12 min-w-40 items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold transition-colors duration-200 disabled:cursor-wait disabled:opacity-60 ${
                running
                  ? 'border border-line-strong bg-surface-soft text-ink hover:border-negative hover:text-negative'
                  : mainnetLive
                    ? 'bg-negative text-white hover:brightness-110'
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
              {closingAfterHalt
                ? 'Closing positions…'
                : pending
                  ? 'Updating…'
                  : running
                    ? 'Pause trading'
                    : snapshot.status === 'halted'
                      ? mainnetLive ? 'Start new live session' : 'Start new session'
                      : mainnetLive ? 'Start live trading' : 'Start trading'}
            </button>
          </>
        )}
      </div>
    </section>
  );
}
