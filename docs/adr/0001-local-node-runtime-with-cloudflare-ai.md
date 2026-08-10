# Run locally on Node and call Cloudflare AI through REST

Trading Works uses Astro's standalone Node adapter for its long-running Trading Session and calls Cloudflare Workers AI through its OpenAI-compatible REST endpoint. This deliberately avoids Cloudflare Worker deployment for the MVP while preserving Cloudflare-hosted `@cf/openai/gpt-oss-120b`; changing to an edge runtime later requires replacing process-local scheduling and state.
