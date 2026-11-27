import { callAiEngine } from './ai-engine';
import { firstJsonValue } from './ai-json';
import { checkAiSpend } from './ai-guard';
import { recordAiUsage } from './ai-usage';
import { all, one, run, tx } from './db';
import { isObscene } from './profanity.mjs';
import { cleanPos, cleanUsual } from './usual-translation';
import type { AiRefusal } from './ai-guard';
import type { User } from './auth';

/**
 * «Актуализировать переводы» — ИИ пересматривает переводы всех слов из «Моих слов» разом
 * (2026-09-23, просьба владельца). Заменила собой предложение «чаще переводят иначе» из
 * «Мнемоники»: там модель проверяла перевод попутно, по одному слову, и только у слов со
 * звёздочкой, а решать приходилось про каждое отдельно. Словарь WikDict нередко ставит первым
 * редкий или чужой смысл (even → «чётный», см. «How a word gets its translation» в CLAUDE.md),
 * и чинить это по слову — неудобно.
 *
 * Решения, которые из кода не видны:
 *   — пачкой по REFRESH_BATCH слов за обращение. Дневную квоту разборов НЕ тратит (владелец,
 *     2026-09-23) — только общий месячный бюджет и ограничитель частоты. Клиент гонит пачки подряд (TranslationsRefresh.tsx),
 *     сервер про «весь список» не знает — так одна пачка не держит запрос минутами;
 *   — только НОВЫЕ слова: уже обновлённые (translation_choice = 'ai') пропускаются и здесь, и
 *     на клиенте (владелец, 2026-09-23: второй запуск не должен тратить квоту на то, что уже
 *     сделано). Здесь — чтобы устаревшая вкладка не переписала их снова;
 *   — перевод заменяется сразу, без «принять / оставить»: человек нажал кнопку ровно затем,
 *     чтобы переводы обновились. translation_choice = 'ai' защищает новый перевод и от
 *     повторного сохранения слова, и от пересборки словаря книги (progress.ts, books.ts);
 *   — ответ модели не принимается на веру: cleanUsual отбрасывает не-кириллицу, грамматические
 *     пометки («вспом. гл.») и повторы, isObscene — брань. Не осталось ни одного перевода —
 *     слово не трогаем, а не оставляем пустым;
 *   — наружу уходит то же, что для мнемоники: слово, начальная форма, часть речи и переводы по
 *     словарю, фраза из книги. Без идентификатора пользователя (политика, раздел 7.1).
 */

// Та же лёгкая модель, что везде (CLAUDE.md, «Модели не меняем»).
const MODEL = 'deepseek/deepseek-v4-flash';
/** Слов за одно обращение. 15 × ~50 токенов ответа — с запасом в MAX_TOKENS. */
export const REFRESH_BATCH = 15;
const MAX_TOKENS = 1500;

const SYSTEM_PROMPT =
  'Ты — англо-русский словарь для человека, который учит английский по художественным книгам. ' +
  'На входе JSON-массив слов. У каждого: id; word — слово; base — начальная форма, если ' +
  'отличается; pos — часть речи по словарю; dictionary — переводы из словаря, они бывают ' +
  'неточными, в редком или чужом значении, а бывают и пустыми; context — предложение из книги, ' +
  'где слово встретилось (может отсутствовать). Для каждого слова дай от одного до четырёх ' +
  'самых употребительных переводов на русский, первым — самый частый. Если есть context, ' +
  'первым поставь перевод в том значении, в каком слово стоит в context. Если dictionary уже ' +
  'хорош — можно повторить его. Переводы — слова или короткие сочетания, без пояснений в ' +
  'скобках, без грамматических пометок и сокращений с точкой; глагол — инфинитивом, ' +
  'существительное — в именительном падеже, фразовый глагол — одним глаголом или сочетанием. ' +
  'pos — часть речи в этом значении, ровно одна из: сущ., гл., прил., нареч., мест., предл., ' +
  'союз, межд., числ., опред., част. Ответь только JSON-массивом вида ' +
  '[{"id":1,"pos":"гл.","translations":["…","…"]}] — без пояснений и без markdown.';

