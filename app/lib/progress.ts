import { randomBytes } from 'node:crypto';
import { all, one, run, tx } from './db';
import { censorTranslations } from './profanity.mjs';
import { gradeCardWithLog, newCard } from './srs';
import type { Grade } from './srs';
import type { Row } from './db';
import type { SavedWord, SavedWords, SrsCard } from './types';

/**
 * Серверная сторона всего, что раньше лежало в localStorage: слова, история повторений,
 * позиции чтения, отметки в грамматике. Клиент ходит сюда через роуты в app/api.
 */

// --- сохранённые слова ------------------------------------------------------------------

function toSavedWord(row: Row): SavedWord {
  // слова, сохранённые до фильтра нецензурных переводов, лежат в базе как были — режем при чтении
  const r = censorTranslations(JSON.parse(String(row.translations)) as string[]);
  return {
    // display пустой не бывает, но подстраховка дешевле, чем пустое слово в списке
    word: String(row.display || row.word),
    p: String(row.pos),
    r,
    base: row.base === null ? undefined : String(row.base),
    bookId: String(row.book_id),
    bookTitle: String(row.book_title),
    addedAt: String(row.added_at),
    sentence: row.sentence == null ? undefined : String(row.sentence),
    // В upsertSavedWord этих трёх колонок нет намеренно: их пишут только examples.ts и
    // mnemonics.ts, и повторное сохранение слова из книги не должно стирать уже составленное
    // предложение или подсказку — за них заплачено обращением к модели.
    example: row.example == null ? undefined : String(row.example),
    exampleHint: row.example_hint == null ? undefined : String(row.example_hint),
    // Подсказка общая на слово (word_mnemonics, миграция 028) и приходит сюда через JOIN в
    // getSavedWords, вместе с голосом этого человека за её текущую версию.
    mnemonic: row.mn_text == null ? undefined : String(row.mn_text),
    mnemonicNone: Number(row.mn_none) ? true : undefined,
    mnemonicVote: row.mn_vote === 1 ? 1 : row.mn_vote === -1 ? -1 : undefined,
    starredAt: row.starred_at == null ? undefined : String(row.starred_at),
    aiTranslated: row.translation_choice === 'ai' ? true : undefined,
    srs: {
      due: String(row.due),
      stability: Number(row.stability),
      difficulty: Number(row.difficulty),
      elapsed_days: Number(row.elapsed_days),
      scheduled_days: Number(row.scheduled_days),
      learning_steps: Number(row.learning_steps),
      reps: Number(row.reps),
      lapses: Number(row.lapses),
      state: Number(row.state),
      last_review: row.last_review === null ? undefined : String(row.last_review),
    },
  };
}

export function getSavedWords(userId: string): SavedWords {
  const words: SavedWords = {};
  const rows = all(
    `SELECT s.*, m.mnemonic AS mn_text, m.none AS mn_none, v.vote AS mn_vote
     FROM saved_words s
     LEFT JOIN word_mnemonics m ON m.word = s.word
     LEFT JOIN mnemonic_votes v ON v.user_id = s.user_id AND v.word = s.word AND v.version = m.version
     WHERE s.user_id = ?`,
    userId
  );
  for (const row of rows) {
    words[String(row.word)] = toSavedWord(row);
  }
  return words;
}

/**
 * Ключ — normWord(word), как и в localStorage. При повторном сохранении того же слова
 * (встретилось в другой книге) расписание повторений не сбрасывается: колонки FSRS
 * обновляются только если строки ещё не было.
 */
export function upsertSavedWord(userId: string, key: string, word: SavedWord): void {
  run(
    `INSERT INTO saved_words (
       user_id, word, display, base, pos, translations, book_id, book_title, added_at,
       sentence, starred_at, due, stability, difficulty, elapsed_days, scheduled_days,
       learning_steps, reps, lapses, state, last_review
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, word) DO UPDATE SET
       display = excluded.display,
       base = excluded.base,
       -- Перевод, обновлённый ИИ по кнопке «Актуализировать переводы» (translation_choice
       -- 'ai', translations-refresh.ts), не перезаписывается ничем, что присылает
       -- клиент: вкладка со старым кэшем, поставив звёздочку, прислала бы словарный перевод
       -- обратно, и выбор человека тихо откатился бы.
       pos = CASE WHEN saved_words.translation_choice = 'ai' THEN saved_words.pos ELSE excluded.pos END,
       translations = CASE WHEN saved_words.translation_choice = 'ai'
         THEN saved_words.translations ELSE excluded.translations END,
       book_id = excluded.book_id,
       book_title = excluded.book_title,
       -- COALESCE, а не excluded.sentence: то же слово, сохранённое повторно оттуда, где
       -- контекста нет (перенос списка из localStorage на /account), не должно стирать уже
       -- накопленное предложение — это единственный способ его лишиться.
       sentence = COALESCE(excluded.sentence, saved_words.sentence),
       -- Звёздочка, в отличие от mnemonic/example, никогда не пишется в обход клиента (см.
       -- vocab.ts::toggleStar), так что здесь достаточно обычного excluded, без подстраховки.
       starred_at = excluded.starred_at`,
    userId,
    key,
    word.word,
    word.base ?? null,
    word.p,
    JSON.stringify(word.r),
    word.bookId,
    word.bookTitle,
    word.addedAt,
    word.sentence ?? null,
    word.starredAt ?? null,
    word.srs.due,
    word.srs.stability,
    word.srs.difficulty,
    word.srs.elapsed_days,
    word.srs.scheduled_days,
    word.srs.learning_steps,
    word.srs.reps,
    word.srs.lapses,
    word.srs.state,
    word.srs.last_review ?? null
  );
}

