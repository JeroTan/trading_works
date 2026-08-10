import { AlertCircle, BriefcaseBusiness, CircleDollarSign, RefreshCw, TrendingUp, WalletCards } from 'lucide-react';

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
          <h1 className="mt-4 text-xl font-semibold">Trading runtime unavailable</h1>
          <p className="mt-2 text-sm leading-6 text-ink-muted">{workspace.error ?? 'Node server could not start the trading module.'}</p>
          <button type="button" onClick={() => void workspace.retry()} className="mt-5 min-h-11 rounded-xl bg-brand px-4 text-sm font-bold text-app-bg hover:bg-brand-strong">Retry</button>
        </div>
      </section>
    );
  }

  const snapshot = workspace.snapshot;
  const currentQuote = workspace.quotes.find((quote) => quote.symbol === workspace.selectedSymbol);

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
        <section className="grid grid-cols-2 gap-2 lg:grid-cols-4" aria-label="Session summary">
          <StatCard label="Portfolio equity" value={format(snapshot.equity)} detail="Session value" icon={CircleDollarSign} />
          <StatCard label="Session return" value={`${snapshot.returnPercent >= 0 ? '+' : ''}${snapshot.returnPercent.toFixed(2)}%`} tone={snapshot.returnPercent >= 0 ? 'positive' : 'negative'} icon={TrendingUp} />
          <StatCard label="Session cash" value={format(snapshot.cashBalance)} detail={snapshot.executionMode === 'paper' ? 'Simulated funds' : 'Testnet ledger'} icon={WalletCards} />
          <StatCard label="Open positions" value={String(snapshot.positions.length)} detail={`Max ${snapshot.configuration.maxOpenPositions}`} icon={BriefcaseBusiness} />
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
                  <h2 className="text-sm font-semibold">Open positions</h2>
                  {snapshot.positions.length ? (
                    <ul className="mt-3 space-y-2">
                      {snapshot.positions.map((position) => (
                        <li key={position.symbol} className="flex items-center justify-between gap-4 rounded-xl bg-app-bg p-3 text-sm">
                          <span><span className="font-semibold">{position.symbol.replace('USDT', '')}</span><span className="mt-0.5 block text-xs text-ink-faint">Entry {position.entryPrice.toLocaleString()}</span></span>
                          <span className={`font-mono text-xs ${position.unrealizedPnlPercent >= 0 ? 'text-positive' : 'text-negative'}`}>{position.unrealizedPnlPercent >= 0 ? '+' : ''}{position.unrealizedPnlPercent.toFixed(2)}%</span>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="mt-3 text-sm text-ink-muted">No open positions.</p>}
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
        Market data: Binance public Spot API. Currency conversion: daily reference rate. Trading can lose money; this app gives no investment advice.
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
        <p className="truncate text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-ink-faint">{label}</p>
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
