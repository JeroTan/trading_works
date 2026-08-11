import type { PullbackResearchResponse } from '@/contracts/strategy-research';

export const strategyResearchApi = {
  pullback: () => request<PullbackResearchResponse>('/api/strategy-research/pullback'),
  setPullbackEnabled: (enabled: boolean) => request<PullbackResearchResponse>('/api/strategy-research/pullback', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled }),
  }),
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  const payload = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error ?? `Request failed (${response.status}).`);
  return payload;
}
