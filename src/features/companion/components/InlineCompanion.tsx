import { LoaderCircle, Send } from 'lucide-react';
import { useState } from 'react';

import { companionApi } from '../api/companion-api';
import type { CompanionMessage, ManualTradeProposal } from '../types';
import { TradeProposalCard } from './TradeProposalCard';

export function InlineCompanion({ initialAnswer }: { initialAnswer: string }) {
  const [input, setInput] = useState('');
  const [answer, setAnswer] = useState(initialAnswer);
  const [history, setHistory] = useState<CompanionMessage[]>([]);
  const [proposal, setProposal] = useState<ManualTradeProposal | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ask = async () => {
    const message = input.trim();
    if (!message || pending) return;
    setPending(true);
    setError(null);
    try {
      const result = await companionApi.ask(message, history);
      setAnswer(result.content);
      setProposal(result.tradeProposal ?? null);
      const createdAt = new Date().toISOString();
      const exchange: CompanionMessage[] = [
        { id: crypto.randomUUID(), role: 'user', content: message, createdAt },
        { id: crypto.randomUUID(), role: 'assistant', content: result.content, source: result.source, createdAt: result.createdAt },
      ];
      setHistory((current) => [...current, ...exchange].slice(-10));
      setInput('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'AI companion could not answer.');
    } finally {
      setPending(false);
    }
  };

  const resolve = async (action: 'confirm' | 'cancel') => {
    if (!proposal || pending) return;
    setPending(true);
    try {
      setProposal(await companionApi.resolveProposal(proposal.id, action));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Proposal could not be updated.');
    } finally {
      setPending(false);
    }
  };

  return (
    <div>
      <p className="text-sm leading-6 text-ink" aria-live="polite">{answer}</p>
      {proposal && <TradeProposalCard proposal={proposal} pending={pending} onResolve={(action) => void resolve(action)} />}
      {error && <p className="mt-3 text-xs leading-5 text-negative" role="alert">{error}</p>}
      <form className="mt-4 flex items-end gap-2" onSubmit={(event) => { event.preventDefault(); void ask(); }}>
        <label className="min-w-0 flex-1">
          <span className="sr-only">Ask AI companion</span>
          <textarea value={input} onChange={(event) => setInput(event.target.value)} rows={2} maxLength={1000} placeholder="Ask, or say “buy all USDT into BTC”…" className="min-h-14 w-full resize-none rounded-xl border border-line bg-app-bg px-3 py-2 text-sm text-ink outline-none placeholder:text-ink-faint focus:border-brand" />
        </label>
        <button type="submit" disabled={pending || !input.trim()} aria-label="Send to AI companion" className="grid size-12 shrink-0 place-items-center rounded-xl bg-brand text-app-bg disabled:opacity-45">
          {pending ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" /> : <Send aria-hidden="true" className="size-4" />}
        </button>
      </form>
      <p className="mt-2 text-[0.68rem] leading-4 text-ink-faint">AI prepares drafts only. No Binance order is connected in this phase.</p>
    </div>
  );
}
