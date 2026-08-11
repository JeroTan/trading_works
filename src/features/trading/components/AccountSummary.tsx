import { AlertCircle, ArrowDownRight, ArrowUpRight, CircleDollarSign, Landmark, Minus, WalletCards } from 'lucide-react';

import type { AccountObservation } from '../types';

interface AccountSummaryProps {
  account: AccountObservation;
  formatDisplay: (value: number) => string;
  managedPositionValueUsdt: number;
  sessionPnl: number;
  returnPercent: number;
  startedAt: string | null;
}

export function AccountSummary({
  account,
  formatDisplay,
  managedPositionValueUsdt,
  sessionPnl,
  returnPercent,
  startedAt,
}: AccountSummaryProps) {
  if (account.status === 'unavailable') {
    return (
      <section className="panel border-negative/35 p-4" role="alert" aria-labelledby="account-unavailable-heading">
        <div className="flex items-start gap-3">
          <AlertCircle aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-negative" strokeWidth={1.8} />
          <div>
            <h2 id="account-unavailable-heading" className="text-sm font-semibold">Real Binance money could not be loaded</h2>
            <p className="mt-1 text-sm leading-6 text-ink-muted">{account.error}</p>
            <p className="mt-1 text-xs leading-5 text-ink-faint">Check Binance API key and allowed IP address. Real trading was not changed. App retries automatically.</p>
          </div>
        </div>
      </section>
    );
  }

  const revenueDirection = sessionPnl > 0 ? 'positive' : sessionPnl < 0 ? 'negative' : 'neutral';
  const RevenueIcon = revenueDirection === 'positive' ? ArrowUpRight : revenueDirection === 'negative' ? ArrowDownRight : Minus;
  const portfolioValueUsdt = account.totalUsdt + managedPositionValueUsdt;

  return (
    <section className="grid grid-cols-2 gap-2 lg:grid-cols-4" aria-label="Your real Binance money">
      <AccountCard
        label="Your money now"
        value={formatDisplay(portfolioValueUsdt)}
        detail={`Cash ${formatDisplay(account.totalUsdt)} · Coins held ${formatDisplay(managedPositionValueUsdt)}`}
        icon={CircleDollarSign}
      />
      <AccountCard
        label="Money ready to trade"
        value={formatUsdt(account.spotAvailableUsdt)}
        detail={`${formatUsdt(account.spotUsdt)} total in trading wallet`}
        icon={Landmark}
      />
      <AccountCard label="Money outside trading wallet" value={formatUsdt(account.fundingUsdt)} detail="Cannot be used for automatic buys" icon={WalletCards} />
      <AccountCard
        label="Profit or loss since start"
        value={formatSignedMoney(sessionPnl, formatDisplay)}
        detail={formatRevenueDetail(returnPercent, startedAt)}
        icon={RevenueIcon}
        tone={revenueDirection}
        live
      />
    </section>
  );
}

interface AccountCardProps {
  label: string;
  value: string;
  detail: string;
  icon: typeof CircleDollarSign;
  tone?: 'positive' | 'negative' | 'neutral';
  live?: boolean;
}

function AccountCard({ label, value, detail, icon: Icon, tone, live }: AccountCardProps) {
  return (
    <article className="panel min-w-0 p-3 sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[0.68rem] font-semibold uppercase leading-4 tracking-[0.12em] text-ink-faint">{label}</p>
        <Icon aria-hidden="true" className="size-4 shrink-0 text-ink-faint" strokeWidth={1.7} />
      </div>
      <p aria-live={live ? 'polite' : undefined} className={`mt-2 truncate font-mono text-base font-semibold numbers sm:text-lg ${tone === 'positive' ? 'text-positive' : tone === 'negative' ? 'text-negative' : 'text-ink'}`}>
        {value}
      </p>
      <p className="mt-1 text-xs leading-5 text-ink-faint">{detail}</p>
    </article>
  );
}

function formatUsdt(value: number) {
  return `${value.toLocaleString('en-US', { minimumFractionDigits: 8, maximumFractionDigits: 8 })} USDT`;
}

function formatSignedMoney(value: number, formatDisplay: (value: number) => string) {
  if (value > 0) return `+${formatDisplay(value)}`;
  if (value < 0) return `−${formatDisplay(Math.abs(value))}`;
  return formatDisplay(0);
}

function formatRevenueDetail(returnPercent: number, startedAt: string | null) {
  if (!startedAt) return 'Tracking starts with automatic trading';
  if (returnPercent > 0) return `Profit: up +${returnPercent.toFixed(2)}% since start`;
  if (returnPercent < 0) return `Loss: down −${Math.abs(returnPercent).toFixed(2)}% since start`;
  return 'No change since start';
}
