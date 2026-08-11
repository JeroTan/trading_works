import { ChevronDown, Coins, Landmark, SlidersHorizontal, WandSparkles } from 'lucide-react';

import type { PayoutDestination, TradingConfiguration } from '../types';

const availableMarkets = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'ADAUSDT'];

interface StrategyPanelProps {
  configuration: TradingConfiguration;
  pending: boolean;
  onUpdate: (configuration: Partial<TradingConfiguration>) => Promise<void>;
}

export function StrategyPanel({ configuration, pending, onUpdate }: StrategyPanelProps) {
  const toggleMarket = (symbol: string) => {
    const selected = configuration.watchlist.includes(symbol);
    const next = selected
      ? configuration.watchlist.filter((item) => item !== symbol)
      : [...configuration.watchlist, symbol];
    if (next.length) void onUpdate({ watchlist: next });
  };

  return (
    <section className="panel p-4" aria-labelledby="strategy-heading">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="grid size-9 place-items-center rounded-lg bg-surface-soft text-brand" aria-hidden="true">
            <SlidersHorizontal className="size-4.5" strokeWidth={1.8} />
          </span>
          <div>
            <h2 id="strategy-heading" className="text-sm font-semibold">Automatic trading setup</h2>
            <p className="mt-0.5 text-xs text-ink-faint">Looks for fast price moves · Uses USDT</p>
          </div>
        </div>
        <label className="flex min-h-11 items-center gap-3 rounded-xl border border-line bg-app-bg px-3">
          <span className="text-right">
            <span className="block text-xs font-semibold">Coins the bot watches</span>
            <span className="block text-[0.68rem] text-ink-faint">
              {configuration.autoUniverse ? 'Watch many coins automatically' : 'Watch selected coins only'}
            </span>
          </span>
          <input
            type="checkbox"
            checked={configuration.autoUniverse}
            onChange={(event) => void onUpdate({ autoUniverse: event.target.checked })}
            disabled={pending}
            className="peer sr-only"
          />
          <span className="relative h-6 w-11 rounded-full bg-line-strong transition-colors duration-200 after:absolute after:left-1 after:top-1 after:size-4 after:rounded-full after:bg-ink after:transition-transform after:duration-200 peer-checked:bg-brand peer-checked:after:translate-x-5 peer-checked:after:bg-app-bg peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand peer-disabled:opacity-50" aria-hidden="true" />
        </label>
      </header>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <fieldset disabled={configuration.autoUniverse || pending} className="disabled:opacity-45">
          <legend className="mb-2 flex items-center gap-2 text-xs font-semibold text-ink-muted">
            <Coins aria-hidden="true" className="size-3.5" strokeWidth={1.8} />
            Coins to watch
          </legend>
          <div className="flex flex-wrap gap-2">
            {availableMarkets.map((symbol) => {
              const selected = configuration.watchlist.includes(symbol);
              return (
                <button
                  type="button"
                  key={symbol}
                  onClick={() => toggleMarket(symbol)}
                  aria-pressed={selected}
                  className={`min-h-10 rounded-lg border px-3 text-xs font-semibold transition-colors duration-200 ${selected ? 'border-brand/60 bg-brand/8 text-brand' : 'border-line bg-app-bg text-ink-muted hover:border-line-strong hover:text-ink'}`}
                >
                  {symbol.slice(0, -4)}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs leading-5 text-ink-faint">
            {configuration.autoUniverse
              ? 'Coin buttons are off because the bot chooses which coins to watch.'
              : 'Only selected coins can be bought.'}
          </p>
        </fieldset>

        <label className="block">
          <span className="mb-2 flex items-center gap-2 text-xs font-semibold text-ink-muted">
            <Landmark aria-hidden="true" className="size-3.5" strokeWidth={1.8} />
            Where money stays
          </span>
          <span className="relative flex min-h-11 items-center rounded-xl border border-line bg-app-bg">
            <select
              value={configuration.payoutDestination}
              onChange={(event) => void onUpdate({ payoutDestination: event.target.value as PayoutDestination })}
              disabled={pending}
              className="w-full appearance-none bg-transparent px-3 py-2 pr-10 text-sm text-ink outline-none disabled:opacity-50"
            >
              <option value="binance" className="bg-surface">Binance wallet</option>
              <option value="maya" className="bg-surface">Maya wallet</option>
              <option value="gcash" className="bg-surface">GCash wallet</option>
              <option value="card" className="bg-surface">Linked card</option>
            </select>
            <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 size-4 text-ink-muted" />
          </span>
          <span className="mt-2 block text-xs leading-5 text-ink-faint">Choice is saved. App does not move money to another wallet in this version.</span>
        </label>
      </div>

      <details className="mt-5 border-t border-line pt-4">
        <summary className="flex min-h-9 items-center gap-2 text-xs font-semibold text-ink-muted hover:text-ink">
          <WandSparkles aria-hidden="true" className="size-3.5" strokeWidth={1.8} />
          How automatic trading works
        </summary>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <NumberField label="Price jump needed" value={configuration.momentumTriggerPercent} suffix="%" min={0.1} max={100} step={0.1} disabled={pending} onCommit={(value) => onUpdate({ momentumTriggerPercent: value })} />
          <NumberField label="Sell after price drops" value={configuration.stopLossPercent} suffix="%" min={0.1} max={50} step={0.1} disabled={pending} onCommit={(value) => onUpdate({ stopLossPercent: value })} />
          <NumberField label="First profit level" value={configuration.takeProfitPercent} suffix="%" min={0.1} max={200} step={0.1} disabled={pending} onCommit={(value) => onUpdate({ takeProfitPercent: value })} />
          <NumberField label="Number of price checks" value={configuration.recheckInterval} suffix="times" min={1} max={60} step={1} disabled={pending} onCommit={(value) => onUpdate({ recheckInterval: value })} />
          <NumberField label="Drop allowed after profit" value={configuration.trailingStopPercent} suffix="%" min={0.1} max={50} step={0.1} disabled={pending || !configuration.trailingStopEnabled} onCommit={(value) => onUpdate({ trailingStopPercent: value })} />
          <NumberField label="Next profit step" value={configuration.trailingTakeProfitStepPercent} suffix="%" min={0.1} max={50} step={0.1} disabled={pending || !configuration.trailingStopEnabled} onCommit={(value) => onUpdate({ trailingTakeProfitStepPercent: value })} />
          <label className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-line bg-app-bg px-3 text-xs font-semibold text-ink-muted">
            Keep following prices that rise
            <input
              type="checkbox"
              checked={configuration.trailingStopEnabled}
              onChange={(event) => void onUpdate({ trailingStopEnabled: event.target.checked })}
              disabled={pending}
              className="size-4 accent-brand"
            />
          </label>
        </div>
      </details>
    </section>
  );
}

interface NumberFieldProps {
  label: string;
  value: number;
  suffix: string;
  min: number;
  max: number;
  step: number;
  disabled: boolean;
  onCommit: (value: number) => Promise<void>;
}

function NumberField({ label, value, suffix, min, max, step, disabled, onCommit }: NumberFieldProps) {
  return (
    <label className="block text-xs font-semibold text-ink-muted">
      {label}
      <span className="mt-1.5 flex min-h-11 items-center rounded-lg border border-line bg-app-bg px-3 focus-within:border-brand">
        <input
          key={value}
          type="number"
          defaultValue={value}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          onBlur={(event) => {
            const next = Number(event.target.value);
            if (Number.isFinite(next) && next >= min && next <= max && next !== value) void onCommit(next);
            else event.target.value = String(value);
          }}
          className="min-w-0 flex-1 bg-transparent font-mono text-sm text-ink outline-none disabled:opacity-50"
        />
        <span className="ml-2 text-[0.68rem] text-ink-faint">{suffix}</span>
      </span>
    </label>
  );
}
