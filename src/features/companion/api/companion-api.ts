import type { CompanionAnswer, CompanionMessage, CompanionStatus } from '../types';

export const companionApi = {
  status: () => request<CompanionStatus>('/api/companion/status'),
  ask: (message: string, history: CompanionMessage[]) =>
    request<CompanionAnswer>('/api/companion/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message,
        history: history.slice(-10).map(({ role, content }) => ({ role, content })),
      }),
    }),
  resolveProposal: (id: string, action: 'confirm' | 'cancel') =>
    request<import('../types').ManualTradeProposal>(`/api/companion/trade-proposals/${encodeURIComponent(id)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    }),
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  const payload = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error ?? `Request failed (${response.status}).`);
  return payload;
}
