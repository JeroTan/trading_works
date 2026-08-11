import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  CircleDollarSign,
  Clock3,
  Minus,
  ShieldAlert,
  WalletCards,
} from 'lucide-react';

import type { TradingSnapshot } from '@/features/trading/types';

interface SessionPerformanceProps {
  snapshot: TradingSnapshot;
  formatDisplay: (value: number) => string;
}

type PerformanceTone = 'positive' | 'negative' | 'neutral';

export function SessionPerformance({ snapshot, formatDisplay }: SessionPerformanceProps) {
  const sessionPnl = normalized(snapshot.equity - snapshot.startingEquity);
  const unrealizedPnl = normalized(snapshot.positions.reduce((total, position) => total + position.unrealizedPnl, 0));
  const tone = toneOf(sessionPnl);
  const lossBudget = snapshot.startedAt ? snapshot.startingEquity * snapshot.configuration.lossLimitPercent / 100 : 0;
  const lossUsed = Math.max(0, -sessionPnl);
  const lossUsedPercent = lossBudget > 0 ? Math.min(100, lossUsed / lossBudget * 100) : 0;
  const remainingLossBudget = Math.max(0, lossBudget - lossUsed);
  const resultLabel = snapshot.startedAt
    ? tone === 'positive' ? 'Profit since start' : tone === 'negative' ? 'Loss since start' : 'No change since start'
    : 'No result yet';
  const directionLabel = snapshot.startedAt
    ? tone === 'positive' ? 'Profit: up since start' : tone === 'negative' ? 'Loss: down since start' : 'No change since start'
    : 'Start automatic trading to begin tracking.';
  const ResultIcon = tone === 'positive' ? ArrowUpRight : tone === 'negative' ? ArrowDownRight : Minus;

  return (
    <div className="space-y-3">
      <header className="panel flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-ink-faint">Results</p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">Profit or loss since start</h1>
          <p className="mt-1 text-sm leading-6 text-ink-muted">Compares your money now with the amount you had when automatic trading started.</p>
        </div>
        <SessionState snapshot={snapshot} />
      </header>

      <section className={`panel overflow-hidden border ${toneBorder(tone)}`} aria-labelledby="session-result-heading">
        <div className="grid gap-0 lg:grid-cols-[minmax(0,1.35fr)_minmax(18rem,0.65fr)]">
          <div className={`p-5 sm:p-7 ${toneSurface(tone)}`}>
            <div
              role="status"
              aria-live="polite"
              aria-label={resultLabel}
              className={toneText(tone)}
            >
              <p id="session-result-heading" className="flex items-center gap-2 text-sm font-semibold text-ink">
                <span className={`grid size-8 place-items-center rounded-lg ${toneIconSurface(tone)}`}>
                  <ResultIcon aria-hidden="true" className="size-4" strokeWidth={2} />
                </span>
                {resultLabel}
              </p>
              <p className="numbers mt-5 font-mono text-3xl font-bold tracking-tight sm:text-5xl">
                {formatSignedAmount(sessionPnl, formatDisplay)}
              </p>
              <p className="numbers mt-2 font-mono text-base font-semibold sm:text-lg">
                {formatSignedPercent(snapshot.returnPercent)}
              </p>
            </div>
            <p className="mt-4 flex items-center gap-2 text-sm font-medium text-ink">
              <ResultIcon aria-hidden="true" className={`size-4 ${toneText(tone)}`} strokeWidth={2} />
              {directionLabel}
            </p>
          </div>

          <div className="border-t border-line p-5 lg:border-l lg:border-t-0">
            <div className="flex items-start gap-3">
              <Clock3 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-ink-faint" strokeWidth={1.8} />
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.1em] text-ink-faint">Tracking started</p>
                {snapshot.startedAt ? (
                  <time dateTime={snapshot.startedAt} className="mt-1 block text-sm font-semibold text-ink">
                    Since {formatStartedAt(snapshot.startedAt)}
                  </time>
                ) : (
                  <p className="mt-1 text-sm font-semibold text-ink">Not started</p>
                )}
              </div>
            </div>
            <div className="mt-5 border-t border-line pt-5">
              <div className="flex items-center justify-between gap-4 text-xs">
                <span className="font-semibold text-ink-muted">Stop-after-losing limit used</span>
                <span className="numbers font-mono font-semibold text-ink">{lossUsedPercent.toFixed(2)}%</span>
              </div>
              <div
                className="mt-2 h-2 overflow-hidden rounded-full bg-app-bg"
                role="progressbar"
                aria-label="Stop-after-losing limit used"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Number(lossUsedPercent.toFixed(2))}
              >
                <div className="h-full rounded-full bg-negative transition-transform duration-200 motion-reduce:transition-none" style={{ transform: `scaleX(${lossUsedPercent / 100})`, transformOrigin: 'left' }} />
              </div>
              <p className="mt-2 text-xs leading-5 text-ink-faint">
                {snapshot.startedAt
                  ? `${formatDisplay(remainingLossBudget)} remains before trading stops at a ${snapshot.configuration.lossLimitPercent}% loss.`
                  : 'This safety limit begins when automatic trading starts.'}
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-2 lg:grid-cols-4" aria-label="Profit and loss breakdown">
        <MetricCard label="Money at start" value={formatDisplay(snapshot.startingEquity)} detail="Starting amount" icon={WalletCards} />
        <MetricCard label="Your money now" value={formatDisplay(snapshot.equity)} detail="Cash plus coins still held" icon={CircleDollarSign} />
        <MetricCard label="Finished-trade profit or loss" value={formatSignedAmount(snapshot.realizedPnl, formatDisplay)} detail="From coins already sold" icon={Activity} tone={toneOf(snapshot.realizedPnl)} />
        <MetricCard label="Held-coin profit or loss" value={formatSignedAmount(unrealizedPnl, formatDisplay)} detail={`${snapshot.positions.length} coin${snapshot.positions.length === 1 ? '' : 's'} still held`} icon={ArrowUpRight} tone={toneOf(unrealizedPnl)} />
      </section>

      <section className="panel p-4 sm:p-5" aria-labelledby="calculation-heading">
        <div className="flex items-start gap-3">
          <ShieldAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-ink-faint" strokeWidth={1.7} />
          <div>
            <h2 id="calculation-heading" className="text-sm font-semibold">How this number is calculated</h2>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-ink-muted">
              Your money now minus your money at the start. This includes coins already sold and the latest value of coins still held. Money added later is not counted as trading profit.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

