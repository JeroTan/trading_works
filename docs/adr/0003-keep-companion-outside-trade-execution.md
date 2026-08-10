# Keep Companion outside trade execution

Trading decisions and risk enforcement remain deterministic inside Automated Trading. Companion may use LangGraph and Cloudflare AI only for read-only inspections; it cannot configure a Trading Session, place Orders, or transfer money. This rejects a `GraphTrade` design in exchange for auditable safety and prevents model or AI-provider failures from changing execution behavior.
