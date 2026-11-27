import { DICT_VERSION } from './dict-version.mjs';
import type { BookMeta, ChapterSource, Dict, Library } from './types';

/** Книги приватны и лежат за /api/books — не в public/data, оттуда сервер их больше не отдаёт. */
async function getJson<T>(path: string): Promise<T | null> {
  const res = await fetch(path);
  if (!res.ok) return null;
  return (await res.json()) as T;
}

export const fetchLibrary = () => getJson<Library>('/api/books');
export const fetchBook = (bookId: string) => getJson<BookMeta>(`/api/books/${bookId}`);
export const fetchChapterSource = (bookId: string, chapterId: string) =>
  getJson<ChapterSource>(`/api/books/${bookId}/chapters/${chapterId}`);
/** ?v= серверу не нужен — он для кэша браузера: словарь отдаётся как immutable на год, и без
 *  смены адреса книга со словарём, пересобранным новой версией алгоритма, читалась бы по старому. */
export const fetchDict = (bookId: string) =>
  getJson<Dict>(`/api/books/${bookId}/dict?v=${DICT_VERSION}`);

/** Нормализация словоформы — держим в точности как в scripts/lib/text.mjs. */
export function normWord(w: string): string {
  return w
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/^'+|'+$/g, '');
}
