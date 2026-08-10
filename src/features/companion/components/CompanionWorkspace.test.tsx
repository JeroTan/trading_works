// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CompanionWorkspace } from './CompanionWorkspace';

let lastQuestion: { message: string; history: unknown[] } | null;

beforeEach(() => {
  lastQuestion = null;
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
    configurable: true,
    value: vi.fn(),
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      if (path === '/api/companion/status') {
        return Response.json({
          configured: true,
          model: '@cf/openai/gpt-oss-120b',
          reviewIntervalMs: 300_000,
          inspections: ['Trading Session', 'Market watch', 'Risk glossary'],
          latestInsights: [],
        });
      }
      if (path === '/api/companion/messages' && init?.method === 'POST') {
        lastQuestion = JSON.parse(String(init.body));
        return Response.json({
          content: 'Risk remains bounded by current read-only settings. I cannot place orders.',
          source: 'cloudflare',
          createdAt: '2026-08-10T08:00:00.000Z',
        });
      }
      return Response.json({ error: 'Unexpected request.' }, { status: 500 });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('CompanionWorkspace', () => {
  it('asks Cloudflare AI through read-only Companion boundary', async () => {
    render(<CompanionWorkspace />);
    await screen.findByText('Cloudflare AI ready');

    fireEvent.click(screen.getByRole('button', { name: 'How much risk am I taking?' }));

    await screen.findByText(/Risk remains bounded/i);
    expect(screen.getAllByText('How much risk am I taking?').length).toBe(2);
    expect(screen.getAllByText('Cloudflare AI').length).toBeGreaterThan(0);
    expect(lastQuestion).toEqual({ message: 'How much risk am I taking?', history: [] });
  });

  it('does not submit blank questions', async () => {
    render(<CompanionWorkspace />);
    await screen.findByText('Cloudflare AI ready');
    const send = screen.getByRole('button', { name: 'Send message' }) as HTMLButtonElement;

    expect(send.disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText(/Ask what is happening/i), { target: { value: '   ' } });
    expect(send.disabled).toBe(true);
    await waitFor(() => expect(lastQuestion).toBeNull());
  });
});
