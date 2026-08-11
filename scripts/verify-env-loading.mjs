import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HOST = '127.0.0.1';
const TIMEOUT_MS = 20_000;
const ASTRO_ENV_KEYS = [
  'AI_REVIEW_INTERVAL_MS',
  'BINANCE_API_KEY',
  'BINANCE_API_SECRET',
  'BINANCE_EXECUTION_MODE',
  'BINANCE_LIVE_MAX_ORDER_USDT',
  'CLOUDFLARE_ACCOUNT_ID',
  'CLOUDFLARE_AI_MODEL',
  'CLOUDFLARE_API_TOKEN',
  'SHADOW_PULLBACK_COST_BPS',
  'TRADING_RUNTIME_DB_PATH',
];

const port = await findAvailablePort();
const temporaryDirectory = await mkdtemp(join(tmpdir(), 'trading-works-env-'));
const childEnv = { ...process.env };
for (const key of ASTRO_ENV_KEYS) delete childEnv[key];
childEnv.ASTRO_DEV_BACKGROUND = '1';
childEnv.TRADING_RUNTIME_DB_PATH = join(temporaryDirectory, 'runtime.sqlite');

const astroCli = fileURLToPath(new URL('../node_modules/astro/bin/astro.mjs', import.meta.url));
const child = spawn(
  process.execPath,
  [astroCli, 'dev', '--ignore-lock', '--mode', 'env-regression', '--host', HOST, '--port', String(port)],
  { env: childEnv, stdio: ['ignore', 'pipe', 'pipe'] },
);

let output = '';
child.stdout.on('data', (chunk) => {
  output += chunk.toString();
});
child.stderr.on('data', (chunk) => {
  output += chunk.toString();
});

try {
  const status = await waitForStatus(`http://${HOST}:${port}/api/companion/status`);
  assert(status.configured === true, `expected configured=true, received ${String(status.configured)}`);
  assert(status.model === '@cf/openai/gpt-oss-120b', `unexpected model ${String(status.model)}`);
  assert(status.reviewIntervalMs === 60_000, `unexpected review interval ${String(status.reviewIntervalMs)}`);
  const research = await fetchJson(`http://${HOST}:${port}/api/strategy-research/pullback`);
  assert(research.costBps === 42, `unexpected strategy-test cost ${String(research.costBps)}`);
  const rejectedUpdate = await fetch(`http://${HOST}:${port}/api/strategy-research/pullback`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled: false, unexpected: true }),
  });
  assert(rejectedUpdate.status === 400, `unexpected invalid strategy-test update status ${rejectedUpdate.status}`);
  const disabledResearch = await fetchJson(`http://${HOST}:${port}/api/strategy-research/pullback`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled: false }),
  });
  assert(disabledResearch.enabled === false, 'strategy-test Off setting was not saved');
  console.log('Astro .env runtime boundary: passed');
} catch (error) {
  const diagnostic = output.trim().slice(-4_000);
  throw new Error(`${error instanceof Error ? error.message : String(error)}\n${diagnostic}`.trim());
} finally {
  await stopChild(child);
  await rm(temporaryDirectory, { recursive: true, force: true });
}

async function waitForStatus(url) {
  const deadline = Date.now() + TIMEOUT_MS;
  let lastError;

  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Astro exited with code ${child.exitCode}`);
    try {
      const response = await fetch(url);
      if (response.ok) return response.json();
      lastError = new Error(`status endpoint returned HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await delay(150);
  }

  throw new Error(`status endpoint did not become ready: ${lastError instanceof Error ? lastError.message : 'timeout'}`);
}

async function fetchJson(url, init) {
  const response = await fetch(url, init);
  if (!response.ok) throw new Error(`endpoint returned HTTP ${response.status}`);
  return response.json();
}

function findAvailablePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.once('error', reject);
    server.listen(0, HOST, () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close();
        reject(new Error('could not allocate integration-test port'));
        return;
      }
      server.close((error) => (error ? reject(error) : resolve(address.port)));
    });
  });
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function stopChild(target) {
  if (target.exitCode !== null) return;
  let exited = once(target, 'exit');
  target.kill();
  await Promise.race([exited, delay(2_000)]);
  if (target.exitCode !== null) return;
  exited = once(target, 'exit');
  target.kill('SIGKILL');
  await Promise.race([exited, delay(2_000)]);
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
