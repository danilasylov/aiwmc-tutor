#!/usr/bin/env node
/**
 * Разовая уборка за старым поведением deleteUser(): до исправления удаление аккаунта
 * стирало строки в базе, но оставляло каталог storage/<userId>/ с главами, словарями и
 * обложками на диске навсегда. Этот скрипт находит такие осиротевшие каталоги — те, чьё
 * имя не встречается в users.id, — и удаляет их.
 *
 * По умолчанию НИЧЕГО НЕ УДАЛЯЕТ, только показывает список и сколько места освободится.
 * Чтобы удалить на самом деле, нужен явный флаг --yes.
 *
 *   node scripts/prune-storage.mjs                       # посмотреть
 *   node scripts/prune-storage.mjs --yes                  # удалить
 *
 * На сервере запускать внутри контейнера, чтобы пути и права совпали с приложением:
 *   node scripts/prune-storage.mjs
 *
 * Осторожно: каталог, которого нет в базе, для этого скрипта — мусор. Если однажды
 * появится второй источник данных в storage/, сначала научи скрипт про него.
 */
import { DatabaseSync } from 'node:sqlite';
import { existsSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const storageRoot = resolve(process.env.STORAGE_PATH ?? 'storage');
const dbPath = resolve(process.env.DATABASE_PATH ?? 'data/app.sqlite3');
const apply = process.argv.includes('--yes');

if (!existsSync(storageRoot)) {
  console.error(`Каталог хранилища не найден: ${storageRoot}`);
  process.exit(1);
}
if (!existsSync(dbPath)) {
  console.error(`База не найдена: ${dbPath}`);
  process.exit(1);
}

function dirBytes(dir) {
  let total = 0;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    total += st.isDirectory() ? dirBytes(p) : st.size;
  }
  return total;
}

function human(bytes) {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} ГБ`;
}

const db = new DatabaseSync(dbPath, { readOnly: true });
const known = new Set(db.prepare('SELECT id FROM users').all().map((r) => String(r.id)));

const orphans = readdirSync(storageRoot)
  .filter((name) => statSync(join(storageRoot, name)).isDirectory())
  .filter((name) => !known.has(name));

if (orphans.length === 0) {
  console.log(`Осиротевших каталогов нет. Аккаунтов в базе: ${known.size}.`);
  process.exit(0);
}

let freed = 0;
for (const name of orphans) {
  const path = join(storageRoot, name);
  const bytes = dirBytes(path);
  freed += bytes;
  console.log(`${apply ? 'удаляю' : 'нашёл '}  ${name}  ${human(bytes)}`);
  if (apply) rmSync(path, { recursive: true, force: true });
}

console.log(
  apply
    ? `\nУдалено каталогов: ${orphans.length}, освобождено ${human(freed)}.`
    : `\nНайдено каталогов: ${orphans.length}, занимают ${human(freed)}.\nЗапусти с --yes, чтобы удалить.`
);
