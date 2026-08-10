import { describe, expect, it } from 'vitest';

import { calculateEntryOrderSize } from '@/shared/domain/entry-sizing';

describe('calculateEntryOrderSize', () => {
  it('uses configured Order Amount in Fixed Sizing', () => {
    expect(calculateEntryOrderSize({ positionSizingMode: 'fixed', orderSize: 10 }, 20.56)).toBe(10);
  });

  it('uses one third of current Session Cash in Dynamic Sizing', () => {
    expect(calculateEntryOrderSize({ positionSizingMode: 'dynamic', orderSize: 10 }, 20.56)).toBe(6.85);
  });

  it('never exceeds configured Order Amount ceiling', () => {
    expect(calculateEntryOrderSize({ positionSizingMode: 'dynamic', orderSize: 10 }, 90)).toBe(10);
  });

  it('never returns negative sizing', () => {
    expect(calculateEntryOrderSize({ positionSizingMode: 'dynamic', orderSize: 10 }, -5)).toBe(0);
  });
});
