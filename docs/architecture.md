# Architecture

Trading Works uses Astro for server-rendered routes and React islands for interactive workspaces. Feature code follows Bulletproof React grouping: each feature owns its components, client API, hooks, and types. Shared visual primitives stay in `src/components/ui`.

Browser-safe API contracts live in `src/contracts`. HTTP mappers explicitly translate domain snapshots into those contracts so domain and client can evolve without server imports in browser features.

Server code is organized around deep domain modules:

```text
HTTP route -> application module -> domain model
                          |-> market-data port -> Binance market-data adapter
                          |-> account port      -> Binance mainnet observation adapter
                          |-> execution port   -> paper, Binance Testnet, or guarded mainnet adapter
                          |-> state ports      -> local SQLite session and Order Intent adapter
                          |-> payout port      -> provider translator -> wallet adapter
                          |-> companion port   -> LangGraph -> Cloudflare AI adapter
                          |                         `-> Manual Trading proposal + confirmation
                          |                                      `-> managed Trading Order
                          `-> research view    -> Strategy Research context

Strategy Research route -> research application -> pullback policy
                                               |-> research market-data port -> separate Binance adapter
                                               |-> research scheduler port   -> separate Node adapter
                                               `-> research repository       -> separate SQLite tables
```

Ports exist only where behavior varies: production-like external adapter plus in-memory test adapter. Tests exercise application interfaces, not internal collaborators.

Bounded-context ownership, model classifications, invariants, and rejected vocabulary live in [`domain-model.md`](./domain-model.md). Canonical terms and context relationships start at [`CONTEXT-MAP.md`](../CONTEXT-MAP.md).

## Runtime boundary

`npm run dev` and `npm start` own active scheduling. Closing a browser tab does not stop server work. Local SQLite under `.trading-works/runtime.sqlite` persists configuration, Positions, risk baseline, profit-protection and trailing thresholds, cooldowns, activity, and Order Intents across Node restarts. Restored Entry Automation starts paused; Exit Supervisor and uncertain-Order reconciliation start immediately when managed exposure may exist. Authentication and multi-user isolation remain future work.

## Safety boundary

Paper trading needs no credentials. Testnet execution needs Binance Spot Testnet keys. Mainnet read-only observes production balances while rejecting Orders. Mainnet live uses production credentials for Spot MARKET Orders only after explicit confirmation and server readiness checks; withdrawals and transfers remain unused. Companion can use read-only Inspections and prepare Manual Trade Proposals; it cannot confirm them, start trading, change risk, or select markets. Operator confirmation may execute one managed USDT-pair conversion after account safeguards pass; manual execution is serialized with automatic cycles. Loss Limit changes session to `halted`, blocks entries, and liquidates tracked Positions; failed exits remain on close-only retry.

Testnet and mainnet live Orders carry stable client Order IDs. Order Intent persists before POST; ambiguous outcomes observe a minimum 30-second negative-query grace and reconcile after restart or before later decisions. Trading Session state persists before fill acknowledgement removes Order Intent. Pause waits for active execution and reconciliation, blocks new buys, and leaves Exit Supervisor active for managed Positions. Mainnet live enforces configured hard USDT cap, one concurrent Position, a validated 1-50% Loss Limit, Spot/MARKET eligibility, notional bounds, exchange MARKET_LOT_SIZE on exits, and net commission-aware Order Fills.

## Companion boundary and timing

On-demand Companion Questions invoke Companion immediately. Background Companion Review starts with Trading Session runtime and runs every five minutes by default, only while session status is `running`. Companion Inspections are read-only. Clear buy or sell requests may invoke a proposal tool that returns structured data for trusted React UI. Accept crosses into Manual Trading, repeats mainnet account safeguards, and submits one managed Order; Cancel and expired proposals submit nothing. Companion errors stay inside Companion boundary and never propagate into Trading Engine scheduler.

## Strategy Research boundary and timing

Strategy Research receives only current automatic/manual coin selection from Automated Trading. It owns market-data and scheduler ports, separate adapter instances, completed-candle calculations, persisted settings, explanations, and hypothetical Test Results. Its application interface has no Execution port and cannot place Orders or change Trading Session balances, Positions, safety settings, status, or schedule.

Price-dip observation runs once for each newly completed 15-minute candle and uses completed one-hour candles for Market Direction. A delayed or restarted process never backfills a hypothetical entry from an opportunity it could not have observed live. Existing open Test Results continue to their hypothetical exit even when a coin leaves current selection, but that coin cannot start another Test Result until selected again. Successful observation slots persist so restart cannot double-count progress toward 30 days. Research failures and slow data stay inside this context; Automated Trading uses separate adapters and scheduler.

## Payout translation boundary

Trading configuration stores canonical Payout Destination only. Payout application validates canonical money and recipient data, destination translator converts it to provider-shaped command, and wallet port performs transfer. Runtime uses disabled wallet adapter; in-memory adapter exists for tests. No real payout API call exists in MVP.
