import { AlertCircle, ArrowDownRight, ArrowUpRight, BriefcaseBusiness, CircleDollarSign, Minus, RefreshCw, WalletCards } from 'lucide-react';

import { useDisplayCurrency } from '@/features/display-currency/display-currency';

import { useTradingWorkspace } from '../hooks/use-trading-workspace';
import { AccountSummary } from './AccountSummary';
import { InsightPanel } from './InsightPanel';
import { MarketWatchlist } from './MarketWatchlist';
import { PriceChart } from './PriceChart';
import { SessionControls } from './SessionControls';
import { StrategyPanel } from './StrategyPanel';

export function TradingWorkspace() {
  const workspace = useTradingWorkspace();
  const { currency, rate, format } = useDisplayCurrency();

  if (workspace.isLoading && !workspace.snapshot) return <WorkspaceSkeleton />;
  if (!workspace.snapshot) {
    return (
      <section className="panel grid min-h-[65dvh] place-items-center p-8 text-center" role="alert">
        <div className="max-w-md">
          <AlertCircle aria-hidden="true" className="mx-auto size-7 text-negative" strokeWidth={1.8} />
          <h1 className="mt-4 text-xl font-semibold">Automatic trading could not load</h1>
          <p className="mt-2 text-sm leading-6 text-ink-muted">{workspace.error ?? 'Local app server could not start automatic trading. No order was sent. Try again.'}</p>
          <button type="button" onClick={() => void workspace.retry()} className="mt-5 min-h-11 rounded-xl bg-brand px-4 text-sm font-bold text-app-bg hover:bg-brand-strong">Retry</button>
        </div>
      </section>
    );
  }

  const snapshot = workspace.snapshot;
  const currentQuote = workspace.quotes.find((quote) => quote.symbol === workspace.selectedSymbol);
  const moneyChange = snapshot.equity - snapshot.startingEquity;
  const resultTone = moneyChange > 0 ? 'positive' : moneyChange < 0 ? 'negative' : undefined;
  const ResultIcon = moneyChange > 0 ? ArrowUpRight : moneyChange < 0 ? ArrowDownRight : Minus;
  const resultLabel = moneyChange > 0 ? 'Profit since start' : moneyChange < 0 ? 'Loss since start' : 'No change since start';
  const resultDetail = moneyChange > 0
    ? `Up +${snapshot.returnPercent.toFixed(2)}%`
    : moneyChange < 0 ? `Down −${Math.abs(snapshot.returnPercent).toFixed(2)}%` : '0.00%';

  return (
    <div className="space-y-3">
      {workspace.error && (
        <div className="flex flex-col gap-3 rounded-xl border border-negative/35 bg-negative/8 px-4 py-3 text-sm text-ink sm:flex-row sm:items-center sm:justify-between" role="alert">
          <span className="flex items-start gap-2"><AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-negative" />{workspace.error}</span>
          <button type="button" onClick={() => void workspace.retry()} className="flex min-h-10 items-center justify-center gap-2 rounded-lg border border-negative/35 px-3 text-xs font-semibold hover:bg-negative/10">
            <RefreshCw aria-hidden="true" className="size-3.5" /> Retry
          </button>
        </div>
      )}

      <SessionControls
        snapshot={snapshot}
        pending={workspace.pending}
        displayCurrency={currency}
        displayRate={rate}
        onControl={workspace.control}
        onConfiguration={workspace.configure}
      />

      {snapshot.account ? (
        <AccountSummary
          account={snapshot.account}
          formatDisplay={format}
          managedPositionValueUsdt={snapshot.positions.reduce(
            (total, position) => total + position.baseQuantity * position.currentPrice,
            0,
          )}
          sessionPnl={snapshot.equity - snapshot.startingEquity}
          returnPercent={snapshot.returnPercent}
          startedAt={snapshot.startedAt}
        />
      ) : (
        <section className="grid grid-cols-2 gap-2 lg:grid-cols-4" aria-label="Automatic trading money summary">
          <StatCard label="Your money now" value={format(snapshot.equity)} detail="Cash plus coins held" icon={CircleDollarSign} />
          <StatCard label={resultLabel} value={formatSignedMoney(moneyChange, format)} detail={resultDetail} tone={resultTone} icon={ResultIcon} />
          <StatCard label="Money ready to trade" value={format(snapshot.cashBalance)} detail={snapshot.executionMode === 'paper' ? 'Simulated money' : 'Binance test money'} icon={WalletCards} />
          <StatCard label="Coins currently held" value={String(snapshot.positions.length)} detail={`Safety maximum ${snapshot.configuration.maxOpenPositions}`} icon={BriefcaseBusiness} />
        </section>
      )}

      <div className="grid min-w-0 gap-3 xl:grid-cols-[13.5rem_minmax(0,1fr)_18.5rem]">
        <MarketWatchlist
          quotes={workspace.quotes}
          selectedSymbol={workspace.selectedSymbol}
          lookbackMinutes={snapshot.configuration.lookbackMinutes}
          onSelect={workspace.setSelectedSymbol}
        />
        <div className="min-w-0 space-y-3">
          <PriceChart symbol={workspace.selectedSymbol} interval={workspace.interval} candles={workspace.candles} quote={currentQuote} onInterval={workspace.setChartInterval} />
          <StrategyPanel configuration={snapshot.configuration} pending={workspace.pending} onUpdate={workspace.configure} />
          {(snapshot.positions.length > 0 || snapshot.activity.length > 0) && (
            <section className="panel p-4" aria-labelledby="activity-heading">
              <div className="grid gap-5 lg:grid-cols-2">
                <div>
                  <h2 className="text-sm font-semibold">Coins currently held</h2>
                  {snapshot.positions.length ? (
                    <ul className="mt-3 space-y-2">
                      {snapshot.positions.map((position) => {
                        const hasProfit = position.unrealizedPnl > 0;
                        const hasLoss = position.unrealizedPnl < 0;
                        const PositionIcon = hasProfit ? ArrowUpRight : hasLoss ? ArrowDownRight : Minus;
                        return (
                          <li key={position.symbol} className="flex items-center justify-between gap-4 rounded-xl bg-app-bg p-3 text-sm">
                            <span><span className="font-semibold">{position.symbol.replace('USDT', '')}</span><span className="mt-0.5 block text-xs text-ink-faint">Bought near {position.entryPrice.toLocaleString()}</span></span>
                            <span className={`flex items-center gap-1 font-mono text-xs ${hasProfit ? 'text-positive' : hasLoss ? 'text-negative' : 'text-ink-muted'}`}>
                              <PositionIcon aria-hidden="true" className="size-3.5" />
                              {hasProfit ? 'Profit' : hasLoss ? 'Loss' : 'No change'} {formatSignedMoney(position.unrealizedPnl, format)} · {signedPercent(position.unrealizedPnlPercent)}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  ) : <p className="mt-3 text-sm text-ink-muted">No coins currently held.</p>}
                </div>
                <div>
                  <h2 id="activity-heading" className="text-sm font-semibold">Recent activity</h2>
                  <ol className="mt-3 space-y-3">
                    {snapshot.activity.slice(0, 4).map((item) => (
                      <li key={item.id} className="border-l border-line pl-3 text-xs leading-5 text-ink-muted">
                        <span className="block text-ink">{item.message}</span>
                        <time dateTime={item.occurredAt} className="text-[0.68rem] text-ink-faint">{new Date(item.occurredAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            </section>
          )}
        </div>
        <InsightPanel snapshot={snapshot} quotes={workspace.quotes} />
      </div>

      <p className="px-1 pt-1 text-center text-xs leading-5 text-ink-faint">
        Coin prices come from Binance. Currency conversion uses a daily reference rate. Trading can lose money; this app gives no investment advice.
      </p>
    </div>
  );
}

interface StatCardProps {
  label: string;
  value: string;
  detail?: string;
  tone?: 'positive' | 'negative';
  icon: typeof CircleDollarSign;
}

function StatCard({ label, value, detail, tone, icon: Icon }: StatCardProps) {
  return (
    <article className="panel min-w-0 p-3 sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[0.68rem] font-semibold uppercase leading-4 tracking-[0.12em] text-ink-faint">{label}</p>
        <Icon aria-hidden="true" className="size-4 shrink-0 text-ink-faint" strokeWidth={1.7} />
      </div>
      <p className={`mt-2 truncate font-mono text-base font-semibold numbers sm:text-lg ${tone === 'positive' ? 'text-positive' : tone === 'negative' ? 'text-negative' : 'text-ink'}`}>{value}</p>
      {detail && <p className="mt-1 text-xs text-ink-faint">{detail}</p>}
    </article>
  );
}

function WorkspaceSkeleton() {
  return (
    <div className="space-y-3" aria-label="Loading trading workspace">
      <div className="panel h-28 animate-pulse bg-surface-soft motion-reduce:animate-none" />
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">{Array.from({ length: 4 }, (_, index) => <div key={index} className="panel h-24 animate-pulse bg-surface-soft motion-reduce:animate-none" />)}</div>
      <div className="grid gap-3 xl:grid-cols-[13.5rem_minmax(0,1fr)_18.5rem]">
        <div className="panel h-72 animate-pulse bg-surface-soft motion-reduce:animate-none" />
        <div className="panel h-[32rem] animate-pulse bg-surface-soft motion-reduce:animate-none" />
        <div className="panel h-72 animate-pulse bg-surface-soft motion-reduce:animate-none" />
      </div>
    </div>
  );
}

function formatSignedMoney(value: number, format: (value: number) => string) {
  if (value > 0) return `+${format(value)}`;
  if (value < 0) return `−${format(Math.abs(value))}`;
  return format(0);
}

function signedPercent(value: number) {
  if (value > 0) return `+${value.toFixed(2)}%`;
  if (value < 0) return `−${Math.abs(value).toFixed(2)}%`;
  return '0.00%';
}