export function deleteSavedWord(userId: string, key: string): void {
  // Оценка подсказки уходит вместе со словом — так обещает политика (раздел 12): у
  // mnemonic_votes нет внешнего ключа на saved_words, каскад её не достанет.
  tx(() => {
    run('DELETE FROM saved_words WHERE user_id = ? AND word = ?', userId, key);
    run('DELETE FROM mnemonic_votes WHERE user_id = ? AND word = ?', userId, key);
  });
}

/**
 * Оценка считается на сервере, а не принимается от клиента: расписание и журнал должны
 * записаться одной транзакцией, иначе история повторений разъедется с карточками.
 */
export function reviewSavedWord(userId: string, key: string, rating: Grade): SrsCard | null {
  const row = one('SELECT * FROM saved_words WHERE user_id = ? AND word = ?', userId, key);
  if (!row) return null;
  const now = new Date();
  const { card, elapsedDays } = gradeCardWithLog(toSavedWord(row).srs, rating, now);
  tx(() => {
    run(
      `UPDATE saved_words SET due = ?, stability = ?, difficulty = ?, elapsed_days = ?,
         scheduled_days = ?, learning_steps = ?, reps = ?, lapses = ?, state = ?, last_review = ?
       WHERE user_id = ? AND word = ?`,
      card.due,
      card.stability,
      card.difficulty,
      card.elapsed_days,
      card.scheduled_days,
      card.learning_steps,
      card.reps,
      card.lapses,
      card.state,
      card.last_review ?? null,
      userId,
      key
    );
    run(
      'INSERT INTO review_logs (id, user_id, word, rating, reviewed_at, elapsed_days) VALUES (?, ?, ?, ?, ?, ?)',
      randomBytes(16).toString('hex'),
      userId,
      key,
      rating,
      now.toISOString(),
      elapsedDays
    );
  });
  return card;
}

/**
 * Перенос списка из localStorage в аккаунт. Слова, которые в аккаунте уже есть, не трогаем:
 * накопленный прогресс повторений важнее того, что лежит в браузере.
 */
export function importSavedWords(userId: string, incoming: SavedWords): number {
  const existing = getSavedWords(userId);
  let added = 0;
  tx(() => {
    for (const [key, word] of Object.entries(incoming)) {
      if (!word || existing[key]) continue;
      upsertSavedWord(userId, key, { ...word, srs: word.srs ?? newCard() });
      added += 1;
    }
  });
  return added;
}

// --- позиции чтения ----------------------------------------------------------------------

export interface Position {
  bookId: string;
  chapterId: string;
  y: number;
  percent: number;
  updatedAt: string;
}

export function getPositions(userId: string): Record<string, Position> {
  const positions: Record<string, Position> = {};
  for (const row of all('SELECT * FROM positions WHERE user_id = ? ORDER BY updated_at DESC', userId)) {
    positions[String(row.book_id)] = {
      bookId: String(row.book_id),
      chapterId: String(row.chapter_id),
      y: Number(row.scroll_y),
      percent: Number(row.percent),
      updatedAt: String(row.updated_at),
    };
  }
  return positions;
}

export function setPosition(
  userId: string,
  bookId: string,
  chapterId: string,
  y: number,
  percent: number
): void {
  run(
    `INSERT INTO positions (user_id, book_id, chapter_id, scroll_y, percent, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, book_id) DO UPDATE SET
       chapter_id = excluded.chapter_id,
       scroll_y = excluded.scroll_y,
       percent = excluded.percent,
       updated_at = excluded.updated_at`,
    userId,
    bookId,
    chapterId,
    Math.max(0, Math.round(y)),
    Math.min(1, Math.max(0, percent)),
    new Date().toISOString()
  );
}

// --- грамматика ---------------------------------------------------------------------------

export function getLearnedRules(userId: string): Record<string, string> {
  const learned: Record<string, string> = {};
  for (const row of all('SELECT rule_id, learned_at FROM grammar_progress WHERE user_id = ?', userId)) {
    learned[String(row.rule_id)] = String(row.learned_at);
  }
  return learned;
}

/** Явное «отметить/снять», а не переключатель: так запрос можно безопасно повторить. */
export function setLearnedRule(userId: string, ruleId: string, learned: boolean): void {
  if (learned) {
    run(
      `INSERT INTO grammar_progress (user_id, rule_id, learned_at) VALUES (?, ?, ?)
       ON CONFLICT(user_id, rule_id) DO NOTHING`,
      userId,
      ruleId,
      new Date().toISOString()
    );
  } else {
    run('DELETE FROM grammar_progress WHERE user_id = ? AND rule_id = ?', userId, ruleId);
  }
}
