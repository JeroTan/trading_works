---
status: superseded by ADR-0003
---

# Exclude Binance mainnet orders from MVP

MVP supports paper trading by default and Binance Spot Testnet when credentials are supplied. Mainnet order placement is excluded because a single-button autonomous workflow needs stronger onboarding, exchange-filter handling, audit storage, and explicit risk acknowledgement before it can safely control real funds.

Read-only mainnet Account Observation is allowed because it cannot place Orders or move funds. Runtime and UI must label it explicitly and keep mainnet execution locked.
