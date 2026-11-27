import { randomUUID } from 'node:crypto';
import { all, one, run, tx } from './db';
import type { Role } from './auth';
import { parseEpub } from './epub-parse.mjs';
import { DICT_VERSION, openWikdict, buildDict } from './dict-build.mjs';
import { dirBytes, getGzip, getGzipRaw, getRaw, moveDir, putGzip, putRaw, removeDir } from './storage';
import { GENRES, LEVELS } from './types';
import type { BookMeta, ChapterMeta, ChapterSource, Dict, LibraryBook } from './types';

/** Лимит на файл — не по тарифу: разбор одного epub тяжёлый независимо от того, кто грузит. */
const MAX_UPLOAD_BYTES = 30 * 1024 * 1024;
const MAX_UNZIPPED_BYTES = 300 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 5000;

export class UploadError extends Error {
  status: number;
  /** 'no-plan' — на тарифе вообще нет слота под свою книгу (maxBooks=0); клиент показывает
   *  баннер подписки вместо обычного текста ошибки. Остальные причины отказа кода не несут. */
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}


/** Каталог общей библиотеки. Не может столкнуться с id пользователя — тот 32 hex-символа. */
export const PUBLIC_DIR = '_public';

interface BookRow {
  id: string;
  /** NULL — публичная книга, чей загрузивший удалён. Она принадлежит сервису, а не человеку. */
  user_id: string | null;
  /** Каталог файлов книги внутри STORAGE_PATH, см. миграцию 013. */
  storage_dir: string;
  title: string;
  author: string;
  language: string;
  cover: string | null;
  chapters: string;
  words: number;
  first_chapter_id: string;
  fingerprint: string;
  bytes: number;
  created_at: string;
  is_public: number;
  genre: string | null;
  level: string | null;
  /** Версия алгоритма, которым построен dict.json, см. миграцию 017 и app/lib/dict-version.mjs. */
  dict_version: number;
}

function toLibraryBook(row: BookRow): LibraryBook {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    chapters: (JSON.parse(row.chapters) as ChapterMeta[]).filter((c) => !c.aux).length,
    words: row.words,
    firstChapterId: row.first_chapter_id,
    cover: row.cover,
    generatedAt: row.created_at,
    isPublic: Boolean(row.is_public),
    genre: row.genre,
    level: row.level,
  };
}

function toBookMeta(row: BookRow): BookMeta {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    language: row.language,
    cover: row.cover,
    generatedAt: row.created_at,
    chapters: JSON.parse(row.chapters) as ChapterMeta[],
    isPublic: Boolean(row.is_public),
    genre: row.genre,
    level: row.level,
  };
}

export function listBooks(userId: string): LibraryBook[] {
  // Свои книги — впереди, публичные (см. миграцию 009_public_books) — следом,
  // каждая группа свежими сверху.
  const rows = all(
    'SELECT * FROM books WHERE user_id = ? OR is_public = 1 ORDER BY (user_id != ?) ASC, created_at DESC',
    userId,
    userId
  ) as unknown as BookRow[];
  return rows.map(toLibraryBook);
}

/**
 * Место считается только по личным книгам. Публичные — библиотека сервиса, а не имущество
 * загрузившего: занимать его квоту они перестали вместе с тем, как перестали удаляться
 * вместе с ним (миграция 013).
 */
export function storageUsedBytes(userId: string): number {
  return all('SELECT bytes FROM books WHERE user_id = ? AND is_public = 0', userId).reduce(
    (n, r) => n + Number(r.bytes ?? 0),
    0
  );
}

/**
 * Каталог файлов книги. Берётся из строки, а не собирается из user_id: путь, выведенный из
 * владельца, исчезал вместе с владельцем — ровно так пропала общая библиотека 2026-09-06.
 */
function bookDir(row: Pick<BookRow, 'id' | 'storage_dir'>): string {
  return `${row.storage_dir}/${row.id}`;
}

/**
 * Публичная книга (is_public=1) читается кем угодно, а не только своим владельцем —
 * единственное намеренное исключение из приватности книг, см. CLAUDE.md.
 */
function getRow(userId: string, bookId: string): BookRow | null {
  return one(
    'SELECT * FROM books WHERE id = ? AND (user_id = ? OR is_public = 1)',
    bookId,
    userId
  ) as unknown as BookRow | null;
}

export function getBook(userId: string, bookId: string): BookMeta | null {
  const row = getRow(userId, bookId);
  return row ? toBookMeta(row) : null;
}

