# Architecture

Trading Works uses Astro for server-rendered routes and React islands for interactive workspaces. Feature code follows Bulletproof React grouping: each feature owns its components, client API, hooks, and types. Shared visual primitives stay in `src/components/ui`.

Browser-safe API contracts live in `src/contracts`. HTTP mappers explicitly translate domain snapshots into those contracts so domain and client can evolve without server imports in browser features.

Server code is organized around deep domain modules:

```text
HTTP route -> application module -> domain model
                          |-> market-data port -> Binance market-data adapter
                          |-> account port      -> Binance mainnet read-only adapter
                          |-> execution port   -> paper or Binance Testnet adapter
                          |-> payout port      -> provider translator -> wallet adapter
                          `-> companion port   -> LangGraph -> Cloudflare AI adapter
```

Ports exist only where behavior varies: production-like external adapter plus in-memory test adapter. Tests exercise application interfaces, not internal collaborators.

Bounded-context ownership, model classifications, invariants, and rejected vocabulary live in [`domain-model.md`](./domain-model.md). Canonical terms and context relationships start at [`CONTEXT-MAP.md`](../CONTEXT-MAP.md).

## Runtime boundary

`npm run dev` and `npm start` own Trading Session lifetime. Closing a browser tab does not stop server work; stopping Node process does. MVP state is process-local and resets after restart. Durable state, authentication, and multi-user isolation remain future work.

## Safety boundary

MVP never submits mainnet orders. Paper trading needs no credentials. Testnet execution needs Binance Spot Testnet keys. Mainnet read-only mode uses production credentials only to observe Spot/Funding USDT and API safeguards; engine start and execution adapter both reject Orders. Companion can use read-only Inspections; it cannot start trading, change risk, select markets, or place Orders. Loss Limit changes session to `halted`, blocks entries, and liquidates Positions; failed exits remain on close-only retry.

Testnet orders carry stable client order IDs. Ambiguous network outcomes remain pending, observe a minimum 30-second negative-query grace, and reconcile before every later cycle even if entry signal disappears. Pause waits for active execution and reconciliation before returning its final snapshot; unresolved outcomes keep session running rather than claim a settled pause.

## Companion boundary and timing

On-demand Companion Questions invoke Companion immediately. Background Companion Review starts with Trading Session runtime and runs every five minutes by default, only while session status is `running`. Companion Inspections are read-only. Companion errors stay inside Companion boundary and never propagate into Trading Engine scheduler.

## Payout translation boundary

Trading configuration stores canonical Payout Destination only. Payout application validates canonical money and recipient data, destination translator converts it to provider-shaped command, and wallet port performs transfer. Runtime uses disabled wallet adapter; in-memory adapter exists for tests. No real payout API call exists in MVP.