function SessionState({ snapshot }: { snapshot: TradingSnapshot }) {
  const label = snapshot.status === 'running'
    ? 'Automatic trading is on'
    : snapshot.status === 'halted'
      ? 'Trading stopped by a safety limit'
      : snapshot.startedAt ? 'Automatic trading is off' : 'Waiting for first start';
  const dot = snapshot.status === 'running' ? 'bg-positive' : snapshot.status === 'halted' ? 'bg-negative' : 'bg-ink-faint';
  return (
    <p className="flex min-h-10 shrink-0 items-center gap-2 self-start rounded-xl border border-line bg-app-bg px-3 text-xs font-semibold text-ink-muted sm:self-auto">
      <span aria-hidden="true" className={`size-2 rounded-full ${dot}`} />
      {label}
    </p>
  );
}

interface MetricCardProps {
  label: string;
  value: string;
  detail: string;
  icon: typeof Activity;
  tone?: PerformanceTone;
}

function MetricCard({ label, value, detail, icon: Icon, tone = 'neutral' }: MetricCardProps) {
  return (
    <article className="panel min-w-0 p-3 sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[0.68rem] font-semibold uppercase leading-4 tracking-[0.12em] text-ink-faint">{label}</p>
        <Icon aria-hidden="true" className="size-4 shrink-0 text-ink-faint" strokeWidth={1.7} />
      </div>
      <p className={`numbers mt-2 truncate font-mono text-base font-semibold sm:text-lg ${toneText(tone)}`}>{value}</p>
      <p className="mt-1 text-xs leading-5 text-ink-faint">{detail}</p>
    </article>
  );
}

function toneOf(value: number): PerformanceTone {
  if (value > 0.004) return 'positive';
  if (value < -0.004) return 'negative';
  return 'neutral';
}

function normalized(value: number) {
  return Math.abs(value) < 0.00000001 ? 0 : value;
}

function formatSignedAmount(value: number, formatDisplay: (value: number) => string) {
  const tone = toneOf(value);
  if (tone === 'positive') return `+${formatDisplay(Math.abs(value))}`;
  if (tone === 'negative') return `−${formatDisplay(Math.abs(value))}`;
  return formatDisplay(0);
}

function formatSignedPercent(value: number) {
  const tone = toneOf(value);
  if (tone === 'positive') return `+${Math.abs(value).toFixed(2)}%`;
  if (tone === 'negative') return `−${Math.abs(value).toFixed(2)}%`;
  return '0.00%';
}

function formatStartedAt(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

const toneText = (tone: PerformanceTone) => tone === 'positive' ? 'text-positive' : tone === 'negative' ? 'text-negative' : 'text-ink';
const toneBorder = (tone: PerformanceTone) => tone === 'positive' ? 'border-positive/35' : tone === 'negative' ? 'border-negative/35' : 'border-line';
const toneSurface = (tone: PerformanceTone) => tone === 'positive' ? 'bg-positive/6' : tone === 'negative' ? 'bg-negative/6' : 'bg-surface';
const toneIconSurface = (tone: PerformanceTone) => tone === 'positive' ? 'bg-positive/12' : tone === 'negative' ? 'bg-negative/12' : 'bg-surface-soft';
