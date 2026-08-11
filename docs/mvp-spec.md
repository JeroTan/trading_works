# MVP Specification

## Outcome

Simple two-page automated crypto trading app for beginner use. Binance market data and safe execution first; future platforms enter through existing ports.

## Trading page acceptance

- Header has Trading and AI navigation plus USDT, USD, or PHP display currency.
- Top control uses one Start/Pause button beside editable Loss Limit.
- Left rail shows compact market observations.
- Center top shows interactive candlestick chart sourced from Binance public klines.
- Center bottom shows strategy settings. Auto Universe disables manual Watchlist selection; manual mode trades selected symbols only.
- Payout Destination supports Binance, Maya, GCash, or card selection without real transfer.
- Right rail shows read-only AI brief and explicit guardrails.
- Trading Session runs in Node after browser tab closes; durable state restores paused after Node restart.

## Trading behavior acceptance

- Paper execution is default and needs no credentials.
- Spot Testnet is optional. Guarded mainnet live execution requires explicit Start, account safeguards, and server risk ceilings.
- Strategy samples eligible Binance USDT Spot markets on configured checks-per-window cadence.
- Directed rolling min/max movement crossing Momentum Trigger opens strongest bounded candidates when capacity and balance permit.
- Stop Loss, early Profit Guard, fixed Take Profit, or step-ratcheted Trailing Exit closes one Position.
- Loss Limit halts entries and liquidates open Positions. Failed exits remain on close-only retry.
- Pausing blocks new entries while Exit Supervisor continues protecting open Positions.
- Auto Universe scans all Binance-eligible USDT Spot markets after stablecoin and leveraged-token exclusions; Watchlist mode uses selected eligible symbols.
- Local SQLite persists session state, cooldowns, trailing thresholds, and Order Intents; boot recovery never assumes an ambiguous Order failed.

## AI companion acceptance

- Dedicated page supports natural-language questions about current session, markets, risk, and payout setup.
- LangGraph agent uses Cloudflare OpenAI-compatible API with `@cf/openai/gpt-oss-120b` when credentials exist.
- Companion Inspections remain read-only: Trading Session, market watch, and risk glossary.
- On-demand questions run immediately. Proactive review runs every five minutes only while Trading Session runs.
- Missing AI credentials degrade to local status explanations without blocking trading.

## Architecture acceptance

- Astro server output with React islands for interaction.
- Client features follow Bulletproof React folder ownership.
- Server follows domain-driven modules with application services, ports, and adapters.
- Payout path remains `application logic -> provider translator -> wallet port -> wallet adapter`.
- External AI failure cannot stop or alter trading cycle.
- State remains single-operator and local; authentication, multi-user isolation, real payouts, more exchanges, and deployment remain future work.
