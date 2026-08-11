# Domain Model

Trading Works has five bounded contexts. Domain-driven design here means behavior, language, invariants, and ownership align; it does not require one class for every noun.

```mermaid
flowchart LR
  O["Operator"] -->|"configure, start, pause"| T["Automated Trading"]
  T -->|"read-only session and market observations"| C["Companion"]
  C -->|"prepare proposal"| M["Manual Trading"]
  O -->|"confirm or cancel"| M
  M -->|"confirmed managed USDT-pair order"| T
  T -->|"selected Payout Destination; future realized profit"| P["Payout"]
  T -->|"automatic or selected coins only"| R["Strategy Research"]
  R -. "no command or order path" .-> T
  P --> X["Provider Translator"]
  X --> W["Disabled Wallet in MVP"]
  B["Binance Market Data"] --> T
  RB["Separate Binance Research Data"] --> R
  T --> E["Paper, Testnet, or Mainnet Execution"]
  A["Binance Mainnet Account"] -->|"Account Observation and Trading Capital"| T
```

Canonical vocabulary lives in [CONTEXT-MAP.md](../CONTEXT-MAP.md). Architectural decisions live in [docs/adr](./adr).

## Automated Trading

Automated Trading is the core context. Trading Session is its consistency boundary: lifecycle, cash, Positions, configuration, activity, and Loss Limit must change together.

| Model element | Kind | Responsibility and invariants | Implementation |
| --- | --- | --- | --- |
| Trading Session | Consistency boundary | Owns status, balances, Positions, configuration, activity, and risk baseline | [`trading-engine.ts`](../src/server/modules/trading/application/trading-engine.ts) |
| Trading Configuration | Value | Defines selection, risk, sizing, and capacity; rejects invalid ranges and Watchlists | [`trading-policy.ts`](../src/server/modules/trading/domain/trading-policy.ts) |
| Position | Entity within session | One open exposure per symbol; exists only after confirmed buy fill | [`trading-session.ts`](../src/server/modules/trading/domain/trading-session.ts) |
| Order / Order Fill | Execution values | Request is intent; fill is confirmed exchange or paper result | [`execution.ts`](../src/server/modules/trading/ports/execution.ts) |
| Order Intent | Durable recovery value | Written before Binance POST and removed only after confirmed fill is persisted into session state | [`order-intent-repository.ts`](../src/server/modules/trading/ports/order-intent-repository.ts) |
| Directed Range / Volatility Cooldown | Entry policies | Detects ordered rolling min/max movement and suppresses immediate repeat triggers per symbol | [`binance-market-data.ts`](../src/server/modules/trading/adapters/binance-market-data.ts) |
| Exit Supervisor / Profit Guard / Trailing Exit | Close-only policies | Continues early profit protection, fixed, trailing, and Loss Limit exits while entries are paused; thresholds survive restart | [`trading-engine.ts`](../src/server/modules/trading/application/trading-engine.ts) |
| Market Quote / Candle | Observation values | Immutable market observations used for scanning and display | [`market.ts`](../src/server/modules/trading/domain/market.ts) |
| Account Observation | Observation value | Reports production free/total Spot USDT, Funding USDT, other holdings, and API safeguards; grants no Order or transfer capability | [`account-observation.ts`](../src/server/modules/trading/ports/account-observation.ts) |
| Trading Capital | Session value | Synchronizes free Spot USDT immediately before mainnet live Start | [`mainnet-live-start-policy.ts`](../src/server/modules/trading/application/mainnet-live-start-policy.ts) |
| Loss Limit policy | Domain policy | Exact threshold halts entries; open Positions enter close-only retry until flat | [`trading-policy.ts`](../src/server/modules/trading/domain/trading-policy.ts) |

Market data, execution, and scheduling are ports because providers and runtime mechanisms vary. Binance, paper execution, Spot Testnet, and Node scheduling are adapters—not domain objects.

Account observation is also a port because later exchanges can expose equivalent read-only account views without changing Automated Trading language.

## Companion

Companion owns explanatory conversation. It may inspect Trading and prepare a Manual Trade Proposal, but cannot confirm one or place an Order by itself.

| Model element | Kind | Responsibility and invariants | Implementation |
| --- | --- | --- | --- |
| Companion Question | Value | Operator question plus bounded conversation history | [`companion.ts`](../src/server/modules/companion/domain/companion.ts) |
| Companion Answer | Value | Plain-language content, source, and creation time | [`companion.ts`](../src/server/modules/companion/domain/companion.ts) |
| Companion Inspection | Capability catalog | Declares only approved read-only views | [`companion.ts`](../src/server/modules/companion/domain/companion.ts) |
| Companion Service | Application service | Chooses configured reasoner or deterministic local explanation | [`companion-service.ts`](../src/server/modules/companion/application/companion-service.ts) |
| LangGraph Cloudflare agent | Adapter | Implements reasoning and inspection calls with GPT-OSS-120B | [`langgraph-cloudflare-agent.ts`](../src/server/modules/companion/adapters/langgraph-cloudflare-agent.ts) |

LangGraph is an adapter detail. AI tool calls produce structured proposals only; trusted React code renders them. No model output is executed as UI code. Only Operator confirmation may send a validated proposal through Manual Trading.

## Manual Trading

Manual Trading owns short-lived trade proposals and Operator confirmation. Confirmation is single-use, terminal on fill or failure, limited to one coin ↔ USDT conversion, and routed through Trading so resulting Positions keep existing safety exits.