/**
 * Владельца книги проверяет getRow, а вот id главы раньше не проверялся ничем и уходил
 * в путь на диске как есть — '..' в нём выводил чтение в каталог другого пользователя.
 * Сверяем со списком глав самой книги: список уже прочитан в строке, отдельного запроса
 * это не стоит, и это точный белый список, а не попытка отфильтровать плохие символы.
 */
export function getChapterGzip(userId: string, bookId: string, chapterId: string): Buffer | null {
  const row = getRow(userId, bookId);
  if (!row) return null;
  const chapters = JSON.parse(row.chapters) as ChapterMeta[];
  if (!chapters.some((c) => c.id === chapterId)) return null;
  return getGzipRaw(`${bookDir(row)}/chapters/${chapterId}.json`);
}

export function getDictGzip(userId: string, bookId: string): Buffer | null {
  const row = getRow(userId, bookId);
  if (!row) return null;
  if (row.dict_version < DICT_VERSION) {
    // Не вышло пересобрать — отдаём прежний словарь: он хуже, но читать книгу он не мешает.
    try {
      rebuildDict(row);
    } catch (err) {
      console.warn(`[books] словарь книги ${row.id} не пересобран:`, err);
    }
  }
  return getGzipRaw(`${bookDir(row)}/dict.json`);
}

/**
 * Словарь, построенный прежней версией алгоритма, пересобирается из глав самой книги при первом
 * запросе после обновления. Лениво, а не при старте: миграции здесь — чистый SQL (db.ts::migrate),
 * а пересборка всех книг разом задержала бы запуск сервера на секунды за каждую книгу. Один раз
 * на книгу это стоит порядка секунды-двух, дальше словарь отдаётся готовым файлом, как раньше.
 * Дважды одну книгу не собрать: от чтения строки до записи версии здесь нет ни одного await,
 * и следующий запрос прочитает строку уже с новой версией.
 *
 * Сохранённые слова несут перевод, скопированный из словаря в момент сохранения (Reader.tsx), и
 * без обновления остались бы со старым как раз там, где их потом повторяют. Обновляются слова,
 * сохранённые из этой книги и найденные в новом словаре; у слова, которого там больше нет,
 * остаётся прежний перевод — заменить его нечем.
 */
function rebuildDict(row: BookRow): void {
  const dir = bookDir(row);
  const chapters: Array<ChapterSource & { aux?: boolean }> = [];
  for (const c of JSON.parse(row.chapters) as ChapterMeta[]) {
    const body = getGzip(`${dir}/chapters/${c.id}.json`);
    if (!body) throw new Error(`нет файла главы ${c.id}`);
    chapters.push({ ...(JSON.parse(body.toString('utf8')) as ChapterSource), aux: c.aux });
  }
  const db = openWikdict({ readOnly: true });
  let dict: Dict;
  try {
    dict = (buildDict(chapters, db) as { dict: Dict }).dict;
  } finally {
    db.close();
  }
  putGzip(`${dir}/dict.json`, JSON.stringify(dict));
  const bytes = dirBytes(dir);
  tx(() => {
    run('UPDATE books SET dict_version = ?, bytes = ? WHERE id = ?', DICT_VERSION, bytes, row.id);
    for (const saved of all(
      'SELECT user_id, word, translation_choice FROM saved_words WHERE book_id = ?',
      row.id
    )) {
      const entry = dict[String(saved.word)];
      if (!entry) continue;
      // Перевод, обновлённый ИИ по просьбе человека («Актуализировать переводы»),
      // пересборка словаря не трогает — его выбор новее любой версии алгоритма. base — про
      // форму слова, а не про перевод, и обновляется как всегда.
      if (saved.translation_choice === 'ai') {
        run(
          'UPDATE saved_words SET base = ? WHERE user_id = ? AND word = ?',
          entry.base ?? null,
          String(saved.user_id),
          String(saved.word)
        );
        continue;
      }
      run(
        'UPDATE saved_words SET pos = ?, translations = ?, base = ? WHERE user_id = ? AND word = ?',
        entry.p,
        JSON.stringify(entry.r),
        entry.base ?? null,
        String(saved.user_id),
        String(saved.word)
      );
    }
  });
}

export function getCover(userId: string, bookId: string): { ext: string; bytes: Buffer } | null {
  const row = getRow(userId, bookId);
  if (!row || !row.cover) return null;
  const ext = row.cover.split('.').pop() ?? '';
  const bytes = getRaw(`${bookDir(row)}/${row.cover}`);
  return bytes ? { ext, bytes } : null;
}

