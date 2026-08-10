# Automated Trading

Language for configuring and running an automated spot-trading session while keeping execution and risk behavior understandable to a beginner.

## Roles

**Operator**:
The person who configures, starts, pauses, and observes a Trading Session.
_Avoid_: Trader, user, depositor

## Session and execution

**Trading Session**:
A continuous attempt to monitor eligible markets and place Orders until paused or halted by a safety rule.
_Avoid_: Bot process, trader, GraphTrade

**Execution Mode**:
The configured Order capability: simulated paper fills, Binance Spot Testnet fills, mainnet read-only observation, or mainnet live Orders using real Spot funds.
_Avoid_: Test mode, live mode

**Account Observation**:
A timestamped view of production Binance free/total Spot USDT, Funding USDT, other Spot holdings, and API safeguards. It informs live readiness but never authorizes an Order or transfer.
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

**Position**:
An open market exposure created by a buy Order Fill and closed by a sell Order Fill.
_Avoid_: Order, coin, holding record

## Strategy and risk

**Trading Strategy**:
The configured market-selection, entry, exit, sizing, and capacity rules applied by a Trading Session.
_Avoid_: AI trader, GraphTrade, agent strategy

**Momentum Trigger**:
The minimum short-window price increase that makes an eligible market an entry candidate.
_Avoid_: Buy signal, AI signal

**Loss Limit**:
The maximum permitted decrease from a Trading Session's starting equity; reaching it halts new entries and closes open Positions. Failed exits remain under close-only retry.
_Avoid_: Losing threshold, stop loss

**Stop Loss**:
The price decline from a Position's entry that triggers its exit without halting the whole Trading Session.
_Avoid_: Loss Limit

**Take Profit**:
The price increase from a Position's entry that triggers its profitable exit.
_Avoid_: Income target

**Auto Universe**:
An automatically selected set of the 12 most-liquid eligible Binance USDT spot pairs, excluding fiat, stable, and leveraged tokens.
_Avoid_: All coins, auto coins

**Watchlist**:
The Operator-selected markets considered when Auto Universe is off.
_Avoid_: Coin selection, favorites

**Realized P&L**:
The accumulated gain or loss from closed Positions in the current Trading Session.
_Avoid_: Income, wallet balance

**Session Cash**:
The process-local quote balance used by a paper or Spot Testnet Trading Session.
_Avoid_: Wallet balance, Binance balance, available balance

**Equity**:
Current cash plus marked value of open Positions.
_Avoid_: Cash balance, payout balance

## Display

**Display Currency**:
The fiat unit used to show converted values without changing the quote asset used for trading.
_Avoid_: Main money, trading currency
