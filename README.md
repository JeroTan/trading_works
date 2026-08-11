# Trading Works

Beginner-facing crypto automation MVP. Astro serves local pages; React islands own live controls, results, and chart interaction. Node process keeps automatic trading and observation-only strategy tests running while browser tab may close.

## MVP

- `/` — Trading workspace with one Start/Pause control, stop-after-losing limit, live Binance chart, automatic or selected coins, strategy settings, held coins, activity, display currency, and payout destination preview.
- `/performance` — profit/loss results plus an independent observation-only price-dip strategy test.
- `/companion` — LangGraph AI companion with read-only session, market, and risk tools.
- Paper execution by default. Binance Spot Testnet, mainnet read-only observation, and guarded mainnet live Spot execution available.
- Payout translators for Binance, Maya, GCash, and card. Transfers disabled in app runtime.
- Local SQLite persists Trading Session, Positions, trailing thresholds, cooldowns, and uncertain Binance Order Intents across Node restarts.
- Loss Limit halts entries and liquidates Positions. Failed exits remain in close-only retry until flat.
- Pause blocks new entries while Exit Supervisor keeps Stop Loss, Take Profit, Trailing Exit, Loss Limit, and Order reconciliation active for managed Positions.

Strategy ports audited reference behavior: sample rolling all-market prices, calculate time-directed minimum/maximum movement, apply per-symbol cooldown, open strongest bounded candidates, and use fixed or step-ratcheted exits. Auto Universe scans every Binance-eligible USDT Spot market while UI keeps a compact 12-market view. Defaults remain editable and mainnet server ceilings remain stricter than upstream configuration.

Automation opens paused when no browser preference exists. Successful Start/Pause actions persist in local storage for 24 hours. A recent running preference resumes automation after reload; an expired preference leaves a paused runtime stopped. Expiry never interrupts a runtime already trading, and a Loss Limit halt never auto-restarts.

Price-dip strategy test starts independently when local server runtime initializes. It checks completed 1-hour and 15-minute Binance candles, records hypothetical outcomes in separate SQLite tables, and has no order-execution dependency. Turning test Off persists across restart. Failure cannot pause trading, change balances, or place an order.

## Run

Requires current Node.js LTS.

```powershell
npm install
Copy-Item .env.example .env
npm run dev
```

Open `http://localhost:4321`.

Production-like local build:

```powershell
npm run build
npm start
```

## Credentials

Paper trading, Binance chart data, market scanning, and currency display need no API key.

AI companion uses Cloudflare Workers AI through its OpenAI-compatible REST endpoint from this Node app:

```dotenv
CLOUDFLARE_ACCOUNT_ID=
CLOUDFLARE_API_TOKEN=
CLOUDFLARE_AI_MODEL=@cf/openai/gpt-oss-120b
AI_REVIEW_INTERVAL_MS=300000
SHADOW_PULLBACK_COST_BPS=30
TRADING_RUNTIME_DB_PATH=.trading-works/runtime.sqlite
```

Without Cloudflare credentials, companion provides deterministic local status answers. On-demand questions run immediately. Proactive review runs every five minutes while Trading Session runs.

Optional Binance Spot Testnet execution:

```dotenv
BINANCE_EXECUTION_MODE=testnet
BINANCE_API_KEY=
BINANCE_API_SECRET=
```

Use Spot Testnet keys only.

Production Binance balance observation without Orders:

```dotenv
BINANCE_EXECUTION_MODE=mainnet-readonly
BINANCE_API_KEY=
BINANCE_API_SECRET=
```

Use a production key restricted to trusted IPs. Keep withdrawals and transfers disabled. This mode reads Spot/Funding USDT and API safeguard flags; Trading Session start and every Order path remain locked.

Production Binance automatic Spot execution:

```dotenv
BINANCE_EXECUTION_MODE=mainnet-live
BINANCE_API_KEY=
BINANCE_API_SECRET=
BINANCE_LIVE_MAX_ORDER_USDT=10
```