/**
 * getRow отдаёт и чужую публичную книгу, но удалять её может только настоящий владелец —
 * getRow тут нарочно не используется, чтобы is_public не стал случайным правом на удаление.
 */
export function deleteBook(userId: string, bookId: string): boolean {
  const row = one('SELECT id, storage_dir FROM books WHERE id = ? AND user_id = ?', bookId, userId) as
    | Pick<BookRow, 'id' | 'storage_dir'>
    | null;
  if (!row) return false;
  removeDir(bookDir(row));
  run('DELETE FROM books WHERE id = ? AND user_id = ?', bookId, userId);
  return true;
}

/**
 * Удаление книги из общей библиотеки — отдельная операция и только для владельца сервиса.
 * У публичной книги, чей загрузивший удалён, user_id равен NULL, и deleteBook выше её не
 * тронет ни при каком userId: это и есть требование «не удаляется, пока не удалят явно».
 * Обычное удаление аккаунта на неё тоже не действует — см. detachPublicBooks().
 */
export function deletePublicBook(bookId: string): boolean {
  const row = one('SELECT id, storage_dir FROM books WHERE id = ? AND is_public = 1', bookId) as
    | Pick<BookRow, 'id' | 'storage_dir'>
    | null;
  if (!row) return false;
  removeDir(bookDir(row));
  run('DELETE FROM books WHERE id = ? AND is_public = 1', bookId);
  return true;
}

/**
 * Отвязывает публичные книги от удаляемого аккаунта: файлы переезжают в общий каталог,
 * строка теряет владельца (user_id → NULL по ON DELETE SET NULL, см. миграцию 013).
 *
 * Вызывается из deleteUser() ДО removeDir(userId) — иначе каталог с файлами уже снесён.
 * Сначала файл, потом строка: если renameSync упадёт, строка ещё указывает на живой старый
 * путь, и книга продолжает читаться. Обратный порядок оставил бы строку, указывающую в
 * пустоту, — то есть книгу в библиотеке, которая не открывается.
 */
export function detachPublicBooks(userId: string): number {
  const rows = all(
    'SELECT id, storage_dir FROM books WHERE user_id = ? AND is_public = 1',
    userId
  ) as unknown as Array<Pick<BookRow, 'id' | 'storage_dir'>>;
  for (const row of rows) {
    if (row.storage_dir === PUBLIC_DIR) continue;
    moveDir(bookDir(row), `${PUBLIC_DIR}/${row.id}`);
    run('UPDATE books SET storage_dir = ? WHERE id = ?', PUBLIC_DIR, row.id);
  }
  return rows.length;
}

/**
 * Как и deleteBook — только настоящий владелец, is_public не даёт чужому переставить жанр.
 */
export function setGenre(userId: string, bookId: string, genre: string | null): boolean {
  if (genre !== null && !(GENRES as readonly string[]).includes(genre)) {
    throw new UploadError('Неизвестный жанр', 400);
  }
  const row = one('SELECT id FROM books WHERE id = ? AND user_id = ?', bookId, userId) as { id: string } | null;
  if (!row) return false;
  run('UPDATE books SET genre = ? WHERE id = ?', genre, bookId);
  return true;
}

/** Как setGenre — та же проверка владения, тот же смысл is_public. */
export function setLevel(userId: string, bookId: string, level: string | null): boolean {
  if (level !== null && !(LEVELS as readonly string[]).includes(level)) {
    throw new UploadError('Неизвестный уровень', 400);
  }
  const row = one('SELECT id FROM books WHERE id = ? AND user_id = ?', bookId, userId) as { id: string } | null;
  if (!row) return false;
  run('UPDATE books SET level = ? WHERE id = ?', level, bookId);
  return true;
}

/**
 * Разбор синхронный внутри запроса — нет очереди задач, см. CLAUDE.md: на этом железе
 * разбор книги стоит ~0.7 с и ~220 МБ, так что ждать ответа на POST — приемлемо.
 */
