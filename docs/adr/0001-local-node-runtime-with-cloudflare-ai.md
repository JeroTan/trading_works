# Run locally on Node and call Cloudflare AI through REST

Trading Works uses Astro's standalone Node adapter for its long-running Trading Session and calls Cloudflare Workers AI through its OpenAI-compatible REST endpoint. This deliberately avoids Cloudflare Worker deployment for the MVP while preserving Cloudflare-hosted `@cf/openai/gpt-oss-120b`; changing to an edge runtime later requires replacing process-local scheduling and state.

Astro's typed server environment schema owns configuration parsing and validation. Secrets remain runtime-only; local production startup loads `.env` when present, while host-provided environment variables keep precedence.
