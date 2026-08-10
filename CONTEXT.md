# Automated Trading

Language for configuring, running, and understanding an automated spot-trading session.

## Language

**Trading Session**:
A continuous attempt to monitor eligible markets and place trades until paused or halted by a safety rule.
_Avoid_: Bot process, automation process

**Execution Mode**:
The environment where orders are filled: simulated paper trading or Binance Spot Testnet.
_Avoid_: Test mode, live mode

**Paper Trade**:
A simulated order filled against market data without reaching an exchange account.
_Avoid_: Fake order, demo order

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
The user-selected markets considered when Auto Universe is off.
_Avoid_: Coin selection, favorites

**Payout Destination**:
The wallet or payment destination chosen to receive realized profit after settlement becomes available.
_Avoid_: Income wallet, linked money

**Insight**:
A plain-language observation about current market data, risk, or Trading Session activity.
_Avoid_: Advice, signal

**Display Currency**:
The fiat unit used to show converted values without changing the quote asset used for trading.
_Avoid_: Main money, trading currency
