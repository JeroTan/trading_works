/// <reference types="astro/client" />

interface ImportMetaEnv {
  readonly BINANCE_EXECUTION_MODE?: 'paper' | 'testnet';
  readonly BINANCE_API_KEY?: string;
  readonly BINANCE_API_SECRET?: string;
  readonly CLOUDFLARE_ACCOUNT_ID?: string;
  readonly CLOUDFLARE_API_TOKEN?: string;
  readonly CLOUDFLARE_AI_MODEL?: string;
  readonly AI_REVIEW_INTERVAL_MS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
