import { useEffect, useState } from 'react';

export type DisplayCurrency = 'USDT' | 'USD' | 'PHP';

export const DISPLAY_CURRENCY_EVENT = 'trading-works:display-currency';
export const DISPLAY_CURRENCY_STORAGE = 'trading-works.display-currency';
export const displayCurrencies: DisplayCurrency[] = ['USDT', 'USD', 'PHP'];

export function useDisplayCurrency() {
  const [currency, setCurrencyState] = useState<DisplayCurrency>('USDT');
  const [rates, setRates] = useState<Record<DisplayCurrency, number | null>>({ USDT: 1, USD: 1, PHP: null });

  useEffect(() => {
    const saved = localStorage.getItem(DISPLAY_CURRENCY_STORAGE);
    if (displayCurrencies.includes(saved as DisplayCurrency)) setCurrencyState(saved as DisplayCurrency);
    const onCurrency = (event: Event) => setCurrencyState((event as CustomEvent<DisplayCurrency>).detail);
    window.addEventListener(DISPLAY_CURRENCY_EVENT, onCurrency);
    void fetch('/api/currency/rates')
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error('Rates unavailable'))))
      .then((payload: { rates: Record<DisplayCurrency, number> }) => {
        if (!Number.isFinite(payload.rates.PHP) || payload.rates.PHP <= 0) throw new Error('Invalid PHP rate');
        setRates(payload.rates);
      })
      .catch(() => undefined);
    return () => window.removeEventListener(DISPLAY_CURRENCY_EVENT, onCurrency);
  }, []);

  const setCurrency = (next: DisplayCurrency) => {
    setCurrencyState(next);
    localStorage.setItem(DISPLAY_CURRENCY_STORAGE, next);
    window.dispatchEvent(new CustomEvent(DISPLAY_CURRENCY_EVENT, { detail: next }));
  };

  const format = (value: number, options: Intl.NumberFormatOptions = {}) => {
    if (currency === 'USDT') {
      return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2, ...options }).format(value)} USDT`;
    }
    const rate = rates[currency];
    if (rate === null) return `${currency} rate unavailable`;
    return new Intl.NumberFormat(currency === 'PHP' ? 'en-PH' : 'en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
      ...options,
    }).format(value * rate);
  };

  return { currency, rate: rates[currency], setCurrency, format };
}
