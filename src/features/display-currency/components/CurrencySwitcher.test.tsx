// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DISPLAY_CURRENCY_STORAGE } from '../display-currency';
import { CurrencySwitcher } from './CurrencySwitcher';

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ rates: { USDT: 1, USD: 1, PHP: 58.25 } })),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('CurrencySwitcher', () => {
  it('synchronizes Display Currency across React islands and persists preference', async () => {
    render(
      <>
        <CurrencySwitcher />
        <CurrencySwitcher />
      </>,
    );
    const selectors = screen.getAllByRole('combobox', { name: 'Display currency' }) as HTMLSelectElement[];

    fireEvent.change(selectors[0], { target: { value: 'PHP' } });

    await waitFor(() => expect(selectors.every((selector) => selector.value === 'PHP')).toBe(true));
    expect(localStorage.getItem(DISPLAY_CURRENCY_STORAGE)).toBe('PHP');
  });

  it('restores a valid saved Display Currency', async () => {
    localStorage.setItem(DISPLAY_CURRENCY_STORAGE, 'USD');

    render(<CurrencySwitcher />);

    await waitFor(() =>
      expect((screen.getByRole('combobox', { name: 'Display currency' }) as HTMLSelectElement).value).toBe('USD'),
    );
  });
});
