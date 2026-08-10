import { ChevronDown } from 'lucide-react';

import { displayCurrencies, useDisplayCurrency } from '../display-currency';

export function CurrencySwitcher() {
  const { currency, setCurrency } = useDisplayCurrency();

  return (
    <label className="relative flex min-h-11 items-center rounded-lg border border-line bg-surface px-2 text-sm font-semibold text-ink-muted transition-colors duration-200 hover:border-line-strong hover:text-ink">
      <span className="sr-only">Display currency</span>
      <select
        value={currency}
        onChange={(event) => setCurrency(event.target.value as typeof currency)}
        className="appearance-none bg-transparent py-2 pl-1 pr-7 outline-none"
        aria-label="Display currency"
        title="Changes display values only. Trading remains in USDT."
      >
        {displayCurrencies.map((item) => (
          <option key={item} value={item} className="bg-surface text-ink">
            {item}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-2 size-4" strokeWidth={1.8} />
    </label>
  );
}
