import { AlertCircle, RefreshCw, X } from 'lucide-react';

interface StatusToastProps {
  message: string;
  onRetry: () => void;
  onDismiss: () => void;
}

export function StatusToast({ message, onRetry, onDismiss }: StatusToastProps) {
  return (
    <aside
      role="status"
      aria-live="polite"
      className="fixed inset-x-3 bottom-3 z-50 ml-auto max-w-md rounded-xl border border-negative/35 bg-surface/95 p-3 shadow-2xl backdrop-blur sm:inset-x-auto sm:bottom-4 sm:right-4 sm:w-[24rem]"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-negative" />
        <p className="min-w-0 flex-1 text-sm leading-5 text-ink">{message}</p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss status"
          className="grid min-h-11 min-w-11 shrink-0 place-items-center rounded-lg text-ink-muted hover:bg-surface-soft hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
      <div className="mt-2 flex justify-end">
        <button
          type="button"
          onClick={onRetry}
          className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line-strong px-3 text-xs font-semibold text-ink hover:bg-surface-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
        >
          <RefreshCw aria-hidden="true" className="size-3.5" />
          Retry
        </button>
      </div>
    </aside>
  );
}
