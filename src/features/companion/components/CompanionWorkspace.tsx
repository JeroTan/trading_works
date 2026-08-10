import { Bot, BrainCircuit, CircleCheck, Clock3, LoaderCircle, LockKeyhole, Send, Sparkles, Wrench } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { companionApi } from '../api/companion-api';
import { useCompanionStatus } from '../hooks/use-companion-status';
import type { CompanionMessage } from '../types';

const suggestions = [
  "Why isn't it trading?",
  'How much risk am I taking?',
  'What is moving right now?',
];

const welcomeMessage: CompanionMessage = {
  id: 'welcome',
  role: 'assistant',
  content: 'Ask about current session, market movement, guardrails, or payout setup. I can inspect read-only tools, but I cannot place trades or change settings.',
  source: 'local',
  createdAt: new Date(0).toISOString(),
};

export function CompanionWorkspace() {
  const { status, refresh } = useCompanionStatus();
  const [messages, setMessages] = useState<CompanionMessage[]>([welcomeMessage]);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), [messages, pending]);

  const send = async (text: string) => {
    const message = text.trim();
    if (!message || pending) return;
    const userMessage: CompanionMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: message,
      createdAt: new Date().toISOString(),
    };
    setMessages((current) => [...current, userMessage]);
    setInput('');
    setPending(true);
    setError(null);
    try {
      const answer = await companionApi.ask(message, messages.filter((item) => item.id !== 'welcome'));
      setMessages((current) => [
        ...current,
        { id: crypto.randomUUID(), role: 'assistant', ...answer },
      ]);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'AI companion request failed.');
    } finally {
      setPending(false);
    }
  };

  const submit = (event: { preventDefault(): void }) => {
    event.preventDefault();
    void send(input);
  };

  return (
    <div className="space-y-3">
      <section className="panel flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand" aria-hidden="true"><BrainCircuit className="size-5" strokeWidth={1.8} /></span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">Read-only agent</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">AI companion</h1>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-muted">Plain-language answers about what automation sees and why it acts—or waits.</p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-xl border border-line bg-app-bg px-4 py-3">
          <span className={`size-2.5 rounded-full ${status?.configured ? 'bg-positive' : 'bg-warning'}`} aria-hidden="true" />
          <div>
            <p className="text-xs font-semibold">{status?.configured ? 'Cloudflare AI ready' : 'Local answers active'}</p>
            <p className="mt-0.5 font-mono text-[0.68rem] text-ink-faint">{status?.model ?? '@cf/openai/gpt-oss-120b'}</p>
          </div>
        </div>
      </section>

      <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section className="panel flex min-h-[38rem] min-w-0 flex-col overflow-hidden" aria-labelledby="conversation-heading">
          <header className="border-b border-line px-4 py-3">
            <h2 id="conversation-heading" className="flex items-center gap-2 text-sm font-semibold"><Bot aria-hidden="true" className="size-4 text-brand" strokeWidth={1.8} />Conversation</h2>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto p-4" aria-live="polite">
            <div className="mx-auto max-w-3xl space-y-4">
              {messages.map((message) => (
                <article key={message.id} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-6 ${message.role === 'user' ? 'rounded-br-md bg-brand text-app-bg' : 'rounded-bl-md border border-line bg-surface-soft text-ink'}`}>
                    {message.role === 'assistant' && (
                      <span className="mb-1.5 flex items-center gap-1.5 text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-ink-faint">
                        <Sparkles aria-hidden="true" className="size-3" />
                        {message.source === 'cloudflare' ? 'Cloudflare AI' : 'Local companion'}
                      </span>
                    )}
                    <p className="whitespace-pre-wrap">{message.content}</p>
                  </div>
                </article>
              ))}
              {pending && (
                <div className="flex justify-start">
                  <div className="flex items-center gap-2 rounded-2xl rounded-bl-md border border-line bg-surface-soft px-4 py-3 text-sm text-ink-muted">
                    <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
                    Checking read-only tools…
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          </div>

          <div className="border-t border-line p-4">
            {error && <p className="mb-3 rounded-lg border border-negative/35 bg-negative/8 px-3 py-2 text-xs text-negative" role="alert">{error}</p>}
            <div className="mb-3 flex flex-wrap gap-2">
              {suggestions.map((suggestion) => (
                <button type="button" key={suggestion} disabled={pending} onClick={() => void send(suggestion)} className="min-h-9 rounded-full border border-line px-3 text-xs font-medium text-ink-muted transition-colors duration-200 hover:border-line-strong hover:text-ink disabled:opacity-50">{suggestion}</button>
              ))}
            </div>
            <form onSubmit={submit} className="flex items-end gap-2">
              <label className="min-w-0 flex-1">
                <span className="sr-only">Ask AI companion</span>
                <textarea
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault();
                      void send(input);
                    }
                  }}
                  rows={2}
                  maxLength={1000}
                  placeholder="Ask what is happening…"
                  className="min-h-14 w-full resize-none rounded-xl border border-line bg-app-bg px-3 py-2.5 text-base text-ink outline-none placeholder:text-ink-faint focus:border-brand"
                />
              </label>
              <button type="submit" disabled={pending || !input.trim()} className="grid size-14 shrink-0 place-items-center rounded-xl bg-brand text-app-bg transition-colors duration-200 hover:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-45" aria-label="Send message">
                <Send aria-hidden="true" className="size-4.5" strokeWidth={2} />
              </button>
            </form>
          </div>
        </section>

        <aside className="space-y-3">
          <section className="panel p-4" aria-labelledby="inspections-heading">
            <h2 id="inspections-heading" className="flex items-center gap-2 text-sm font-semibold"><Wrench aria-hidden="true" className="size-4 text-info" strokeWidth={1.8} />What Companion can inspect</h2>
            <ul className="mt-3 space-y-2">
              {(status?.inspections ?? ['Trading Session', 'Market watch', 'Risk glossary']).map((inspection) => (
                <li key={inspection} className="flex items-center gap-2 rounded-lg bg-app-bg px-3 py-2 text-xs text-ink-muted"><CircleCheck aria-hidden="true" className="size-3.5 text-positive" />{inspection}</li>
              ))}
            </ul>
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-line p-3 text-xs leading-5 text-ink-faint">
              <LockKeyhole aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />No action capabilities. Companion cannot trade, change settings, or move money.
            </div>
          </section>

          <section className="panel p-4" aria-labelledby="reviews-heading">
            <h2 id="reviews-heading" className="flex items-center gap-2 text-sm font-semibold"><Clock3 aria-hidden="true" className="size-4 text-warning" strokeWidth={1.8} />Proactive reviews</h2>
            <p className="mt-2 text-xs leading-5 text-ink-muted">Runs every {formatInterval(status?.reviewIntervalMs ?? 300_000)} while trading. On-demand questions run immediately.</p>
            {status?.latestInsights.length ? (
              <ol className="mt-3 space-y-3">
                {status.latestInsights.slice(0, 3).map((insight) => (
                  <li key={insight.id} className="border-l border-brand/50 pl-3 text-xs leading-5 text-ink-muted">
                    <p>{insight.content}</p>
                    <time dateTime={insight.createdAt} className="mt-1 block text-[0.68rem] text-ink-faint">{new Date(insight.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-3 rounded-lg bg-app-bg p-3 text-xs leading-5 text-ink-faint">No proactive insight yet. Reviews begin after a Trading Session starts and Cloudflare credentials exist.</p>
            )}
          </section>

          {!status?.configured && (
            <section className="rounded-xl border border-warning/35 bg-warning/8 p-4 text-xs leading-5 text-ink-muted">
              <p className="font-semibold text-warning">Cloudflare setup needed</p>
              <p className="mt-1">Add <code className="font-mono text-ink">CLOUDFLARE_ACCOUNT_ID</code> and <code className="font-mono text-ink">CLOUDFLARE_API_TOKEN</code> to <code className="font-mono text-ink">.env</code>, then restart Node.</p>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

const formatInterval = (milliseconds: number) => milliseconds >= 60_000 ? `${Math.round(milliseconds / 60_000)} min` : `${Math.round(milliseconds / 1_000)} sec`;
