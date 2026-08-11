import { ArrowRight, CircleAlert } from 'lucide-react';

import type { ManualTradeProposal } from '../types';

interface Props {
  proposal: ManualTradeProposal;
  pending: boolean;
  onResolve: (action: 'confirm' | 'cancel') => void;
}

export function TradeProposalCard({ proposal, pending, onResolve }: Props) {
  const amount = proposal.amount.kind === 'all'
    ? `All available ${proposal.fromAsset}`
    : `${proposal.amount.value} ${proposal.fromAsset}`;
  return (
    <section className="mt-3 rounded-xl border border-warning/40 bg-warning/8 p-3" aria-label="Trade proposal">
      <p className="text-[0.68rem] font-bold uppercase tracking-[0.12em] text-warning">Needs your approval</p>
      <div className="mt-2 flex items-center gap-2 text-sm font-semibold">
        <span>{proposal.fromAsset}</span><ArrowRight aria-hidden="true" className="size-4 text-ink-faint"/><span>{proposal.toAsset}</span>
      </div>
      <p className="mt-1 text-sm text-ink">{amount}</p>
      <p className="mt-2 flex gap-2 text-xs leading-5 text-ink-muted"><CircleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0"/>No Binance order will be sent in this tool-only phase. Accept saves approved draft for manual-trading feature.</p>
      {proposal.status === 'needs-confirmation' ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" disabled={pending} onClick={() => onResolve('cancel')} className="min-h-11 rounded-lg border border-line px-3 text-xs font-semibold text-ink-muted hover:bg-surface-soft disabled:opacity-50">Cancel proposal</button>
          <button type="button" disabled={pending} onClick={() => onResolve('confirm')} className="min-h-11 rounded-lg bg-brand px-3 text-xs font-bold text-app-bg hover:bg-brand-strong disabled:opacity-50">Accept proposal</button>
        </div>
      ) : (
        <p className="mt-3 text-xs font-semibold text-ink-muted" role="status">
          {proposal.status === 'confirmed' ? 'Approved draft saved. No order was placed.' : 'Proposal cancelled.'}
        </p>
      )}
    </section>
  );
}