export interface RefreshedWord {
  r: string[];
  p: string;
  /** Слово приведено к начальной форме (mentioned → mention): новый ключ и написание. */
  to?: string;
}

export type RefreshResult =
  | { ok: true; updated: Record<string, RefreshedWord>; failed: string[] }
  | ({ ok: false } & AiRefusal);

/**
 * Одна пачка: keys — нормализованные ключи, как в saved_words.word. updated — слова с новым
 * переводом (в том числе совпавшим со старым: он теперь защищён от пересборки), failed — те,
 * для которых годного ответа не пришло или которых нет в списке.
 */
export async function refreshTranslations(user: User, requested: string[]): Promise<RefreshResult> {

  const keys = [...new Set(requested.map((k) => k.trim()).filter((k) => k && k.length <= 100))].slice(
    0,
    REFRESH_BATCH
  );
  if (keys.length === 0) return { ok: true, updated: {}, failed: [] };

  const found = all(
    `SELECT word, display, base, pos, translations, sentence, translation_choice
       FROM saved_words
      WHERE user_id = ? AND word IN (${keys.map(() => '?').join(', ')})`,
    user.id,
    ...keys
  );

  // Уже обновлённые слова (translation_choice = 'ai') к модели не идут, но словоформу у них
  // всё равно приводим к начальной форме — без обращения к модели, с тем переводом, что есть.
  // Без этого слова, обновлённые до 2026-09-30, так и оставались бы с окончаниями -ed/-ing:
  // и клиент, и этот WHERE их пропускали.
  const updated: Record<string, RefreshedWord> = {};
  for (const row of found) {
    if (row.translation_choice == null) continue;
    const key = String(row.word);
    const base = reducibleBase(row);
    if (!base) continue;
    const r = parseTranslations(row.translations);
    const p = String(row.pos ?? '');
    tx(() => {
      moveToBase(user.id, key, base);
      if (r.length > 0) {
        run(
          `UPDATE saved_words SET translations = ?, pos = ?, translation_choice = 'ai' WHERE user_id = ? AND word = ?`,
          JSON.stringify(r),
          p,
          user.id,
          base
        );
      }
    });
    updated[key] = { r, p, to: base };
  }

  const rows = found.filter((row) => row.translation_choice == null);
  if (rows.length === 0) return { ok: true, updated, failed: keys.filter((k) => !updated[k]) };

  // Квоту не тратит и не проверяет (владелец, 2026-09-23): актуализация — разовая уборка
  // словаря, а не разбор, и отнимать у человека разборы за то, что словарь ошибся, нечестно.
  // Частота и общий месячный бюджет проверяются как везде; расход пишется в журнал.
  const refusal = checkAiSpend(user, null);
  if (refusal) return { ok: false, ...refusal };

  const items = rows.map((row, i) => ({
    id: i + 1,
    word: String(row.display || row.word),
    ...(row.base ? { base: String(row.base) } : {}),
    ...(row.pos ? { pos: String(row.pos) } : {}),
    dictionary: parseTranslations(row.translations),
    ...(row.sentence ? { context: String(row.sentence) } : {}),
  }));

  const result = await callAiEngine({
    sentence: JSON.stringify(items),
    systemPrompt: SYSTEM_PROMPT,
    model: MODEL,
    maxTokens: MAX_TOKENS,
  });
  if (!result.ok) {
    return { ok: false, status: 502, error: 'Не получилось обновить переводы — сервис ИИ сейчас недоступен' };
  }
  recordAiUsage(user.id, `translations:${rows.map((row) => String(row.word)).join('|')}`, false, result.usage, false);

  const answer = parseAnswer(result.analysis);
  if (answer.length === 0) {
    console.warn('[translations] ответ модели не разобрался:', JSON.stringify(result.analysis));
    return { ok: false, status: 502, error: 'ИИ ответил не в том виде — попробуйте ещё раз' };
  }

  for (const item of answer) {
    const row = rows[item.id - 1];
    if (!row) continue;
    const key = String(row.word);
    if (updated[key]) continue;
    const r = cleanUsual(item.translations).filter((t) => !isObscene(t));
    if (r.length === 0) continue;
    // «фраз. гл.» — пометка словаря, которой нет в списке частей речи модели (она пишет «гл.»):
    // у фразового глагола пометку сохраняем, иначе он перестал бы отличаться от обычного.
    const oldPos = String(row.pos ?? '');
    const p = oldPos.startsWith('фраз') ? oldPos : (cleanPos(item.pos) ?? oldPos);
    // usual_* — колонки прежнего предложения из «Мнемоники» (миграция 027), больше не
    // читаются; обнуляем, чтобы в базе не висело предложение к переводу, которого уже нет.
    const write = (target: string) =>
      run(
        `UPDATE saved_words SET translations = ?, pos = ?, translation_choice = 'ai',
           usual_translations = NULL, usual_pos = NULL
         WHERE user_id = ? AND word = ?`,
        JSON.stringify(r),
        p,
        user.id,
        target
      );
    // Словоформа (mentioned) приводится к начальной форме (mention) — 2026-09-30, просьба
    // владельца: переводы модель и так даёт начальной формы, а слово оставалось с окончанием.
    // Если начальная форма уже есть в списке отдельным словом, остаётся она со своей историей
    // повторений, а словоформа убирается; иначе строка переименовывается. Фразовые глаголы не
    // трогаем: их base — не начальная форма, а голова фразы.
    const base = reducibleBase(row);
    if (base) {
      tx(() => {
        moveToBase(user.id, key, base);
        write(base);
      });
      updated[key] = { r, p, to: base };
      continue;
    }
    write(key);
    updated[key] = { r, p };
  }

  return { ok: true, updated, failed: keys.filter((k) => !updated[k]) };
}

