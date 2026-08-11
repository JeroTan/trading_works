# DaviddTech strategy research

Reviewed 2026-08-11 for an observation-only add-on. This note records source-backed concepts, not a claim that any strategy is profitable.

## Sources and disclosed behavior

- [HT + RSI Pullback by DaviddTech](https://www.tradingview.com/script/r54eEYRC-HT-RSI-Pullback-by-DaviddTech/) describes a higher-level direction filter, RSI(2) below 10 for a long pullback, recovery above the previous candle high, a swing-low stop, and an RSI recovery exit. Script is invite-only, so its private implementation was not copied.
- [Multi-Timeframe Strategist](https://github.com/DaviddTech/ai-trading-agent/blob/main/loop/11-multi-timeframe-strategist.md) recommends a higher timeframe as context and a lower timeframe for entry, including a one-hour/15-minute intraday pairing. It requires closed candles, filter-on/filter-off comparison, realistic costs, and no lookahead.
- [Mean Reversion Engineer](https://github.com/DaviddTech/ai-trading-agent/blob/main/loop/02-mean-reversion-engineer.md) warns against buying pullbacks during strong trend expansion. It requires regime filtering, falling-knife protection, cooldowns, fees, slippage, multiple markets, and enough trades to resist overfitting.
- [Profit Hunter](https://www.tradingview.com/script/mucLrZ1w-Profit-Hunter-DaviddTech/) combines direction, strength, volatility, and breakout information. It is an indicator rather than independently verified evidence of autonomous profitability.

## Local adaptation

- One-hour EMA20/EMA50 direction plus ADX14 strength replaces protected HalfTrend internals with transparent calculations.
- Fifteen-minute RSI(2) pullback plus a close above the previous high forms Basic Check.
- Extra Activity Check adds confirmation-candle volume at or above the previous 20-candle median.
- Only completed candles affect decisions. Hypothetical entry uses next 15-minute open.
- Test ends at swing-low safety stop, RSI(2) above 90, or 12 hours. Stop wins when multiple exits occur in one candle.
- Results deduct configurable round-trip fees and slippage, default 0.30%.
- Test runs in observation-only module with no exchange execution capability.

## Evidence limit

Public descriptions provide useful engineering patterns but not an independently auditable Binance performance record for this exact adaptation. Results therefore remain observation-only. Real-money consideration requires at least 30 days, 100 finished tests for one version, five coins with ten tests each, positive overall average after costs, and positive median coin average. Passing permits human review only.
