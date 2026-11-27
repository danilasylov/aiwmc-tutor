/**
 * Чистка переводов и части речи, которые пишет модель. Нужна актуализации переводов
 * (translations-refresh.ts) и разбору ответа мнемоники (mnemonics.ts). Файл назван по
 * прежнему назначению — предложению «чаще переводят иначе» в «Мнемонике» (2026-09-22), которое
 * убрано 2026-09-23 вместе с правилом, когда его показывать.
 */

/** Части речи в той записи, в какой их пишет словарь (dict-build.mjs::POS_RU). */
export const POS_LABELS = [
  'сущ.',
  'гл.',
  'прил.',
  'нареч.',
  'мест.',
  'предл.',
  'союз',
  'межд.',
  'числ.',
  'опред.',
  'част.',
] as const;

/** Сколько переводов модель может предложить и какой длины каждый. */
export const MAX_USUAL = 4;
const MAX_USUAL_CHARS = 40;

/** Сравнение без ударений, ё, регистра и скобок: «моти́в» и «мотив» — один перевод (повторы). */
function norm(text: string): string {
  return ` ${text
    .normalize('NFD')
    .replace(/\u0301/g, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я-]+/g, ' ')
    .trim()} `;
}

/**
 * Список переводов из ответа модели или из колонки. Ответ модели — данные, а не код: всё, что
 * не строка с кириллицей разумной длины, отбрасывается, повторы тоже.
 */
export function cleanUsual(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  // Модель иногда кладёт два перевода в один элемент («справедливый, честный») — делим.
  const parts = raw.flatMap((item) => (typeof item === 'string' ? item.split(/[,;]/) : []));
  for (const part of parts) {
    const value = part.replace(/\s+/g, ' ').trim();
    if (!value || value.length > MAX_USUAL_CHARS || !/[а-яё]/i.test(value)) continue;
    // Грамматическая пометка — не перевод. Для will модель предложила «вспом. гл. будущего
    // времени», человек нажал «Актуализировать», и вместо «воля, намерение» в карточке встала
    // строка из учебника (2026-09-22). Сокращение с точкой в настоящем переводе не встречается.
    if (/[а-яё]\.(\s|$)/i.test(value)) continue;
    const key = norm(value);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
    if (out.length === MAX_USUAL) break;
  }
  return out;
}

/** Часть речи из ответа модели — только из списка словаря, иначе null. */
export function cleanPos(raw: unknown): string | null {
  return typeof raw === 'string' && (POS_LABELS as readonly string[]).includes(raw.trim()) ? raw.trim() : null;
}
