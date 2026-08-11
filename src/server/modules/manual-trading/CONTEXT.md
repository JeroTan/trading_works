# Manual Trading

Language for Operator-requested coin conversions prepared through Companion before any Order capability exists.

## Language

**Manual Trade Proposal**:
A short-lived, structured preview of source coin, destination coin, and requested source amount. It cannot move money.
_Avoid_: Order, trade, AI command

**Source Amount**:
Either one positive quantity of Source Coin or all available Source Coin.
_Avoid_: Position size, quote amount

**Proposal Confirmation**:
Operator approval of one Manual Trade Proposal. Tool-only phase records approval but cannot submit an Order.
_Avoid_: AI approval, automatic execution

**Proposal Cancellation**:
Operator rejection that permanently closes one Manual Trade Proposal.
_Avoid_: Order cancellation