export function createBook(
  userId: string,
  role: Role,
  bytes: Buffer,
  opts: { isPublic?: boolean } = {}
): { id: string } {
  // Публичной книгу может сделать только владелец сервиса — see CLAUDE.md, «Книги — публичные».
  const isPublic = Boolean(opts.isPublic) && role === 'admin';
  if (bytes.byteLength > MAX_UPLOAD_BYTES) {
    throw new UploadError('Файл больше 30 МБ', 413);
  }

  const bookCount = one('SELECT COUNT(*) AS n FROM books WHERE user_id = ? AND is_public = 0', userId);
  if (!isPublic && Number(bookCount?.n ?? 0) >= 10) {
    throw new UploadError('Достигнут лимит: 10 личных книг. Удалите книгу, чтобы освободить место.', 413);
  }

  const usedBytes = storageUsedBytes(userId);
  if (!isPublic && usedBytes >= 200 * 1024 * 1024) {
    throw new UploadError('Достигнут лимит: 200 МБ личных книг. Удалите книгу, чтобы освободить место.', 413);
  }

  let parsed;
  try {
    parsed = parseEpub(bytes, { maxZipEntries: MAX_ZIP_ENTRIES, maxUnzippedBytes: MAX_UNZIPPED_BYTES });
  } catch (err) {
    throw new UploadError(err instanceof Error ? err.message : 'Не удалось разобрать epub', 400);
  }
  const { meta, cover, chapters } = parsed as {
    meta: { title: string; author: string; language: string; fingerprint: string };
    cover: { ext: string; bytes: Uint8Array } | null;
    chapters: Array<{
      id: string;
      index: number;
      title: string;
      part: string;
      aux: boolean;
      paras: number;
      sents: number;
      words: number;
      chars: number;
      body: ChapterSource;
    }>;
  };

  if (one('SELECT id FROM books WHERE user_id = ? AND fingerprint = ?', userId, meta.fingerprint)) {
    throw new UploadError('Эта книга уже есть в вашей библиотеке', 409);
  }
  // Публичные проверяются отдельно: у книги без владельца user_id равен NULL, а NULL в
  // SQLite не равен NULL — запрос выше такую книгу не нашёл бы и в общей библиотеке
  // завёлся бы второй экземпляр той же книги.
  if (isPublic && one('SELECT id FROM books WHERE is_public = 1 AND fingerprint = ?', meta.fingerprint)) {
    throw new UploadError('Эта книга уже есть в общей библиотеке', 409);
  }

  const id = randomUUID();
  // Файлы публичной книги лежат вне каталога загрузившего — чтобы удаление его аккаунта
  // не уносило общую библиотеку (миграция 013).
  const dir = isPublic ? PUBLIC_DIR : userId;
  const db = openWikdict({ readOnly: true });
  const dictChapters = chapters.map((c) => ({ ...c.body, aux: c.aux }));
  const { dict } = buildDict(dictChapters, db) as { dict: Dict };

  for (const c of chapters) putGzip(`${dir}/${id}/chapters/${c.id}.json`, JSON.stringify(c.body));
  putGzip(`${dir}/${id}/dict.json`, JSON.stringify(dict));
  let coverName: string | null = null;
  if (cover) {
    coverName = `cover.${cover.ext}`;
    putRaw(`${dir}/${id}/${coverName}`, cover.bytes);
  }

  const chapterMeta: ChapterMeta[] = chapters.map((c) => ({
    id: c.id,
    index: c.index,
    title: c.title,
    part: c.part,
    aux: c.aux,
    paras: c.paras,
    sents: c.sents,
    words: c.words,
    chars: c.chars,
  }));
  const main = chapterMeta.filter((c) => !c.aux);
  if (main.length === 0) {
    removeDir(`${dir}/${id}`);
    throw new UploadError('В книге не нашлось ни одной главы для чтения', 400);
  }

  const createdAt = new Date().toISOString();
  const totalBytes = dirBytes(`${dir}/${id}`);
  if (!isPublic && usedBytes + totalBytes > 200 * 1024 * 1024) {
    removeDir(`${dir}/${id}`);
    throw new UploadError('Эта книга превышает лимит 200 МБ личной библиотеки', 413);
  }
  run(
    `INSERT INTO books (id, user_id, storage_dir, title, author, language, cover, chapters, words, first_chapter_id, fingerprint, bytes, created_at, is_public, dict_version)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    userId,
    dir,
    meta.title,
    meta.author,
    meta.language,
    coverName,
    JSON.stringify(chapterMeta),
    main.reduce((n, c) => n + c.words, 0),
    main[0].id,
    meta.fingerprint,
    totalBytes,
    createdAt,
    isPublic ? 1 : 0,
    DICT_VERSION
  );

  return { id };
}
