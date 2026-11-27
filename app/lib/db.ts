import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { MIGRATIONS } from './migrations';

/**
 * Встроенный node:sqlite вместо better-sqlite3: это часть Node 24, а не нативный модуль,
 * который пришлось бы собирать под linux/amd64 и вручную докладывать в standalone-образ
 * (трассировщик Next .node-бинарники регулярно пропускает). Тот же модуль уже используется
 * в scripts/dict.mjs для WikDict.
 */

/** Строка результата запроса: node:sqlite отдаёт объекты с null-прототипом. */
export type Row = Record<string, string | number | bigint | null | Uint8Array>;

/** Что можно передать параметром: undefined и boolean node:sqlite биндить отказывается. */
export type Param = string | number | null;

declare global {
  var __aiwmcDb: DatabaseSync | undefined;
}

function open(): DatabaseSync {
  // turbopackIgnore обязателен. Без него Turbopack считает это динамическим обращением к
  // файловой системе и на всякий случай тащит в трассировку standalone-сборки весь проект —
  // включая public/ с текстами книг. Путь к базе — рантайм-настройка, а не ресурс сборки.
  const file = resolve(/* turbopackIgnore: true */ process.env.DATABASE_PATH || 'data/app.sqlite3');
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  // WAL: читатели не блокируют писателя. Для читалки, где на одну запись приходятся
  // десятки чтений, это разница между «работает» и «ждёт».
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('PRAGMA foreign_keys = ON');
  // NORMAL вместо FULL: при падении процесса теряется последняя транзакция, при падении
  // машины — тоже. Цена — на порядок меньше fsync. Для прогресса чтения размен верный.
  db.exec('PRAGMA synchronous = NORMAL');
  return db;
}

/**
 * Соединение живёт в globalThis, а не в модульной переменной: `next dev` перезагружает
 * модули на каждой правке, и без этого на каждый хот-релоад открывалось бы новое соединение.
 */
export function getDb(): DatabaseSync {
  if (!globalThis.__aiwmcDb) globalThis.__aiwmcDb = open();
  return globalThis.__aiwmcDb;
}

export function all(sql: string, ...params: Param[]): Row[] {
  return getDb().prepare(sql).all(...params) as Row[];
}

export function one(sql: string, ...params: Param[]): Row | null {
  return (getDb().prepare(sql).get(...params) as Row | undefined) ?? null;
}

export function run(sql: string, ...params: Param[]): void {
  getDb().prepare(sql).run(...params);
}

/** Несколько запросов одной транзакцией — либо всё, либо ничего. */
export function tx<T>(fn: () => T): T {
  const db = getDb();
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

/**
 * Применяет неприменённые миграции. Вызывается из instrumentation.ts — то есть один раз
 * при старте сервера и до того, как он начнёт принимать запросы. Контейнер один,
 * параллельного запуска миграций быть не может.
 */
export function migrate(): void {
  const db = getDb();
  db.exec(`CREATE TABLE IF NOT EXISTS _migrations (
    name TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL
  )`);
  const applied = new Set(
    (db.prepare('SELECT name FROM _migrations').all() as Row[]).map((r) => String(r.name))
  );
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.name)) continue;
    tx(() => {
      db.exec(migration.sql);
      db.prepare('INSERT INTO _migrations (name, applied_at) VALUES (?, ?)').run(
        migration.name,
        new Date().toISOString()
      );
    });
    console.log(`[db] применена миграция ${migration.name}`);
  }
}
