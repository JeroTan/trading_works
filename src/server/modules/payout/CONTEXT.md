# Payout

Language for preparing realized profit for an external destination without coupling application rules to provider formats.

## Language

**Payout**:
An outbound movement of eligible realized profit to a Payout Recipient.
_Avoid_: Deposit, income setting, transaction

**Payout Destination**:
The provider or rail selected to receive a Payout: Binance, Maya, GCash, or card.
_Avoid_: Income wallet, linked money

**Payout Instruction**:
Canonical destination, money, and recipient details describing a requested Payout before provider translation.
_Avoid_: Provider payload, wallet command

**Payout Recipient**:
The account, wallet address, phone number, or card reference intended to receive a Payout.
_Avoid_: Depositor, Operator, account owner

**Transfer Preview**:
The provider-shaped representation of a Payout Instruction produced before transfer execution.
_Avoid_: Receipt, completed transaction

**Payout Receipt**:
Confirmation that a wallet provider accepted a transfer request; it does not by itself prove final settlement.
_Avoid_: Transfer Preview, guaranteed settlement
