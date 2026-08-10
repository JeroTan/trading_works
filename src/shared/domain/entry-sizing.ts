export type EntrySizingMode = 'fixed' | 'dynamic';

interface EntrySizingConfiguration {
  positionSizingMode: EntrySizingMode;
  orderSize: number;
}

export function calculateEntryOrderSize(configuration: EntrySizingConfiguration, cashBalance: number): number {
  if (configuration.positionSizingMode === 'fixed') return configuration.orderSize;
  const proportionalAmount = Math.floor(Math.max(0, cashBalance) * 100 / 3) / 100;
  return Math.min(configuration.orderSize, proportionalAmount);
}
