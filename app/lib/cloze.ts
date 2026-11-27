/**
 * Разметка пропуска и общие константы режима «пропуск в предложении». Отдельный модуль без
 * импортов, потому что нужен обеим сторонам: тренажёру (через training.ts) и серверу
 * (examples.ts проверяет, что ИИ поставил слово в предложение ровно в той форме, которую потом
 * закроет пропуск). Сам training.ts сервер импортировать не может — тот тянет vocab.ts с
 * 'use client'.
 */

/** Минимум слов в предложении, иначе прятать в нём нечего. */
export const MIN_CLOZE_WORDS = 4;

/**
 * Сколько слов получают предложения за одно обращение к ИИ. Пачка, а не слово за словом:
 * одно обращение — одна единица квоты и одно ожидание на восемь карточек вперёд, а просить по
 * слову упёрлось бы ещё и в серверный лимит «не чаще раза в три секунды».
 */
export const EXAMPLES_BATCH = 8;

export interface ClozeSegment {
  text: string;
  /** true — на месте этого куска рисуется пропуск. */
  gap: boolean;
}

/**
 * Предложение, разобранное на «текст — пропуск — текст», или null, если пропуск делать не из
 * чего: предложение слишком короткое или слова в нём нет.
 */
export function clozeSegments(sentence: string, word: string): ClozeSegment[] | null {
  const text = sentence.trim();
  if (!text || text.split(/\s+/).length < MIN_CLOZE_WORDS) return null;
  return maskAll(text, word);
}

/**
 * Закрываются ВСЕ вхождения слова, а не первое: иначе ответ остаётся напечатан в том же
 * предложении парой слов правее.
 *
 * Совпадение ищется без учёта регистра и только по границам слова — без этого «it» закрыло бы
 * половину «with», а «a» — каждое второе слово в предложении. Апострофы сравниваются
 * приведёнными к одному виду: слово сохранено из книги с типографским (don’t), а ИИ пишет
 * обычный (don't). Замена один символ на один, так что позиции в исходной строке не сдвигаются.
 */
function maskAll(sentence: string, word: string): ClozeSegment[] | null {
  const fold = (s: string) => s.toLowerCase().replace(/[’‘ʼ`]/g, "'");
  const needle = fold(word).trim();
  if (!needle) return null;
  const haystack = fold(sentence);
  const out: ClozeSegment[] = [];
  let cursor = 0;
  for (let at = haystack.indexOf(needle); at !== -1; at = haystack.indexOf(needle, at + 1)) {
    if (at < cursor) continue;
    if (!isBoundary(sentence[at - 1]) || !isBoundary(sentence[at + needle.length])) continue;
    if (at > cursor) out.push({ text: sentence.slice(cursor, at), gap: false });
    out.push({ text: sentence.slice(at, at + needle.length), gap: true });
    cursor = at + needle.length;
  }
  if (out.length === 0) return null;
  if (cursor < sentence.length) out.push({ text: sentence.slice(cursor), gap: false });
  return out;
}

/**
 * Граница слова. Экспортируется ради story.ts: рассказ ищет в тексте те же слова и по тому же
 * правилу, и две копии этого правила разошлись бы на первом же апострофе или дефисе.
 *
 * Конец строки — тоже граница, поэтому undefined годится.
 */
export function isBoundary(ch: string | undefined): boolean {
  return ch === undefined || !/[A-Za-z]/.test(ch);
}
