import { callAiEngine } from './ai-engine';
import { firstJsonValue } from './ai-json';
import { checkAiSpend } from './ai-guard';
import { recordAiUsage } from './ai-usage';
import { clozeSegments, EXAMPLES_BATCH } from './cloze';
import { all, run } from './db';
import type { User } from './auth';

/**
 * Предложения для режима «пропуск в предложении» (2026-09-11). До этого упражнение строилось
 * на фразе из книги, в которой слово сохранили; владелец попросил вместо неё простое
 * предложение, составленное под само слово, — но в том же значении, в каком слово встретилось.
 * Поэтому фраза из книги (saved_words.sentence) по-прежнему собирается при чтении, но в
 * упражнение не попадает: она уходит ИИ как указание на значение, и только.
 *
 * Решения, которые из кода не видны:
 *   — пачка слов за одно обращение, и одно обращение — одна единица той же квоты, что у
 *     разбора предложений. Списывается после ответа, даже если часть предложений отброшена:
 *     ответ получен и оплачен;
 *   — ответ ИИ не принимается на веру. Предложение без слова ровно в сохранённой форме
 *     отбрасывается — пропуск закрывает именно её (cloze.ts), и без неё упражнение свелось бы
 *     к переводу. Такое слово не записывается и получит новую попытку в следующий заход;
 *   — наружу, на движок за пределами РФ, уходят слово, его переводы и часть речи из словаря и
 *     фраза из книги — без идентификатора пользователя, как и у разбора предложений. Политика
 *     конфиденциальности (раздел 7.1) говорит об этом прямо.
 */

// Та же модель, что у разбора предложений (app/api/sentence-analysis/route.ts).
const MODEL = 'deepseek/deepseek-v4-flash';
// Восемь предложений по 6–12 слов с переводом в JSON — около 400 токенов; остальное — запас,
// чтобы ответ не обрезался посреди массива.
const MAX_TOKENS = 1200;
const MAX_EXAMPLE_CHARS = 240;
const MAX_HINT_CHARS = 60;

const SYSTEM_PROMPT =
  'Ты составляешь упражнения для человека, который учит английский по художественным книгам. ' +
  'На входе JSON-массив слов. У каждого: id; word — слово ровно в той форме, в какой оно ' +
  'встретилось; base — начальная форма, если отличается; pos — часть речи по словарю; ' +
  'dictionary — переводы из словаря, они бывают неточными и не всегда относятся к нужному ' +
  'значению; context — предложение из книги, где слово встретилось (может отсутствовать). ' +
  'Для каждого слова придумай одно новое короткое предложение на английском уровня A2–B1, ' +
  '6–12 слов, в котором слово употреблено в том же значении, что в context, а если context ' +
  'нет — в самом употребительном значении. Правила: слово стоит в предложении ровно в форме ' +
  'word (регистр не важен) и встречается один раз; не пересказывай context и не бери из книги ' +
  'имена, места и события; из предложения должно быть понятно значение слова. hint — перевод ' +
  'слова на русский именно в этом значении, одно-три слова. Ответь только JSON-массивом вида ' +
  '[{"id":1,"sentence":"...","hint":"..."}] — без пояснений и без markdown.';

export interface WordExample {
  example: string;
  exampleHint: string;
}

export type ExamplesResult =
  | { ok: true; examples: Record<string, WordExample>; failed: string[] }
  | { ok: false; status: number; error: string; code?: 'rate' | 'quota' };

/**
 * Предложения для сохранённых слов пользователя. keys — нормализованные ключи слов, как в
 * saved_words.word. У слов, для которых предложение уже есть, оно возвращается как есть, без
 * обращения к ИИ: его мог составить тот же человек на другом устройстве. failed — ключи, для
 * которых предложения нет и в этот раз не получилось (или слова нет в списке).
 */
