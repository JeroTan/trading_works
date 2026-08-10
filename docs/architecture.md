# Architecture

Trading Works uses Astro for server-rendered routes and React islands for interactive workspaces. Feature code follows Bulletproof React grouping: each feature owns its components, client API, hooks, and types. Shared visual primitives stay in `src/components/ui`.

Server code is organized around deep domain modules:

```text
HTTP route -> application module -> domain model
                          |-> market-data port -> Binance market-data adapter
                          |-> execution port   -> paper or Binance Testnet adapter
                          |-> payout port      -> provider translator -> wallet adapter
                          `-> insight port     -> LangGraph -> Cloudflare AI adapter
```

Ports exist only where behavior varies: production-like external adapter plus in-memory test adapter. Tests exercise application interfaces, not internal collaborators.

## Runtime boundary

`npm run dev` and `npm start` own Trading Session lifetime. Closing a browser tab does not stop server work; stopping Node process does. MVP state is process-local and resets after restart. Durable state, authentication, and multi-user isolation remain future work.

## Safety boundary

MVP never submits mainnet orders. Paper trading needs no credentials. Testnet execution needs Binance Spot Testnet keys. AI can inspect read-only tools; it cannot start trading, change risk, select markets, or place orders.
