# Context Map

## Contexts

- [Automated Trading](./CONTEXT.md) — owns Trading Session lifecycle, strategy, Positions, Orders, and risk rules.
- [Companion](./src/server/modules/companion/CONTEXT.md) — explains current state through read-only inspections.
- [Payout](./src/server/modules/payout/CONTEXT.md) — translates a canonical Payout Instruction for a selected destination.
- [Strategy Research](./src/server/modules/strategy-research/CONTEXT.md) — records observation-only Strategy Tests without any Order capability.
- [Manual Trading](./src/server/modules/manual-trading/CONTEXT.md) — owns short-lived Manual Trade Proposals, Operator confirmation, and confirmed Spot conversions.

## Relationships

- **Automated Trading → Companion**: exposes current session and market observations for inspection; Companion itself cannot command Trading.
- **Automated Trading → Payout**: shares selected Payout Destination and may later supply realized profit; MVP never transfers profit automatically.
- **Payout → Provider**: translates canonical money and recipient details into a provider-specific transfer preview before any wallet call.
- **Automated Trading → Strategy Research**: exposes Auto Universe or Watchlist selection only; Strategy Research uses separate market data and returns no command path.
- **Companion → Manual Trading**: may prepare a structured Manual Trade Proposal but cannot confirm it.
- **Manual Trading → Automated Trading**: Operator confirmation requests one managed USDT-pair Order through Trading; resulting Position remains under existing safety exits.

`Payout Destination` is a small shared kernel between Automated Trading and Payout. All other models remain context-owned.
