# Upstream Binance Volatility Bot audit

## Audit identity

- Upstream repository: [`CyberPunkMetalHead/Binance-volatility-trading-bot`](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot)
- Upstream code commit audited: [`c91fcdb016987676fd803041627d966385f23249`](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/tree/c91fcdb016987676fd803041627d966385f23249), authored 2023-08-06.
- Wiki commit audited: `c45c89e0a3c5f918f14aa10b82af8f98d4db11bc`, authored 2021-05-23. The relevant rendered pages are the [Setup Guide](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/wiki/Setup-Guide), [Configuration](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/wiki/Configuration), and [Bot Strategy Guide](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/wiki/Bot-Strategy-Guide).
- Isolated clone used for this audit: `C:\Users\jerow\AppData\Local\Temp\binance-volatility-bot-audit-20260810200512\repo`; wiki clone is its `wiki` sibling. Neither clone is part of application source.
- Current local comparison baseline: commit `2228b46852466ea236aa5376ae818813b107dd45` on `codex/upstream-strategy-parity`, clean when inspected.
- Sources are upstream code/wiki and current local code. One current official Binance API page is used for reliability/security requirements.

## Executive conclusion

The Setup Guide is installation plumbing, not strategy specification. It creates a Python virtual environment, installs four pinned dependencies, copies `creds.example.yml`, edits `config.yml`, and runs `Binance Detect Moonings.py`; algorithm behavior must be recovered from Python source, configuration, and signal modules. See [Setup Guide](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/wiki/Setup-Guide) and [`requirements.txt`](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/requirements.txt#L1-L4).

Current app retains conservative risk settings while matching audited repository timing: a two-minute lookback with ten checks, producing a nominal 12-second cycle. Actual upstream `config.yml` also uses `10% / 2 minutes / 15 USDT / -5% / +0.8%`, seven slots, custom ticker list, trailing exits, and two enabled signalling modules. README explicitly labels its numbers configurable examples. Compare [README lines 9-15](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/README.md#L9-L15), [upstream config](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/config.yml#L17-L75), and [current defaults](../../src/server/modules/trading/domain/trading-session.ts#L64-L75).

Exact upstream cloning would import unsafe behavior. Upstream does not rank qualifying coins despite README's "most volatile" wording, does not use Binance testnet in `TEST_MODE`, records pre-order ticker price instead of actual fill price, has a crash window between order placement and JSON persistence, and lacks idempotent order reconciliation. Best path: port intended capabilities behind domain ports while retaining current app's stronger execution safeguards.

## Port completed after baseline audit

Implementation following this audit now includes rolling all-market snapshots, time-directed min/max movement, configurable checks per lookback, all-eligible USDT Spot discovery through exchange metadata, strongest-candidate capacity selection, per-symbol cooldown, upstream-style step-ratcheted trailing thresholds, and entry-only pause with continuous Exit Supervision. Local SQLite now persists Trading Session state and pre-POST Order Intents; boot reconciliation plus persist-before-ack closes upstream's duplicate-order crash window. Mainnet adapter also validates Spot/MARKET eligibility, notional bounds, and exit lot size before submission.

Audited `pausebotmod` and `signalsamplemod` were not copied: they depend on unofficial TradingView scraping and file markers, and neither has evidence of profitability. AI Companion remains read-only. Backtest/replay, typed external signal guards, 429/418 backoff, richer symbol-by-symbol balance reconciliation, and structured observability remain follow-up work.

## Defaults: README example versus executable configuration

| Setting | README example | Audited `config.yml` | Current app baseline |
|---|---:|---:|---:|
| Pair | USDT | USDT | USDT only |
| Order size | 100 USDT | 15 USDT | 100 USDT; mainnet default ceiling 10 USDT |
| Maximum open positions | Not stated | 7 | 3; mainnet ceiling 1 |
| Lookback | 5 minutes | 2 minutes | 2 minutes |
| Exit checks | Not stated | 10 per lookback, nominally every 12 seconds | 10 per lookback, nominally every 12 seconds |
| Entry threshold | 3% | 10% | 3% |
| Stop loss | 3% | 5% | 3% |
| Take profit | 6% | 0.8% | 6% |
| Universe | "all coins," USDT with exclusions | `CUSTOM_LIST: True`, `tickers.txt` | 12 highest-volume eligible USDT markets, or six UI-selectable markets |
| Trailing exit | Not stated | Enabled; 0.4 point stop gap and 0.1 point next-profit step | Missing |
| Signal modules | Not stated | `pausebotmod`, `signalsamplemod` | Missing |

Sources: [README example](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/README.md#L9-L15), [upstream `config.yml`](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/config.yml#L17-L75), [current defaults](../../src/server/modules/trading/domain/trading-session.ts#L64-L75), [current runtime ceilings](../../src/server/bootstrap/trading-runtime.ts#L52-L61), [current environment default](../../astro.config.ts#L10-L26), and [current UI universe](../../src/features/trading/components/StrategyPanel.tsx#L5-L73).

## Actual upstream runtime

### 1. Bootstrap and configuration

`argparse` accepts config and credential paths, debug mode, and `--notimeout`; YAML is loaded with `FullLoader`. Runtime reads every strategy field into module globals. Credentials always come from the `prod` block, then `client.get_account()` validates them before any loop starts. Binance US is selected only by changing client TLD. Live mode waits 30 seconds unless `--notimeout` bypasses it. Sources: [`helpers/parameters.py`](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/helpers/parameters.py#L5-L23), [`helpers/handle_creds.py`](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/helpers/handle_creds.py#L4-L57), and [main bootstrap](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L462-L560).

`TEST_MODE` is paper simulation, not Binance Spot Testnet. Public prices and account validation still use mainnet client; buys receive fabricated order ID `0`, and order creation is skipped. Live and paper ledgers use different JSON filenames. Sources: [paper buy branch](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L292-L351) and [ledger selection](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L533-L553).

### 2. Market discovery and filtering

Each sample calls `get_all_tickers()`. With a custom list, a symbol is accepted when any configured base ticker plus `PAIR_WITH` equals it. Without a custom list, code accepts any symbol containing `PAIR_WITH`, not strictly symbols whose quote asset equals it. `FIATS` entries are substring exclusions; checked-in exclusions remove four fiat pairs and symbols containing `DOWN` or `UP`. No exchange status, Spot permission, notional, or symbol filter is checked during discovery. Sources: [`get_price`](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L96-L121) and [market settings](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/config.yml#L17-L58).

Contrary to README wording, qualifying symbols are not sorted by volatility. They are inserted into a dictionary in Binance ticker-response order until capacity is reached, then bought in that insertion order. Sources: [qualification/capacity path](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L149-L196) and [buy iteration](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L292-L351).

### 3. Volatility/momentum detector

Price history is a circular array sized `TIME_DIFFERENCE * RECHECK_INTERVAL`. A sample is taken every nominal `TIME_DIFFERENCE / RECHECK_INTERVAL` minutes. For each symbol, code finds minimum and maximum ticker price in populated history, assigns positive direction when minimum occurred before maximum and negative direction otherwise, then triggers only when that directed range is strictly greater than `CHANGE_IN_PRICE`. This is not first-price-to-last-price momentum. During warm-up, it operates on fewer samples than configured lookback. Sources: [history construction](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L533-L544) and [sampling/detector](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L124-L180).

Per-symbol cooldown starts when a symbol first qualifies, even if capacity prevents purchase, and blocks that symbol for one `TIME_DIFFERENCE`. A sale resets cooldown again. Sources: [entry cooldown](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L158-L174) and [sale cooldown](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L402-L413).

### 4. External signals and modules

Every `signals/*.exs` file is a newline-separated symbol list. Main loop consumes all such files, deletes them, and merges symbols as synthetic qualifying entries subject to existing-position and capacity checks. This is a filesystem message bus without locking or acknowledgement. Sources: [signal file contract](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/signals/readme.md#L1-L5) and [consumer](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L185-L214).

Configured modules are dynamically imported and run as daemon threads. Default modules are:

- `pausebotmod`: checks TradingView TA for BTCUSDT on one-minute interval every minute. At least 7 moving-average `SELL` values creates `signals/paused.exc`; otherwise it removes that file. [`pausebotmod.py`](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/pausebotmod.py#L6-L57)
- `signalsamplemod`: checks listed symbols using TradingView TA on one- and five-minute intervals every four minutes. Both summaries need at least 18 `BUY` indicators; matches are written to `signals/signalsample.exs`. [`signalsamplemod.py`](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/signalsamplemod.py#L11-L97)
- Optional `custsignalmod`: requires two of `MACD`, `Stoch.RSI`, and `Mom`, plus both `EMA10` and `EMA20`, to report `BUY` on a five-minute interval. [`custsignalmod.py`](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/custsignalmod.py#L13-L84)

Main pause behavior is entry-only. While `paused.exc` exists, new buys block, but stop-loss/take-profit checks and price-history sampling continue. Startup deletes any existing pause marker before threads start, so pause state is not durable. Sources: [pause loop](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L217-L249) and [startup cleanup/thread launch](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L562-L589).

### 5. Position sizing and buys

`QUANTITY` is quote-currency budget per trade. Code divides it by last sampled price to create base quantity. It assumes `get_symbol_info(symbol).filters[2]` is step-size filter, derives decimal precision by locating `1` in `stepSize`, then formats/rounds quantity. It does not validate minimum notional or all current exchange filters. Source: [`convert_volume`](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L252-L289).

Live buy uses a market order with base `quantity`. After submission, code requests the most recent order for that symbol, not submitted order ID, and retries forever once per second while Binance returns an empty list. Stored entry price and quantity come from pre-order market sample and requested amount, not actual fills or commissions. Sources: [live buy](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L292-L351) and [portfolio record](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L426-L445).

### 6. Stop loss, take profit, and trailing behavior

Each position starts with `stop_loss = -STOP_LOSS` and `take_profit = TAKE_PROFIT`, both percentages from stored entry price. With trailing disabled, price strictly below stop or strictly above profit target triggers a market sell. With trailing enabled, crossing take profit does not sell: next target becomes current percentage gain plus `TRAILING_TAKE_PROFIT`, and stop becomes that target minus `TRAILING_STOP_LOSS`; loop then waits for another cycle. Stop-loss selling remains active in trailing mode. Sources: [position initialization](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L426-L445) and [sell/trailing logic](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L354-L423).

Sells use stored base quantity. On exception, position remains and next loop can retry. In paper mode, order submission is skipped but position is treated as sold. Session percentage profit is updated only inside `if LOG_TRADES`, so disabling trade logs also disables session-profit accumulation. Fee reporting subtracts two configured percentage fees from price change; ledger does not reconcile actual commissions. Source: [sell path and accounting](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L382-L423).

### 7. Persistence and recovery

Open positions persist in `coins_bought.json`, or `test_coins_bought.json` in paper mode. File is loaded on startup and rewritten after portfolio mutations. No price history, cooldowns, pause state, session P&L, module state, order intent, or pending/unknown order is persisted. Because JSON write occurs only after order submission and subsequent order query, a process crash in between can leave live holdings untracked. Sources: [ledger initialization/load](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L533-L553) and [ledger writes](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L426-L454).

Separate utility market-sells every JSON-tracked holding and deletes ledger afterward; it has no paper/live confirmation gate. This behavior should not be copied into UI without explicit destructive confirmation and reconciliation. Source: [`utilities/sell-remaining-coins.py`](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/utilities/sell-remaining-coins.py#L55-L87).

### 8. Scheduling and concurrency

Trading loop is one infinite, sequential loop: wait/sample, discover/buy, update JSON, evaluate/sell, update JSON. Only signal modules use daemon threads, started two seconds apart. There is no shared-state lock; modules coordinate via files. Sources: [thread launch](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L576-L589) and [main loop](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L591-L606).

Configured timing is coupled: history length is `TIME_DIFFERENCE * RECHECK_INTERVAL`, while sample/check delay is `TIME_DIFFERENCE / RECHECK_INTERVAL`. A two-minute lookback with ten rechecks produces a nominal 12-second loop. The sleep uses `BNB + PAIR_WITH` as reference symbol, so missing that symbol can break timing. Sources: [wait logic](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L124-L147) and [history sizing](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L539-L544).

### 9. Errors, retries, logs, and notifications

Top-level loop catches only request `ReadTimeout` and `ConnectionError`, increments counters, and loops without explicit exponential backoff. Other uncaught exceptions stop process. Buy and sell paths catch broad exceptions and print them; order lookup can retry forever. API validation has messages for key/IP/TLD/permission and clock errors. Sources: [main retry loop](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L591-L606), [buy retry](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L316-L345), and [credential diagnostics](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/helpers/handle_creds.py#L19-L57).

Output is timestamped console text plus optional append-only trade file. No email, push, webhook, or chat notification adapter exists. Sources: [stdout/log writer](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L69-L93) and [trade log](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L457-L460).

Official Binance documentation says HTTP 5xx/order timeouts can have unknown execution status, requires status query rather than blind resubmission, and requires backoff using `Retry-After` after 429 to avoid 418 IP bans. Those requirements expose upstream's missing order idempotency and rate-limit handling. [Official Binance REST API information](https://developers.binance.com/en/docs/products/spot/rest-api).

### 10. Security assumptions

Secrets live in local YAML under `prod`; `.gitignore` excludes `creds.yml` and JSON ledgers. Upstream validates account access but does not inspect withdrawal/transfer permissions, IP restriction, dedicated-account isolation, or maximum order budget before enabling live trading. `--notimeout` removes its only live-start delay. Sources: [`creds.example.yml`](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/creds.example.yml#L1-L12), [`.gitignore`](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/.gitignore#L1-L13), [key validation](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/helpers/handle_creds.py#L19-L57), and [live delay](https://github.com/CyberPunkMetalHead/Binance-volatility-trading-bot/blob/c91fcdb016987676fd803041627d966385f23249/Binance%20Detect%20Moonings.py#L555-L560).

Official Binance documentation says API keys and secrets are sensitive, `TRADE` permission is separately enabled, and permissions can be split across keys. Current app's server-only secrets, trusted-IP requirement, disabled withdrawal/transfer requirement, real-balance check, and live order ceilings are stronger and should remain. [Official Binance REST API information](https://developers.binance.com/en/docs/products/spot/rest-api), [current start policy](../../src/server/modules/trading/application/mainnet-live-start-policy.ts#L14-L42), [current env schema](../../astro.config.ts#L10-L26).

## Gap table against current app

| Capability | Upstream audited behavior | Current local behavior | Assessment / required action |
|---|---|---|---|
| Strategy defaults | Checked-in config uses 10%/2m/15/SL5/TP0.8, not README example | Uses README example 3%/5m/100/SL3/TP6 | Expose named presets; do not call current defaults "upstream parity." |
| Pair currency | `PAIR_WITH` configurable | USDT-only validation and market adapter | MVP limitation acceptable; model quote asset now so future exchange/pair adapters remain clean. |
| Auto universe | All substring-matching pairs, or custom ticker file | Top 12 by 24h quote volume with stronger fiat/stable/leveraged exclusions | Add `all eligible`, `liquid leaders`, and `watchlist` policies. Keep safer eligibility filtering. [`binance-market-data.ts`](../../src/server/modules/trading/adapters/binance-market-data.ts#L76-L115) |
| Momentum | Directed min/max range over rolling ticker samples | First 1m candle open to last close | Material mismatch. Add upstream-compatible detector as separate strategy. [`binance-market-data.ts`](../../src/server/modules/trading/adapters/binance-market-data.ts#L90-L104) |
| Candidate choice | First qualifying ticker-response entries | Sorts by descending momentum | Current ranking better matches README intent. Keep as "ranked momentum" strategy, separate from exact compatibility. [`trading-engine.ts`](../../src/server/modules/trading/application/trading-engine.ts#L273-L293) |
| Cooldown | One lookback after signal and again after sale | None | Add durable per-symbol cooldown. |
| External signal bus | Consumes/deletes `.exs` files | None | Add typed `SignalSourcePort`; do not reproduce race-prone files as core domain. |
| Market guard/pause module | BTCUSDT TradingView MA guard blocks entries only | User pause stops all cycles and leaves positions unmonitored | Critical gap: entry automation and exit supervision need separate states. [`trading-engine.ts`](../../src/server/modules/trading/application/trading-engine.ts#L139-L153) |
| Custom TA signals | TradingView 1m/5m summary module and optional oscillator/EMA module | None | Add provider-neutral signal evaluators; prefer Binance candles over unofficial TradingView dependency. |
| Position sizing | Quote budget converted to rounded base quantity | `quoteOrderQty` buy with actual fills; mainnet cap | Current execution is safer. Retain. [`binance-testnet-execution.ts`](../../src/server/modules/trading/adapters/binance-testnet-execution.ts#L65-L137) |
| Symbol rules | Fragile `filters[2]` step-size assumption | Sell reads `MARKET_LOT_SIZE` or `LOT_SIZE`; buy relies on Binance `quoteOrderQty` validation | Add complete cached exchange-info eligibility and notional checks. [`binance-mainnet-execution.ts`](../../src/server/modules/trading/adapters/binance-mainnet-execution.ts#L28-L74) |
| Fills and fees | Stores sampled price/requested quantity; estimated fee | Uses returned cumulative quote/base and base/quote commissions | Current implementation stronger; extend commission handling for third-asset fees. [`binance-testnet-execution.ts`](../../src/server/modules/trading/adapters/binance-testnet-execution.ts#L214-L244) |
| Fixed SL/TP | Supported | Supported | Present. Current comparison uses inclusive threshold versus upstream strict comparison. [`trading-policy.ts`](../../src/server/modules/trading/domain/trading-policy.ts#L13-L19) |
| Trailing exit | Stateful target and stop ratchet | Missing | Add per-position trailing state and persist it. |
| Session loss limit | Missing | Equity drawdown halts entries and retries liquidations | Current safety feature is stronger. Retain. [`trading-engine.ts`](../../src/server/modules/trading/application/trading-engine.ts#L320-L341) |
| Paused position exits | Continue | Stop completely | P0 live-risk defect relative to upstream. Exit supervisor must continue until holdings are flat or explicitly unmanaged. |
| Position persistence | JSON open-position ledger | In-memory runtime only; browser stores start preference for 24 hours | P0 blocker. Browser toggle is not trade-state recovery. [`trading-engine.ts`](../../src/server/modules/trading/application/trading-engine.ts#L50-L71), [`automation-preference.ts`](../../src/features/trading/automation-preference.ts#L1-L35) |
| Order uncertainty | No idempotency/reconciliation | Client order IDs plus in-memory reconciliation | Better, but pending order map disappears on restart. Persist intents and reconcile before new orders. [`binance-testnet-execution.ts`](../../src/server/modules/trading/adapters/binance-testnet-execution.ts#L71-L180) |
| Test modes | Paper simulation against mainnet API/account | Separate paper, Binance Spot Testnet, mainnet read-only, and guarded mainnet live | Current design is stronger. Retain. [`trading-runtime.ts`](../../src/server/bootstrap/trading-runtime.ts#L29-L62) |
| Check cadence | Configurable lookback/recheck ratio | Fixed one-minute engine cycle | Add validated scan/exit cadence; exits may need faster cadence than entries. [`trading-runtime.ts`](../../src/server/bootstrap/trading-runtime.ts#L52-L62) |
| Error handling | Narrow top-level retry, no rate backoff | Failed cycle activity and pending-order reconciliation; no durable retry/backoff state | Add categorized retry policy, jitter, 429 `Retry-After`, circuit breaker, and durable unknown-order state. [`trading-engine.ts`](../../src/server/modules/trading/application/trading-engine.ts#L195-L202) |
| Observability | Console plus optional trade file | UI activity feed and AI companion | Add structured durable audit events and urgent exit/order alerts; AI must stay read-only to execution. |
| Live security | Local YAML plus basic key check | Server-only env, IP/read/trade permission checks, withdrawal/transfer rejection, balance check, live cap | Current app is materially safer. Never regress to upstream security model. [`mainnet-live-start-policy.ts`](../../src/server/modules/trading/application/mainnet-live-start-policy.ts#L14-L42) |

## Prioritized compatibility plan

### P0 - make live trading recoverable before making strategy broader

1. **Durable trading repository.** Add a `TradingStateRepository` port with local SQLite adapter. Persist session state, position cost basis, trailing fields, cooldowns, order intents, client order IDs, fills, and audit events transactionally.
2. **Boot reconciliation gate.** On process startup, remain paused; query Binance balances/open orders/order history, reconcile every durable intent, and refuse new entries while any holding or order is ambiguous. Current "fresh runtime found non-USDT assets" rejection is safe but not recovery.
3. **Separate entry control from exit supervision.** `Start/Pause` controls new entries. Exit supervisor continues price checks, fixed/trailing exits, loss-limit liquidation, and uncertain-order reconciliation whenever tracked holdings exist. UI must say "Entries paused; exits protected."
4. **Complete exchange-rule service.** Cache exchange info and enforce symbol status, Spot permission, quote/base assets, lot/market-lot size, minimum/maximum notional, precision, and order-type support before submitting. Refresh cache after filter errors.
5. **Durable idempotency and retry.** Persist intent before POST, use stable `newClientOrderId`, query by that ID after network/5xx ambiguity, obey `Retry-After` for 429, add bounded exponential backoff with jitter, and surface terminal failures. Binance explicitly treats 5xx as potentially successful and requires status checking. [Official REST rules](https://developers.binance.com/en/docs/products/spot/rest-api).
6. **Fault-driven tests.** Cover crash after request/before response, crash after fill/before local commit, partial API outage, stale market data, third-asset commission, filter changes, insufficient funds, 429/418, and failed loss-limit exits in paper and Spot Testnet. Mainnet remains capped until these pass.

### P1 - port upstream capabilities behind clean domain seams

7. **Strategy port and named presets.** Add `EntryStrategy` with two implementations:
   - `UpstreamDirectedRange`: sampled rolling window, min/max time direction, strict threshold, optional exact compatibility ordering.
   - `RankedMomentum`: current candle-based signal and descending rank.
   Preserve both audited `config.yml` preset and README example preset. Never silently conflate them.
8. **Universe policies.** Add `AllEligibleUsdt`, `LiquidLeaders(limit)`, and `Watchlist`. Discover eligibility from exchange info. For broad universe, use efficient bulk/stream market data instead of one REST kline request per symbol per cycle.
9. **Durable cooldown.** Model cooldown reason and expiry. Decide deliberately whether capacity-rejected signals should cool down; upstream does, but this likely loses opportunities.
10. **Trailing exit policy.** Store peak/current thresholds per position. Implement upstream-compatible step ratchet, plus conventional peak-following trailing stop as separate selectable policy. Test price gaps and restart restoration.
11. **Signal source and entry guard ports.** Replace `.exs` transport with typed, timestamped, idempotent signals. Initial modules can calculate BTC regime and multi-timeframe indicators from Binance candles. Reject stale signals; isolate provider failure from exit protection.
12. **Independent cadences.** Configure entry sampling, entry evaluation, and exit monitoring separately. Validate API weight budget and coalesce overlapping cycles.

### P2 - power and operations

13. **Backtest/replay harness.** Feed recorded candles/tickers through same domain strategies, include fees/slippage, and compare presets before live use. No strategy should be described as profitable without evidence.
14. **Structured observability.** Durable events, cycle latency, stale-data age, request-weight headers, order state, reconciliation state, realized/unrealized P&L, and alert adapter for order ambiguity or failed exits.
15. **Operator controls.** Add explicit `Pause entries`, `Resume entries`, and confirmed `Flatten managed positions`; never provide upstream utility's unconditional sell-and-delete semantics.
16. **Exchange expansion.** Keep `MarketDataPort`, `ExecutionPort`, `AccountObservationPort`, and new repository/strategy/signal ports exchange-neutral. Put Binance translation and filters only in adapters.

## Acceptance target for "upstream-compatible" label

Compatibility should mean automated fixtures prove same decisions for the same sampled prices and configuration:

- same eligible symbols after declared filtering policy;
- same directed min/max percentage and strict threshold result;
- same `MAX_COINS` capacity behavior and cooldown timing;
- same external signal merge semantics where compatibility mode is chosen;
- same initial and ratcheted stop/take-profit thresholds;
- same entry-only pause semantics while exits remain supervised;
- deterministic recovery after restart with no duplicate live order.

Last item improves upstream rather than reproducing it. Without durable recovery and exit supervision, broader scanning and more signals increase risk rather than power.
