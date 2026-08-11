# Manual Trading

Language for Operator-requested coin conversions prepared through Companion and executed only after confirmation.

## Language

**Manual Trade Proposal**:
A short-lived, structured preview of source coin, destination coin, and requested source amount. Preparing it cannot move money.
_Avoid_: Order, trade, AI command

**Source Amount**:
Either one positive quantity of Source Coin or all available Source Coin.
_Avoid_: Position size, quote amount

**Proposal Confirmation**:
Operator approval that submits one validated Manual Trade. Confirmation is single-use and serialized with automatic trading activity.
_Avoid_: AI approval, automatic execution

**Proposal Cancellation**:
Operator rejection that permanently closes one Manual Trade Proposal.
_Avoid_: Order cancellation

**Manual Trade**:
One confirmed conversion between a coin and USDT. A successful buy becomes a managed Position; a successful sell reduces or closes that Position.
_Avoid_: AI trade, autonomous trade

**Manual Trade Fill**:
Binance or simulated confirmation of amount spent, amount received, price, and time.
_Avoid_: Proposal approval, estimate