Mainnet live starts paused. Clicking **Start using real money** requires confirmation, validates API safeguards, synchronizes free Spot USDT, and enables capped real MARKET Orders. Server ceilings allow one held coin and at most 5% stop-after-losing limit; `BINANCE_LIVE_MAX_ORDER_USDT` controls each buy. Use a dedicated Spot wallet. Restored holdings and Order Intents reconcile from local SQLite; Start blocks when Binance holdings disagree with durable managed state.

Order Intent is written before Binance POST. Stable client Order ID supports reconciliation after timeout, 5xx, or process restart. Confirmed fill is saved into Trading Session state before intent acknowledgement, preventing duplicate retry after crash.

## Verify

```powershell
npm test
npm run check
npm run build
```

`npm test` includes an isolated Astro `.env` boundary check with fake credentials. `npm start` loads local `.env` when present and still accepts host-provided environment variables.

## Architecture

Client features use Bulletproof React grouping under `src/features`. Server modules use domain → application → port → adapter boundaries under `src/server/modules`.

```text
Trading UI -> HTTP API -> Trading application -> domain
                                      |-> Binance market data
                                      |-> Binance mainnet Account Observation
                                      |-> paper / Spot Testnet / guarded mainnet execution
                                      `-> SQLite Trading State + Order Intent repositories

Results UI -> Strategy Research API -> Pullback research application -> research policy
                                                            |-> separate Binance market-data adapter
                                                            |-> separate Node scheduler
                                                            `-> separate SQLite research tables

Companion UI -> HTTP API -> Companion application -> LangGraph
                                                `-> Cloudflare Workers AI

Payout application -> provider translator -> wallet port
                                          `-> disabled runtime adapter
```

Canonical language starts in `CONTEXT-MAP.md`; domain ownership and invariants live in `docs/domain-model.md`; decisions live in `docs/adr`; detailed technical boundaries live in `docs/architecture.md`.

## Data and implementation references

- [Binance volatility bot reference](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot)
- [Audited upstream code and Setup Guide report](./docs/research/upstream-binance-volatility-bot.md)
- [DaviddTech strategy research and implementation limits](./docs/research/daviddtech-strategies.md)
- [DaviddTech HT + RSI Pullback disclosure](https://www.tradingview.com/script/r54eEYRC-HT-RSI-Pullback-by-DaviddTech/)
- [DaviddTech multi-timeframe testing guidance](https://github.com/DaviddTech/ai-trading-agent/blob/main/loop/11-multi-timeframe-strategist.md)
- [DaviddTech mean-reversion testing guidance](https://github.com/DaviddTech/ai-trading-agent/blob/main/loop/02-mean-reversion-engineer.md)
- [Binance Spot market-data endpoints](https://developers.binance.com/docs/binance-spot-api-docs/rest-api/market-data-endpoints)
- [Binance Spot Testnet](https://developers.binance.com/docs/binance-spot-api-docs/faqs/testnet)
- [Binance Spot trade endpoints](https://developers.binance.com/docs/binance-spot-api-docs/rest-api/trading-endpoints)
- [Binance Spot filters](https://developers.binance.com/docs/binance-spot-api-docs/filters)
- [Binance Wallet API](https://developers.binance.com/docs/wallet/asset/funding-wallet)
- [Cloudflare OpenAI-compatible API](https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/)
- [Cloudflare GPT-OSS-120B](https://developers.cloudflare.com/workers-ai/models/gpt-oss-120b/)
- [LangGraph tools](https://docs.langchain.com/oss/javascript/langgraph/workflows-agents)
- [Astro React integration](https://docs.astro.build/en/guides/integrations-guide/react/)
- [Frankfurter currency API](https://frankfurter.dev/)

## Safety

Educational software, not investment advice. Automated trading can lose money. Validate strategy with paper execution, then Spot Testnet. Never reuse one key pair across Testnet and production, and never enable production withdrawals or transfers.
