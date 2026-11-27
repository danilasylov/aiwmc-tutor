// Общие пути и атомарная запись JSON.
import { writeFileSync, renameSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DATA = join(ROOT, 'public', 'data');
export const BOOKS = join(DATA, 'books');
export const LIBRARY = join(DATA, 'library.json');

export const bookDir = (id) => join(BOOKS, id);
export const bookSrcDir = (id) => join(BOOKS, id, 'src');

export const chapterId = (index) => `ch-${String(index + 1).padStart(3, '0')}`;

/** Запись через временный файл: читалка никогда не увидит наполовину записанный JSON. */
export function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(value));
  renameSync(tmp, path);
}

export function readJson(path, fallback = null) {
  if (!existsSync(path)) return fallback;
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return fallback;
  }
}
