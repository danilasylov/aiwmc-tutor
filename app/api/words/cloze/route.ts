import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { badRequest, readJson, withUser } from '../../../lib/api';
import { all, one, run, tx } from '../../../lib/db';

/** Открыть сохранённый круг или начать новый после завершения предыдущего. */
export async function POST(request: Request): Promise<NextResponse> {
  return withUser(request, (user) => {

    const round = tx(() => {
      const eligible = all(
        `SELECT word FROM saved_words
         WHERE user_id = ? AND (json_array_length(translations) > 0 OR COALESCE(sentence, '') <> '')
         ORDER BY RANDOM()`,
        user.id
      ).map((row) => String(row.word));
      const stored = one('SELECT * FROM cloze_rounds WHERE user_id = ?', user.id);
      if (!stored || stored.finished) {
        const id = randomUUID();
        run(
          `INSERT INTO cloze_rounds (user_id, round_id, words) VALUES (?, ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET round_id = excluded.round_id, words = excluded.words,
             last_word = NULL, updated_at = 0, finished = 0`,
          user.id, id, JSON.stringify(eligible)
        );
        return { id, order: eligible, lastWord: null, updatedAt: 0 };
      }

      const order = JSON.parse(String(stored.words)) as string[];
      const current = new Set(eligible);
      const kept = new Set(order.filter((word) => current.has(word)));
      const next = [...kept, ...eligible.filter((word) => !kept.has(word))];
      const last = typeof stored.last_word === 'string' ? stored.last_word : null;
      const index = last === null ? -1 : order.indexOf(last);
      const lastWord = index < 0 || (last !== null && kept.has(last))
        ? last
        : order.slice(index + 1).find((word) => kept.has(word))
          ?? next[kept.size]
          ?? order.slice(0, index).findLast((word) => kept.has(word))
          ?? null;
      if (JSON.stringify(next) !== stored.words || lastWord !== last) {
        run('UPDATE cloze_rounds SET words = ?, last_word = ? WHERE user_id = ?', JSON.stringify(next), lastWord, user.id);
      }
      return { id: String(stored.round_id), order: next, lastWord, updatedAt: Number(stored.updated_at) };
    });

    return NextResponse.json(round);
  });
}

/** Сохранить проверенное задание или завершение круга. Повторная отправка безопасна. */
export async function PUT(request: Request): Promise<NextResponse> {
  return withUser(request, async (user) => {
    const body = await readJson(request);
    const { roundId, word, updatedAt } = body ?? {};
    if (
      typeof roundId !== 'string' ||
      (word !== null && (typeof word !== 'string' || !word)) ||
      typeof updatedAt !== 'number' || !Number.isSafeInteger(updatedAt) || updatedAt <= 0
    ) {
      return badRequest('Неверный запрос');
    }

    run(
      `UPDATE cloze_rounds SET last_word = ?, updated_at = ?, finished = ?
       WHERE user_id = ? AND round_id = ? AND finished = 0 AND updated_at < ?
         AND (? IS NULL OR EXISTS (SELECT 1 FROM json_each(words) WHERE value = ?))`,
      word, updatedAt, word === null ? 1 : 0, user.id, roundId, updatedAt, word, word
    );
    return NextResponse.json({ ok: true });
  });
}