| Model element | Kind | Responsibility and invariants | Implementation |
| --- | --- | --- | --- |
| Manual Trade Proposal | Entity | Normalizes source coin, destination coin, exact/all source amount, expiry, and single-use confirmation state | [`manual-trade-proposal-book.ts`](../src/server/modules/manual-trading/application/manual-trade-proposal-book.ts) |
| Proposal Tool | Companion capability | Prepares one proposal from validated structured arguments; never confirms or executes | [`langgraph-cloudflare-agent.ts`](../src/server/modules/companion/adapters/langgraph-cloudflare-agent.ts) |
| Manual Trade Execution | Application capability | Converts confirmed proposal into one managed buy or sell and records fill/failure | [`managed-spot-manual-trade.ts`](../src/server/modules/manual-trading/adapters/managed-spot-manual-trade.ts) |

## Payout

Payout owns outbound profit preparation. Selection does not move money.

| Model element | Kind | Responsibility and invariants | Implementation |
| --- | --- | --- | --- |
| Payout Destination | Shared value | Canonical provider choice shared with Trading configuration | [`payout-destination.ts`](../src/server/shared/domain/payout-destination.ts) |
| Payout Instruction | Value | Canonical amount, currency, destination, and recipient | [`payout.ts`](../src/server/modules/payout/domain/payout.ts) |
| Provider Translator | Port | Converts canonical instruction into provider-shaped preview | [`payout-translator.ts`](../src/server/modules/payout/ports/payout-translator.ts) |
| Wallet | Port | Accepts a translated transfer request and returns receipt | [`wallet.ts`](../src/server/modules/payout/ports/wallet.ts) |

Real providers are not wired. Runtime transfer remains disabled; an in-memory adapter proves translation and orchestration without sending funds. Inbound deposits are outside MVP, so `Depositor` is not a current domain role.

## Strategy Research

Strategy Research owns observation-only experiments. A Strategy Test can record hypothetical outcomes but cannot become a Trading Strategy or gain Order capability.

| Model element | Kind | Responsibility and invariants | Implementation |
| --- | --- | --- | --- |
| Strategy Test | Versioned research policy | Uses completed candles only and never sends an Order | [`pullback-policy.ts`](../src/server/modules/strategy-research/domain/pullback-policy.ts) |
| Possible Test Buy | Observation value | Records next 15-minute opening price only when a live completed-candle setup passes | [`pullback-research.ts`](../src/server/modules/strategy-research/domain/pullback-research.ts) |
| Test Result | Entity | Tracks hypothetical entry, first exit, costs, best/worst points, and later returns | [`pullback-research.ts`](../src/server/modules/strategy-research/domain/pullback-research.ts) |
| Market Direction | Value | Allows price-dip tests only while one-hour context is mostly rising or moving sideways | [`pullback-policy.ts`](../src/server/modules/strategy-research/domain/pullback-policy.ts) |
| Basic Check / Extra Activity Check | Version values | Compare recovery alone with recovery plus enough trading activity | [`pullback-research.ts`](../src/server/modules/strategy-research/domain/pullback-research.ts) |
| Human Review Gate | Evidence policy | Requires 30 observed days, 100 finished tests, five qualifying coins, and positive cost-adjusted results; never activates trading | [`pullback-research-service.ts`](../src/server/modules/strategy-research/application/pullback-research-service.ts) |

Research market data, scheduling, and persistence use Strategy Research-owned ports and separate adapters. Automated Trading exposes coin selection only; no dependency points from Strategy Research toward execution or mutable Trading Session state.

## Proposed-name decisions

| Proposed name | Decision | Canonical model |
| --- | --- | --- |
| `Trader()` | Reject: mixes human actor with autonomous session | Operator or Trading Session |
| `AgenticInstruction()` | Reject: describes prompting technology, not business intent | Companion Question or Companion Review |
| `AgentTools()` | Rename: tool is framework language | Companion Inspection |
| `GraphTrade()` | Reject: graph may explain but never execute trades | Trading Session plus read-only Companion |
| `Depositor` | Reject: means inbound funding, which does not exist | Payout Recipient |

## Critical scenarios

1. Operator starts a paused Trading Session. Session scans eligible markets, sends an Order through configured Execution Mode, and opens a Position only from confirmed Order Fill.
2. Equity drawdown reaches Loss Limit exactly. Session becomes halted, opens no new Positions, and retries failed exits until flat.
3. Cloudflare times out or Companion receives “buy BTC.” Trading continues independently; Companion has no action capability.
4. Operator selects Maya and prepares realized profit. Payout translates canonical instruction, but disabled wallet rejects transfer in MVP.
5. Spot Testnet returns an ambiguous order outcome. Session does not assume failure; reconciliation checks stable client order ID before later decisions.
6. Operator selects mainnet read-only mode. App observes real Spot/Funding USDT and safeguards, but engine and execution adapter reject every attempt to start or place Orders.
7. Operator confirms mainnet live Start. App validates account safeguards and holdings, synchronizes free Spot USDT, then sends capped real MARKET Orders through Execution port.
8. Node restarts after Binance accepted an Order but before local response handling. Boot reconciliation queries its stable client Order ID, commits fill to durable Trading Session state, then acknowledges Order Intent without issuing a duplicate.
9. Operator pauses with an open Position. Entry Automation stops, while Exit Supervisor continues fixed/trailing exits and Loss Limit enforcement until Position is flat.
10. Strategy Research finds a completed-candle pullback. It records a hypothetical next-open Test Result, sends no Order, and changes no Trading Session value.
11. Binance research data fails or Strategy Research is Off. Automated Trading continues on its own scheduler and adapters; research progress does not advance.
12. A Strategy Test passes Human Review Gate. UI permits human review only; execution remains impossible.

## Deliberate future gaps

- Multi-user identity and an authenticated Operator aggregate.
- Durable Payout persistence.
- Real payout providers and settlement tracking.
- Deposit and funding context.
