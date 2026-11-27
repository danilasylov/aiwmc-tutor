import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { createInterface } from 'node:readline';
import { ROOT } from './lib/paths.mjs';
import { createDictionary } from '../tests/e2e/fixtures.mjs';

const require = createRequire(import.meta.url);
const HOST = '127.0.0.1';
const nextCli = require.resolve('next/dist/bin/next');
const cancellation = new AbortController();

function interrupt() {
  cancellation.abort();
}

process.once('SIGINT', interrupt);
process.once('SIGTERM', interrupt);

async function runNode(args, env) {
  const child = spawn(process.execPath, args, {
    cwd: ROOT,
    env,
    stdio: 'inherit',
    signal: cancellation.signal,
  });
  const [exitCode, signal] = await once(child, 'close');
  if (exitCode !== 0) throw new Error(`${basename(args[0])} завершился с кодом ${exitCode ?? signal}`);
}

async function freePort() {
  const probe = createServer();
  probe.listen(0, HOST);
  await once(probe, 'listening');
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

function startApp(port, env) {
  const child = spawn(process.execPath, [nextCli, 'start', '--hostname', HOST, '--port', String(port)], {
    cwd: ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  // В логах остаются этапы запуска, ссылка передаётся только в тестовый процесс.
  const stdout = createInterface({ input: child.stdout });
  let invite;
  stdout.on('line', (line) => {
    const link = line.match(/Одноразовая ссылка первого входа:\s+(\S+)/)?.[1];
    if (link) invite = link;
    console.log(link ? line.replace(link, '[тестовая ссылка скрыта]') : line);
  });
  child.stderr.pipe(process.stderr, { end: false });
  let failure;
  child.once('error', (error) => { failure = error; });
  const closed = new Promise((resolve) => child.once('close', resolve));

  return {
    async ready(origin) {
      const deadline = AbortSignal.any([cancellation.signal, AbortSignal.timeout(30_000)]);
      while (!deadline.aborted) {
        if (failure) throw failure;
        if (child.exitCode !== null || child.signalCode !== null) throw new Error('Тестовый сервер завершился при запуске');
        if (invite) {
          const response = await fetch(new URL('/login', origin), {
            signal: AbortSignal.any([deadline, AbortSignal.timeout(1500)]),
          }).catch(() => null);
          if (response?.ok) return invite;
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      throw new Error('Тестовый сервер не успел создать приглашение и ответить на /login');
    },
    async stop() {
      child.kill('SIGTERM');
      const timer = setTimeout(() => child.kill('SIGKILL'), 5000).unref();
      try {
        await closed;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

const scratch = await mkdtemp(join(tmpdir(), 'aiwmc-e2e-'));
const epub = join(scratch, 'test.epub');
const env = {
  ...process.env,
  NODE_ENV: 'production',
  NEXT_TELEMETRY_DISABLED: '1',
  DATABASE_PATH: join(scratch, 'app.sqlite3'),
  STORAGE_PATH: join(scratch, 'storage'),
  WIKDICT_PATH: join(scratch, 'wikdict.sqlite3'),
  AUTH_SECRET: randomBytes(32).toString('hex'),
  ADMIN_LOGIN: '',
  DAHL_API_KEY: '',
  AI_ENGINE_URL: '',
  AI_ENGINE_SECRET: '',
  AI_MONTHLY_BUDGET_USD: '10',
};

let app;
try {
  createDictionary(env.WIKDICT_PATH);
  await runNode([join(ROOT, 'scripts/make-test-epub.mjs'), epub], env);
  await runNode([nextCli, 'build'], env);

  cancellation.signal.throwIfAborted();
  const port = await freePort();
  const origin = `http://${HOST}:${port}`;
  app = startApp(port, { ...env, ADMIN_LOGIN: 'tutor', APP_URL: origin });
  const invite = await app.ready(origin);
  await runNode([require.resolve('@playwright/test/cli'), 'test'], {
    ...env,
    AIWMC_E2E_URL: origin,
    AIWMC_E2E_INVITE: invite,
    AIWMC_E2E_EPUB: epub,
    AIWMC_E2E_DATABASE: env.DATABASE_PATH,
  });
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await app?.stop();
  await rm(scratch, { recursive: true, force: true, maxRetries: 3 });
}
