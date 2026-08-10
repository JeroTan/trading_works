import node from '@astrojs/node';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, envField } from 'astro/config';

export default defineConfig({
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  integrations: [react()],
  env: {
    schema: {
      BINANCE_EXECUTION_MODE: envField.enum({
        context: 'server',
        access: 'secret',
        values: ['paper', 'testnet', 'mainnet-readonly'],
        default: 'paper',
      }),
      BINANCE_API_KEY: envField.string({ context: 'server', access: 'secret', optional: true }),
      BINANCE_API_SECRET: envField.string({ context: 'server', access: 'secret', optional: true }),
      CLOUDFLARE_ACCOUNT_ID: envField.string({ context: 'server', access: 'secret', optional: true }),
      CLOUDFLARE_API_TOKEN: envField.string({ context: 'server', access: 'secret', optional: true }),
      CLOUDFLARE_AI_MODEL: envField.string({
        context: 'server',
        access: 'public',
        default: '@cf/openai/gpt-oss-120b',
      }),
      AI_REVIEW_INTERVAL_MS: envField.number({
        context: 'server',
        access: 'public',
        default: 5 * 60_000,
        min: 60_000,
        max: 60 * 60_000,
        int: true,
      }),
    },
  },
  vite: {
    plugins: [tailwindcss()],
  },
});
