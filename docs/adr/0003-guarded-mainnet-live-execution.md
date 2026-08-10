---
status: accepted
---

# Allow guarded Binance mainnet live execution

Trading Works supports explicit `mainnet-live` execution because real automated Spot Orders are core product behavior. Live Start synchronizes free Spot USDT and requires trusted-IP restriction, read and Spot-trade permissions, disabled withdrawals/transfers, sufficient capital, no untracked Spot assets after process restart, stable client Order IDs, ambiguous-outcome reconciliation, and server-enforced ceilings for Order size, concurrent Positions, and Loss Limit. App never transfers funds, and verification never submits a production Order.
