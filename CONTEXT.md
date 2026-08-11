# Automated Trading

Language for configuring and running an automated spot-trading session while keeping execution and risk behavior understandable to a beginner.

## Roles

**Operator**:
The person who configures, starts, pauses, and observes a Trading Session.
_Avoid_: Trader, user, depositor

## Session and execution

**Trading Session**:
A durable automation lifecycle that owns Entry Automation, Exit Supervision, Positions, Orders, cash, and risk state.
_Avoid_: Bot process, trader, GraphTrade

**Entry Automation**:
The running-only capability that scans eligible markets and may open new Positions. Pausing disables this capability without disabling Exit Supervision.
_Avoid_: Bot on, whole-session monitoring

**Exit Supervisor**:
The close-only capability that monitors managed Positions and reconciles uncertain Orders while Entry Automation is paused or halted.
_Avoid_: Background bot, pause override

**Execution Mode**:
The configured Order capability: simulated paper fills, Binance Spot Testnet fills, mainnet read-only observation, or mainnet live Orders using real Spot funds.
_Avoid_: Test mode, live mode

**Account Observation**:
A timestamped view of production Binance free/total Spot USDT, Funding USDT, material Spot holdings, and API safeguards. Exchange-minimum dust is observed but does not count as an unreconciled holding. It informs live readiness but never authorizes an Order or transfer.
_Avoid_: Session balance, portfolio equity, execution balance

**Trading Capital**:
Free production Spot USDT synchronized into a mainnet live Trading Session immediately before Start.
_Avoid_: Funding balance, wallet total, simulated cash

**Paper Trade**:
A simulated Order Fill produced from market data without reaching an exchange account.
_Avoid_: Fake order, demo order

**Order**:
A request to buy or sell one market through the configured Execution Mode.
_Avoid_: Transaction, position

**Order Fill**:
Confirmed execution of an Order, including filled quantity, price, and time.
_Avoid_: Transaction result, trade request

**Order Intent**:
A durable record written before an exchange Order request and retained until its outcome is reconciled and committed to Trading Session state.
_Avoid_: Pending request, retry record

**Position**:
An open market exposure created by a buy Order Fill and closed by a sell Order Fill.
_Avoid_: Order, coin, holding record

## Strategy and risk

**Trading Strategy**:
The configured market-selection, entry, exit, sizing, and capacity rules applied by a Trading Session.
_Avoid_: AI trader, GraphTrade, agent strategy

**Fixed Sizing**:
An Entry Sizing mode that uses the Operator's configured Order Amount for each new Position.
_Avoid_: Manual trade, fixed coin quantity

**Dynamic Sizing**:
An Entry Sizing mode that uses one third of current Session Cash for the next Position. It may rise to an exchange's minimum tradable Order Amount only when that minimum remains within available Session Cash and the configured Order Amount ceiling.
_Avoid_: AI sizing, unlimited compounding

**Momentum Trigger**:
The minimum positive Directed Range that makes an eligible market an entry candidate.
_Avoid_: Buy signal, AI signal

**Directed Range**:
The percentage span between rolling-window minimum and maximum prices, positive only when minimum occurred before maximum and negative when price moved downward.
_Avoid_: Candle momentum, 24-hour change

**Volatility Cooldown**:
A per-market exclusion period lasting one lookback window after a qualifying trigger or Position close.
_Avoid_: Rate limit, exchange cooldown

**Loss Limit**:
The maximum permitted decrease from a Trading Session's starting equity; reaching it halts new entries and closes open Positions. Failed exits remain under close-only retry.
_Avoid_: Losing threshold, stop loss

**Stop Loss**:
The price decline from a Position's entry that triggers its exit without halting the whole Trading Session.
_Avoid_: Loss Limit

**Take Profit**:
The price increase from a Position's entry that triggers its profitable exit.
_Avoid_: Income target

**Trailing Exit**:
A step-ratcheted Position exit whose next profit threshold and protective stop advance after price crosses the current Take Profit.
_Avoid_: Fixed Take Profit, AI exit

**Profit Guard**:
An early protective exit that arms after a Position gains enough to clear normal price noise, then raises its sell floor above entry before the full Take Profit is reached.
_Avoid_: Guaranteed profit, break-even guarantee, Trailing Exit

**Auto Universe**:
All eligible Binance USDT Spot markets that are trading, support MARKET Orders, and pass stablecoin and leveraged-token exclusions.
_Avoid_: All coins, auto coins

**Watchlist**:
The Operator-selected markets considered when Auto Universe is off.
_Avoid_: Coin selection, favorites

**Realized P&L**:
The accumulated gain or loss from closed Positions in the current Trading Session.
_Avoid_: Income, wallet balance

**Session Cash**:
A durable quote balance used by a Trading Session; mainnet live synchronizes it from free Spot USDT before Start.
_Avoid_: Wallet balance, Binance balance, available balance

**Equity**:
Current cash plus marked value of open Positions.
_Avoid_: Cash balance, payout balance

## Display

**Display Currency**:
The fiat unit used to show converted values without changing the quote asset used for trading.
_Avoid_: Main money, trading currency