/** Начальная форма, к которой можно привести слово, или null. Фразовые глаголы не трогаем: их base — голова фразы. */
function reducibleBase(row: Record<string, unknown>): string | null {
  const base = row.base == null ? '' : String(row.base).trim().toLowerCase();
  if (!base || base === String(row.word) || String(row.pos ?? '').startsWith('фраз')) return null;
  return base;
}

/**
 * Словоформа → начальная форма. Если начальная форма уже есть в списке отдельным словом,
 * остаётся она со своей историей повторений, а словоформа убирается; иначе строка
 * переименовывается. Вызывать внутри tx.
 */
function moveToBase(userId: string, key: string, base: string): void {
  if (one('SELECT 1 FROM saved_words WHERE user_id = ? AND word = ?', userId, base)) {
    run('DELETE FROM saved_words WHERE user_id = ? AND word = ?', userId, key);
  } else {
    run('UPDATE saved_words SET word = ?, display = ?, base = NULL WHERE user_id = ? AND word = ?', base, base, userId, key);
  }
}

function parseTranslations(raw: unknown): string[] {
  try {
    const value = JSON.parse(String(raw));
    return Array.isArray(value) ? value.filter((t): t is string => typeof t === 'string').slice(0, 5) : [];
  } catch {
    return [];
  }
}

function parseAnswer(text: string): Array<{ id: number; pos: unknown; translations: unknown }> {
  try {
    const data: unknown = firstJsonValue(text, '[');
    if (!Array.isArray(data)) return [];
    return data.flatMap((item) => {
      if (!item || typeof item !== 'object') return [];
      const { id, pos, translations } = item as Record<string, unknown>;
      return typeof id === 'number' ? [{ id, pos, translations }] : [];
    });
  } catch {
    return [];
  }
}
