import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  Beaker,
  CheckCircle2,
  Clock3,
  Minus,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';

import type {
  PullbackMarketDirection,
  PullbackBlockedReasonSummary,
  PullbackResearchResponse,
  PullbackTestDecision,
  PullbackTestMetrics,
  PullbackTestReason,
  PullbackTestResult,
} from '@/contracts/strategy-research';

interface StrategyTestPanelProps {
  snapshot: PullbackResearchResponse | null;
  loading: boolean;
  pending: boolean;
  error: string | null;
  onToggle: (enabled: boolean) => Promise<void>;
  onRetry: () => Promise<void>;
}

export function StrategyTestPanel({
  snapshot,
  loading,
  pending,
  error,
  onToggle,
  onRetry,
}: StrategyTestPanelProps) {
  if (loading && !snapshot) return <StrategyTestSkeleton />;
  if (!snapshot) {
    return (
      <section className="panel p-5" aria-labelledby="strategy-test-heading">
        <PanelHeading />
        <div className="mt-4 rounded-xl border border-negative/35 bg-negative/8 p-4" role="alert">
          <p className="flex items-start gap-2 text-sm leading-6 text-ink">
            <AlertCircle aria-hidden="true" className="mt-1 size-4 shrink-0 text-negative" />
            {error ?? 'Strategy test could not load. Real trading was not changed. Try again.'}
          </p>
          <button
            type="button"
            onClick={() => void onRetry()}
            className="mt-3 flex min-h-11 items-center gap-2 rounded-lg border border-negative/35 px-4 text-sm font-semibold transition-colors duration-200 hover:bg-negative/10"
          >
            <RefreshCw aria-hidden="true" className="size-4" /> Try again
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="panel overflow-hidden" aria-labelledby="strategy-test-heading">
      <div className="flex flex-col gap-4 border-b border-line p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
        <PanelHeading />
        <label className="flex min-h-11 shrink-0 items-center justify-between gap-3 rounded-xl border border-line bg-app-bg px-3 sm:min-w-44">
          <span>
            <span className="block text-xs font-semibold">Strategy test</span>
            <span className="block text-[0.68rem] text-ink-faint">{snapshot.enabled ? 'On' : 'Off'}</span>
          </span>
          <input
            type="checkbox"
            checked={snapshot.enabled}
            disabled={pending}
            onChange={(event) => void onToggle(event.target.checked)}
            className="peer sr-only"
          />
          <span
            aria-hidden="true"
            className="relative h-6 w-11 rounded-full bg-line-strong transition-colors duration-200 after:absolute after:left-1 after:top-1 after:size-4 after:rounded-full after:bg-ink after:transition-transform after:duration-200 peer-checked:bg-brand peer-checked:after:translate-x-5 peer-checked:after:bg-app-bg peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand peer-disabled:opacity-50"
          />
        </label>
      </div>

      <div className="space-y-5 p-4 sm:p-5">
        <div className="rounded-xl border border-info/35 bg-info/8 p-4">
          <p className="flex items-start gap-2 text-sm font-semibold text-ink">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-info" />
            Observation only — this test cannot buy or sell.
          </p>
          <p className="mt-2 text-sm leading-6 text-ink-muted">
            Checks overall direction each hour and looks for price dips every 15 minutes.
            Results include an estimated {(snapshot.costBps / 100).toFixed(2)}% buying-and-selling cost.
          </p>
        </div>

        {(error || snapshot.lastError) && (
          <div className="flex flex-col gap-3 rounded-xl border border-warning/35 bg-warning/8 p-4 text-sm sm:flex-row sm:items-center sm:justify-between" role="status">
            <span className="flex items-start gap-2 leading-6">
              <AlertCircle aria-hidden="true" className="mt-1 size-4 shrink-0 text-warning" />
              {error ?? snapshot.lastError}
            </span>
            <button type="button" onClick={() => void onRetry()} className="flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-warning/35 px-3 text-xs font-semibold hover:bg-warning/10">
              <RefreshCw aria-hidden="true" className="size-3.5" /> Check again
            </button>
          </div>
        )}

        <div className="grid gap-3 lg:grid-cols-2" aria-label="Strategy test versions">
          <VersionCard
            title="Basic check"
            description="Waits for a large dip, then checks that price has started recovering."
            metrics={snapshot.variants.basic}
          />
          <VersionCard
            title="Extra activity check"
            description="Uses the same check and also asks whether enough buying and selling is happening."
            metrics={snapshot.variants.activity}
          />
        </div>

        <div className="grid gap-5 border-t border-line pt-5 xl:grid-cols-2">
          <RecentTests tests={snapshot.recentTests} />
          <LatestChecks decisions={snapshot.latestDecisions} summaries={snapshot.blockedReasonSummaries} />
        </div>

        <details className="border-t border-line pt-4">
          <summary className="flex min-h-11 items-center gap-2 text-sm font-semibold text-ink-muted transition-colors duration-200 hover:text-ink">
            <Beaker aria-hidden="true" className="size-4" /> How this works
          </summary>
          <div className="mt-3 max-w-4xl space-y-2 text-sm leading-6 text-ink-muted">
            <p>Technical detail: one-hour EMA20 and EMA50 show direction. ADX checks whether direction is strong.</p>
            <p>On 15-minute data, RSI(2) marks a fast dip. A later close above the previous high confirms recovery. These checks use completed candles only.</p>
            <p>Human review needs 30 days, 100 finished tests, and at least five coins with 10 tests each. Overall average and typical coin result must both be above zero.</p>
            <p>Enough test results means human review is allowed. It never means the strategy is safe, guaranteed, or automatically approved for real money.</p>
          </div>
        </details>

        <p className="flex items-center gap-2 text-xs leading-5 text-ink-faint">
          <Clock3 aria-hidden="true" className="size-3.5 shrink-0" />
          {snapshot.lastEvaluationAt
            ? `Last checked ${formatDate(snapshot.lastEvaluationAt)}.`
            : snapshot.enabled ? 'Waiting for first market check.' : 'Turn the strategy test On to collect results.'}
        </p>
      </div>
    </section>
  );
}

function PanelHeading() {
  return (
    <div className="flex items-start gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-info/10 text-info" aria-hidden="true">
        <Beaker className="size-4.5" strokeWidth={1.8} />
      </span>
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="strategy-test-heading" className="text-base font-semibold">Price-dip strategy test</h2>
          <span className="rounded-full border border-info/35 bg-info/8 px-2 py-1 text-[0.65rem] font-bold uppercase tracking-[0.12em] text-info">
            Observation only
          </span>
        </div>
        <p className="mt-1 text-sm leading-6 text-ink-muted">See what this added strategy might have done before considering real money.</p>
      </div>
    </div>
  );
}

function VersionCard({ title, description, metrics }: { title: string; description: string; metrics: PullbackTestMetrics }) {
  const tone = metrics.averageNetReturnPercent > 0 ? 'positive' : metrics.averageNetReturnPercent < 0 ? 'negative' : 'neutral';
  const ResultIcon = tone === 'positive' ? ArrowUpRight : tone === 'negative' ? ArrowDownRight : Minus;
  const resultWord = metrics.finishedTests === 0 ? 'No finished tests yet' : tone === 'positive' ? 'Profit average' : tone === 'negative' ? 'Loss average' : 'No average change';
  return (
    <article className="rounded-xl border border-line bg-app-bg p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">{title}</h3>
          <p className="mt-1 text-xs leading-5 text-ink-faint">{description}</p>
        </div>
        {metrics.enoughResultsForReview && <CheckCircle2 aria-label="Enough results for human review" className="size-5 shrink-0 text-positive" />}
      </div>
      <div className={`mt-4 flex items-center gap-3 ${toneText(tone)}`} role="status" aria-label={`${title}: ${resultWord}`}>
        <span className={`grid size-9 place-items-center rounded-lg ${toneSurface(tone)}`}><ResultIcon aria-hidden="true" className="size-4" /></span>
        <div>
          <p className="text-xs font-semibold text-ink-muted">{resultWord}</p>
          <p className="numbers mt-0.5 font-mono text-xl font-bold">{signedPercent(metrics.averageNetReturnPercent)}</p>
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
        <Metric label="Finished test trades" value={String(metrics.finishedTests)} />
        <Metric label="How often tests made money" value={`${metrics.profitablePercent.toFixed(1)}%`} />
        <Metric label="Worst finished result" value={signedPercent(metrics.worstNetReturnPercent)} />
        <Metric label="Tests still being watched" value={String(metrics.openTests)} />
        <Metric label="Average best point" value={signedPercent(metrics.averageBestPointPercent)} />
        <Metric label="Average worst point" value={signedPercent(metrics.averageWorstPointPercent)} />
      </dl>
      <div className="mt-4 space-y-3 border-t border-line pt-4">
        <Progress label="Days observed" value={Math.min(30, metrics.observedDays)} maximum={30} display={`${Math.min(30, metrics.observedDays).toFixed(1)} / 30`} />
        <Progress label="Finished test trades" value={Math.min(100, metrics.finishedTests)} maximum={100} display={`${Math.min(100, metrics.finishedTests)} / 100`} />
        <p className="text-xs leading-5 text-ink-faint">Coins with at least 10 finished tests: {metrics.qualifyingCoins} / 5</p>
        <p className={`text-xs font-semibold ${metrics.enoughResultsForReview ? 'text-positive' : 'text-ink-muted'}`}>
          {metrics.enoughResultsForReview ? 'Enough results for human review — not approved for real money.' : 'More results are needed before human review.'}
        </p>
      </div>
    </article>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div><dt className="leading-5 text-ink-faint">{label}</dt><dd className="numbers mt-1 font-mono font-semibold text-ink">{value}</dd></div>;
}

function Progress({ label, value, maximum, display }: { label: string; value: number; maximum: number; display: string }) {
  return (
    <div>
      <div className="flex items-center justify-between gap-3 text-xs"><span className="text-ink-muted">{label}</span><span className="numbers font-mono text-ink">{display}</span></div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-soft" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={maximum} aria-valuenow={Number(value.toFixed(1))}>
        <div className="h-full rounded-full bg-info transition-transform duration-200 motion-reduce:transition-none" style={{ transform: `scaleX(${maximum ? value / maximum : 0})`, transformOrigin: 'left' }} />
      </div>
    </div>
  );
}

function RecentTests({ tests }: { tests: PullbackTestResult[] }) {
  return (
    <section aria-labelledby="recent-tests-heading">
      <h3 id="recent-tests-heading" className="text-sm font-semibold">Recent test buys</h3>
      <p className="mt-1 text-xs leading-5 text-ink-faint">Recorded examples only. No real order was sent.</p>
      {tests.length ? (
        <ul className="mt-3 space-y-2">
          {tests.slice(0, 6).map((test) => {
            const result = test.status === 'open' || test.netReturnPercent === null
              ? 'Still being watched'
              : test.netReturnPercent > 0 ? `Profit ${signedPercent(test.netReturnPercent)}` : test.netReturnPercent < 0 ? `Loss ${signedPercent(test.netReturnPercent)}` : 'No change';
            return (
              <li key={test.id} className="flex flex-col gap-1 rounded-lg border border-line bg-app-bg px-3 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between">
                <span className="font-semibold text-ink">{coinName(test.symbol)} · {variantName(test.variant)}</span>
                <span className={test.status === 'open' ? 'text-info' : (test.netReturnPercent ?? 0) > 0 ? 'text-positive' : (test.netReturnPercent ?? 0) < 0 ? 'text-negative' : 'text-ink-muted'}>{result}</span>
              </li>
            );
          })}
        </ul>
      ) : <p className="mt-3 rounded-lg bg-app-bg p-3 text-xs leading-5 text-ink-muted">No test buys yet. This is normal until all checks line up.</p>}
    </section>
  );
}

function LatestChecks({ decisions, summaries }: { decisions: PullbackTestDecision[]; summaries: PullbackBlockedReasonSummary[] }) {
  const topReason = summaries[0];
  return (
    <section aria-labelledby="latest-checks-heading">
      <h3 id="latest-checks-heading" className="text-sm font-semibold">Why it did or did not test a buy</h3>
      <p className="mt-1 text-xs leading-5 text-ink-faint">Latest explanation for each watched coin and test version.</p>
      {topReason && (
        <p className="mt-2 text-xs leading-5 text-ink-muted">
          Most common reason now: {reasonText(topReason.reason)} ({topReason.count} check{topReason.count === 1 ? '' : 's'})
        </p>
      )}
      {decisions.length ? (
        <ul className="mt-3 space-y-2">
          {decisions.slice(0, 6).map((decision) => (
            <li key={`${decision.symbol}-${decision.variant}`} className="rounded-lg border border-line bg-app-bg px-3 py-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-ink">{coinName(decision.symbol)} · {variantName(decision.variant)}</span>
                <span className="text-ink-faint">{directionName(decision.direction)}</span>
              </div>
              <p className="mt-1 leading-5 text-ink-muted">{reasonText(decision.reason)}</p>
            </li>
          ))}
        </ul>
      ) : <p className="mt-3 rounded-lg bg-app-bg p-3 text-xs leading-5 text-ink-muted">Waiting for first market check.</p>}
    </section>
  );
}

function StrategyTestSkeleton() {
  return <div className="panel h-96 animate-pulse bg-surface-soft motion-reduce:animate-none" aria-label="Loading strategy test" />;
}

const reasonText = (reason: PullbackTestReason) => ({
  possible_test_buy: 'All checks passed. A test buy was recorded.',
  market_falling: 'Market is falling too strongly.',
  dip_not_large_enough: 'Price has not fallen enough to count as a dip.',
  recovery_not_started: 'Price has not started recovering.',
  activity_too_low: 'Not enough trading activity.',
  opportunity_expired: 'The opportunity expired.',
  test_still_open: 'A previous test is still being watched.',
  not_enough_history: 'Not enough past price information yet.',
  data_unavailable: 'Could not check this coin yet. The app will try again.',
  observation_resumed: 'App resumed after this chance began, so it was skipped to keep results fair.',
})[reason];

const directionName = (direction: PullbackMarketDirection) => ({
  up: 'Mostly going up',
  sideways: 'Moving sideways',
  down: 'Mostly going down',
  unknown: 'Direction not ready',
})[direction];

const variantName = (variant: PullbackTestResult['variant']) => variant === 'basic' ? 'Basic check' : 'Extra activity check';
const coinName = (symbol: string) => symbol.endsWith('USDT') ? symbol.slice(0, -4) : symbol;
const signedPercent = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(2)}%`;
const toneText = (tone: 'positive' | 'negative' | 'neutral') => tone === 'positive' ? 'text-positive' : tone === 'negative' ? 'text-negative' : 'text-ink';
const toneSurface = (tone: 'positive' | 'negative' | 'neutral') => tone === 'positive' ? 'bg-positive/12' : tone === 'negative' ? 'bg-negative/12' : 'bg-surface-soft';
const formatDate = (value: string) => new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
