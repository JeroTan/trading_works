import { AlertTriangle, Banknote, LoaderCircle, LockKeyhole, Pause, Play } from 'lucide-react';
import { useEffect, useState } from 'react';

import type { DisplayCurrency } from '@/features/display-currency/display-currency';
import { calculateEntryOrderSize } from '@/shared/domain/entry-sizing';
import {
  LOSS_LIMIT_MAX_PERCENT,
  LOSS_LIMIT_MIN_PERCENT,
  needsHighLossLimitWarning,
} from '@/shared/domain/loss-limit';

import type { TradingConfiguration, TradingSnapshot } from '../types';

interface SessionControlsProps {
  snapshot: TradingSnapshot;
  pending: boolean;
  displayCurrency: DisplayCurrency;
  displayRate: number | null;
  onControl: (action: 'start' | 'pause') => Promise<void>;
  onConfiguration: (configuration: Partial<TradingConfiguration>) => Promise<void>;
}

export function SessionControls({ snapshot, pending, displayCurrency, displayRate, onControl, onConfiguration }: SessionControlsProps) {
  const [lossLimit, setLossLimit] = useState(String(snapshot.configuration.lossLimitPercent));
  const effectiveOrderSize = calculateEntryOrderSize(snapshot.configuration, snapshot.cashBalance);
  const displayedOrderSize = displayRate === null ? null : effectiveOrderSize * displayRate;
  const [tradeAmount, setTradeAmount] = useState(displayedOrderSize === null ? '' : displayedOrderSize.toFixed(2));
  useEffect(() => setLossLimit(String(snapshot.configuration.lossLimitPercent)), [snapshot.configuration.lossLimitPercent]);
  useEffect(() => {
    setTradeAmount(displayedOrderSize === null ? '' : displayedOrderSize.toFixed(2));
  }, [displayedOrderSize]);

  const running = snapshot.status === 'running';
  const mainnetReadOnly = snapshot.executionMode === 'mainnet-readonly';
  const mainnetLive = snapshot.executionMode === 'mainnet-live';
  const mainnetConnected = mainnetReadOnly && snapshot.account?.status === 'connected';
  const closingAfterHalt = snapshot.status === 'halted' && snapshot.positions.length > 0;
  const saveLossLimit = () => {
    const next = Number(lossLimit);
    if (
      Number.isFinite(next)
      && next >= LOSS_LIMIT_MIN_PERCENT
      && next <= LOSS_LIMIT_MAX_PERCENT
      && next !== snapshot.configuration.lossLimitPercent
    ) {
      if (needsHighLossLimitWarning(next) && !window.confirm(
        `This setting waits until your money has fallen about ${next}% before automatic trading stops and sells held coins. You could lose more during fast price changes. Save this setting?`,
      )) {
        setLossLimit(String(snapshot.configuration.lossLimitPercent));
        return;
      }
      void onConfiguration({ lossLimitPercent: next });
    } else {
      setLossLimit(String(snapshot.configuration.lossLimitPercent));
    }
  };
  const saveTradeAmount = () => {
    const displayValue = Number(tradeAmount);
    if (snapshot.configuration.positionSizingMode === 'fixed' && displayRate !== null && Number.isFinite(displayValue)) {
      const orderSize = Math.round((displayValue / displayRate) * 100) / 100;
      if (orderSize >= 10 && orderSize <= 100_000 && orderSize !== snapshot.configuration.orderSize) {
        void onConfiguration({ orderSize });
        return;
      }
    }
    setTradeAmount(displayedOrderSize === null ? '' : displayedOrderSize.toFixed(2));
  };
  const handleControl = () => {
    if (mainnetLive && !running) {
      const confirmed = window.confirm(
        'Start automatic trading with REAL MONEY? Binance can buy and sell coins, and you can lose money. The app cannot withdraw money.',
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
              ? mainnetConnected ? 'Binance account connected' : 'Binance account unavailable'
              : snapshot.status === 'halted'
                ? mainnetLive ? 'Real-money trading stopped' : 'Automatic trading stopped'
                : mainnetLive
                  ? running ? 'Automatic trading is on' : 'Automatic trading is off'
                  : running ? 'Automatic trading is on' : 'Automatic trading is off'}
          </h1>
          <span className="rounded-full border border-line px-2 py-1 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-ink-muted">
            {mainnetReadOnly ? 'READ ONLY' : mainnetLive ? 'REAL MONEY' : snapshot.executionMode === 'testnet' ? 'TEST MONEY' : 'SIMULATED'}
          </span>
        </div>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-muted">
          {mainnetReadOnly
            ? 'Your real Binance money is visible, but the app cannot buy or sell in this mode.'
            : snapshot.status === 'halted'
              ? closingAfterHalt
                ? `${plainHaltReason(snapshot.haltReason)} The app keeps trying to sell coins it still holds.`
                : plainHaltReason(snapshot.haltReason)
              : mainnetLive
                ? 'Real Binance buys and sells are allowed after confirmation. Turning automation off blocks new buys while safety sells continue.'
                : running
                  ? 'Checking coin prices. The stop-after-losing limit sells held coins and blocks new buys.'
                  : snapshot.positions.length > 0
                    ? 'New buys are off. Safety sells and profit-taking rules remain on for coins already held.'
                    : 'Review money and safety settings, then start when ready.'}
        </p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end sm:justify-end">
        {mainnetReadOnly ? (
          <button
            type="button"
            disabled
            className="flex min-h-12 min-w-40 cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-line-strong bg-surface-soft px-5 text-sm font-bold text-ink-muted opacity-80"
          >
            <LockKeyhole aria-hidden="true" className="size-4" />
            Buying and selling locked
          </button>
        ) : (
          <>
            <fieldset disabled={pending} className="min-w-40">
              <legend className="mb-1.5 text-xs font-semibold text-ink-muted">Money used for each buy</legend>
              <div className="grid min-h-12 grid-cols-2 rounded-xl border border-line bg-app-bg p-1">
                {(['fixed', 'dynamic'] as const).map((mode) => (
                  <label key={mode} className="cursor-pointer">
                    <input
                      type="radio"
                      name="position-sizing-mode"
                      value={mode}
                      checked={snapshot.configuration.positionSizingMode === mode}
                      onChange={() => void onConfiguration({ positionSizingMode: mode })}
                      className="peer sr-only"
                    />
                    <span className="grid min-h-10 place-items-center rounded-lg px-3 text-xs font-semibold text-ink-muted transition-colors peer-checked:bg-surface-soft peer-checked:text-ink peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-brand">
                      {mode === 'fixed' ? 'Same amount' : 'Adjust with balance'}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="block min-w-40">
              <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                <Banknote aria-hidden="true" className="size-3.5" strokeWidth={1.8} />
                Money per buy
              </span>
              <span className={`flex min-h-12 items-center rounded-xl border border-line bg-app-bg px-3 focus-within:border-brand ${snapshot.configuration.positionSizingMode === 'dynamic' ? 'opacity-75' : ''}`}>
                <input
                  value={tradeAmount}
                  onChange={(event) => setTradeAmount(event.target.value)}
                  onBlur={saveTradeAmount}
                  onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
                  type="number"
                  inputMode="decimal"
                  min={displayRate === null ? undefined : 10 * displayRate}
                  step="0.01"
                  readOnly={snapshot.configuration.positionSizingMode === 'dynamic'}
                  disabled={pending || displayRate === null}
                  aria-describedby="trade-amount-help"
                  className="w-full min-w-0 bg-transparent text-right font-mono text-sm text-ink outline-none disabled:cursor-not-allowed"
                />
                <span className="ml-1 text-sm text-ink-muted">{displayCurrency}</span>
              </span>
              <span id="trade-amount-help" className="sr-only">
                {snapshot.configuration.positionSizingMode === 'dynamic'
                  ? `Uses one third of money ready to trade. Binance minimum may raise the amount, but never above ${snapshot.configuration.orderSize.toFixed(2)} USDT.`
                  : `Each buy uses ${snapshot.configuration.orderSize.toFixed(2)} USDT.`}
              </span>
            </label>
            <label className="block min-w-36">
              <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                <AlertTriangle aria-hidden="true" className="size-3.5" strokeWidth={1.8} />
                Stop after losing
              </span>
              <span className="flex min-h-12 items-center rounded-xl border border-line bg-app-bg px-3 focus-within:border-brand">
                <input
                  value={lossLimit}
                  onChange={(event) => setLossLimit(event.target.value)}
                  onBlur={saveLossLimit}
                  onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
                  type="number"
                  inputMode="decimal"
                  min={LOSS_LIMIT_MIN_PERCENT}
                  max={LOSS_LIMIT_MAX_PERCENT}
                  step="0.5"
                  aria-describedby="loss-limit-help"
                  className="w-full bg-transparent text-right font-mono text-sm text-ink outline-none"
                />
                <span className="ml-1 text-sm text-ink-muted">%</span>
              </span>
              <span id="loss-limit-help" className="sr-only">Stops new buys and sells held coins after this total loss.</span>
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
                ? 'Selling held coins…'
                : pending
                  ? 'Updating…'
                  : running
                    ? 'Turn off automatic trading'
                    : snapshot.status === 'halted'
                      ? mainnetLive ? 'Start again with real money' : 'Start again'
                      : mainnetLive ? 'Start using real money' : 'Start automatic trading'}
            </button>
          </>
        )}
      </div>
    </section>
  );
}

function plainHaltReason(reason: string | null) {
  return (reason ?? 'A safety limit stopped automatic trading.')
    .replaceAll('Loss Limit', 'Stop-after-losing limit')
    .replaceAll('Positions', 'coins held')
    .replaceAll('positions', 'coins held');
}
