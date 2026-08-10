import { AlertCircle, CircleDollarSign, Landmark, ShieldCheck, WalletCards } from 'lucide-react';

import type { AccountObservation } from '../types';

interface AccountSummaryProps {
  account: AccountObservation;
  formatDisplay: (value: number) => string;
}

export function AccountSummary({ account, formatDisplay }: AccountSummaryProps) {
  if (account.status === 'unavailable') {
    return (
      <section className="panel border-negative/35 p-4" role="alert" aria-labelledby="account-unavailable-heading">
        <div className="flex items-start gap-3">
          <AlertCircle aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-negative" strokeWidth={1.8} />
          <div>
            <h2 id="account-unavailable-heading" className="text-sm font-semibold">Real Binance balance unavailable</h2>
            <p className="mt-1 text-sm leading-6 text-ink-muted">{account.error}</p>
            <p className="mt-1 text-xs leading-5 text-ink-faint">Check production API credentials and trusted IP. App retries automatically.</p>
          </div>
        </div>
      </section>
    );
  }

  const safe = account.safeguards.ipRestricted &&
    !account.safeguards.withdrawalsEnabled &&
    !account.safeguards.transfersEnabled;

  return (
    <section className="grid grid-cols-2 gap-2 lg:grid-cols-4" aria-label="Real Binance account summary">
      <AccountCard
        label="Observed USDT total"
        value={formatDisplay(account.totalUsdt)}
        detail={formatUsdt(account.totalUsdt)}
        icon={CircleDollarSign}
      />
      <AccountCard label="Spot wallet" value={formatUsdt(account.spotUsdt)} detail="Free + locked USDT" icon={Landmark} />
      <AccountCard label="Funding wallet" value={formatUsdt(account.fundingUsdt)} detail="Not available to Spot orders" icon={WalletCards} />
      <AccountCard
        label="App mainnet mode"
        value={safe ? 'Read only' : 'Review access'}
        detail={safe ? 'Withdrawals off' : 'Check IP, withdrawals, and transfers'}
        icon={ShieldCheck}
        tone={safe ? 'positive' : 'negative'}
      />
    </section>
  );
}

interface AccountCardProps {
  label: string;
  value: string;
  detail: string;
  icon: typeof CircleDollarSign;
  tone?: 'positive' | 'negative';
}

function AccountCard({ label, value, detail, icon: Icon, tone }: AccountCardProps) {
  return (
    <article className="panel min-w-0 p-3 sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-ink-faint">{label}</p>
        <Icon aria-hidden="true" className="size-4 shrink-0 text-ink-faint" strokeWidth={1.7} />
      </div>
      <p className={`mt-2 truncate font-mono text-base font-semibold numbers sm:text-lg ${tone === 'positive' ? 'text-positive' : tone === 'negative' ? 'text-negative' : 'text-ink'}`}>
        {value}
      </p>
      <p className="mt-1 truncate text-xs text-ink-faint">{detail}</p>
    </article>
  );
}

function formatUsdt(value: number) {
  return `${value.toLocaleString('en-US', { minimumFractionDigits: 8, maximumFractionDigits: 8 })} USDT`;
}
