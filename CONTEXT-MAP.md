# Context Map

## Contexts

- [Automated Trading](./CONTEXT.md) — owns Trading Session lifecycle, strategy, Positions, Orders, and risk rules.
- [Companion](./src/server/modules/companion/CONTEXT.md) — explains current state through read-only inspections.
- [Payout](./src/server/modules/payout/CONTEXT.md) — translates a canonical Payout Instruction for a selected destination.

## Relationships

- **Automated Trading → Companion**: exposes current session and market observations for inspection; no command path returns from Companion to Trading.
- **Automated Trading → Payout**: shares selected Payout Destination and may later supply realized profit; MVP never transfers profit automatically.
- **Payout → Provider**: translates canonical money and recipient details into a provider-specific transfer preview before any wallet call.

`Payout Destination` is a small shared kernel between Automated Trading and Payout. All other models remain context-owned.