export async function generateExamples(user: User, requested: string[]): Promise<ExamplesResult> {

  const keys = [...new Set(requested.map((k) => k.trim()).filter((k) => k && k.length <= 100))].slice(
    0,
    EXAMPLES_BATCH
  );
  if (keys.length === 0) return { ok: true, examples: {}, failed: [] };

  const rows = all(
    `SELECT word, display, base, pos, translations, sentence, example, example_hint
       FROM saved_words WHERE user_id = ? AND word IN (${keys.map(() => '?').join(', ')})`,
    user.id,
    ...keys
  );

  const examples: Record<string, WordExample> = {};
  for (const row of rows) {
    const word = String(row.display || row.word);
    if (typeof row.example === 'string' && row.example_hint != null && clozeSegments(row.example, word)) {
      examples[String(row.word)] = { example: row.example, exampleHint: String(row.example_hint) };
    }
  }
  const missing = rows.filter((row) => !examples[String(row.word)]);
  const failedFrom = () => keys.filter((k) => !examples[k]);
  if (missing.length === 0) return { ok: true, examples, failed: failedFrom() };

  // Ограничители зовутся здесь, а не в начале: выше могло оказаться, что все предложения уже
  // есть в базе, и тогда обращения к модели не будет — а checkAiSpend его отмечает (ai-guard.ts).
  const refusal = checkAiSpend(
    user,
    'Дневной лимит ИИ исчерпан — предложения составить не из чего'
  );
  if (refusal) return { ok: false, ...refusal };

  const items = missing.map((row, i) => ({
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
    return { ok: false, status: 502, error: 'Не получилось составить предложения — сервис ИИ сейчас недоступен' };
  }
  recordAiUsage(user.id, `examples:${items.map((item) => item.word).join('|')}`, false, result.usage);

  const answer = parseAnswer(result.analysis);
  if (answer.length === 0) {
    return { ok: false, status: 502, error: 'ИИ ответил не в том виде — попробуйте ещё раз' };
  }

  for (const item of answer) {
    const row = missing[item.id - 1];
    if (!row) continue;
    const key = String(row.word);
    if (examples[key]) continue;
    const example = item.sentence.replace(/\s+/g, ' ').trim();
    const hint = item.hint.replace(/\s+/g, ' ').trim();
    if (!example || example.length > MAX_EXAMPLE_CHARS || !hint || hint.length > MAX_HINT_CHARS) continue;
    if (!clozeSegments(example, String(row.display || row.word))) continue;
    // Фраза из книги не должна вернуться под видом нового предложения — ради этого всё и затевалось.
    if (row.sentence && sameText(example, String(row.sentence))) continue;
    run(
      'UPDATE saved_words SET example = ?, example_hint = ? WHERE user_id = ? AND word = ?',
      example,
      hint,
      user.id,
      key
    );
    examples[key] = { example, exampleHint: hint };
  }

  return { ok: true, examples, failed: failedFrom() };
}

function parseTranslations(raw: unknown): string[] {
  try {
    const value = JSON.parse(String(raw));
    return Array.isArray(value) ? value.filter((t): t is string => typeof t === 'string').slice(0, 5) : [];
  } catch {
    return [];
  }
}

/** Модель иногда оборачивает JSON в ```json … ``` вопреки просьбе — берём сам массив
    (app/lib/ai-json.ts: первый полный, а не срез до последней скобки). */
function parseAnswer(text: string): Array<{ id: number; sentence: string; hint: string }> {
  try {
    const data: unknown = firstJsonValue(text, '[');
    if (!Array.isArray(data)) return [];
    return data.flatMap((item) => {
      if (!item || typeof item !== 'object') return [];
      const { id, sentence, hint } = item as Record<string, unknown>;
      return typeof id === 'number' && typeof sentence === 'string' && typeof hint === 'string'
        ? [{ id, sentence, hint }]
        : [];
    });
  } catch {
    return [];
  }
}

function sameText(a: string, b: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  return norm(a) === norm(b);
}
