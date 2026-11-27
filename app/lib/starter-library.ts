import { cpSync, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import catalog from '../../library/catalog.json';
import { PUBLIC_DIR } from './books';
import { getDb } from './db';

// Этот каталог содержит только книги из общей библиотеки. В рабочем хранилище
// остаётся отдельная копия, чтобы удаление книги и обновление словаря были локальными.
export function installStarterLibrary(): void {
  const db = getDb();
  const installed = db.prepare('SELECT 1 FROM installed_library_books WHERE fingerprint = ?');
  if (catalog.every((book) => installed.get(book.fingerprint))) return;

  const existing = db.prepare('SELECT 1 FROM books WHERE fingerprint = ? AND is_public = 1');
  const markInstalled = db.prepare('INSERT INTO installed_library_books (fingerprint) VALUES (?)');
  const insert = db.prepare(`
    INSERT INTO books (
      id, user_id, storage_dir, title, author, language, cover, chapters, words, first_chapter_id,
      fingerprint, bytes, created_at, is_public, genre, level, dict_version
    ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
  `);

  const publicStorage = resolve(/* turbopackIgnore: true */ process.env.STORAGE_PATH || 'storage', PUBLIC_DIR);
  const source = resolve(/* turbopackIgnore: true */ 'library/books');
  const copied: string[] = [];

  db.exec('BEGIN IMMEDIATE');
  try {
    for (const book of catalog) {
      if (installed.get(book.fingerprint)) continue;

      if (!existing.get(book.fingerprint)) {
        const target = join(publicStorage, book.id);
        if (!existsSync(target)) {
          mkdirSync(publicStorage, { recursive: true });
          const scratch = mkdtempSync(join(publicStorage, '.seed-'));
          try {
            const staged = join(scratch, 'book');
            cpSync(join(source, book.id), staged, { recursive: true });
            renameSync(staged, target);
            copied.push(target);
          } finally {
            rmSync(scratch, { recursive: true, force: true });
          }
        }
        // После прерванного запуска на диске может уже лежать полная копия, перенесённая renameSync.
        insert.run(
          book.id, PUBLIC_DIR, book.title, book.author, book.language, book.cover,
          JSON.stringify(book.chapters), book.words, book.firstChapterId, book.fingerprint,
          book.bytes, book.createdAt, book.genre, book.level, book.dictionaryVersion,
        );
      }

      markInstalled.run(book.fingerprint);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    for (const path of copied) rmSync(path, { recursive: true, force: true });
    throw error;
  }
}
