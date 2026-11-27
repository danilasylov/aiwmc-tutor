import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT } from './lib/paths.mjs';

process.chdir(ROOT);
const localEnv = join(ROOT, '.env.local');
const template = await readFile(join(ROOT, '.env.example'), 'utf8');
const settings = template.replace(/^AUTH_SECRET=.*$/m, 'AUTH_SECRET=' + randomBytes(32).toString('hex'));

try {
  await writeFile(localEnv, settings, { flag: 'wx', mode: 0o600 });
  console.log('Создан .env.local с локальными настройками');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
}

process.loadEnvFile(localEnv);
await import('./prepare-wikdict.mjs');
