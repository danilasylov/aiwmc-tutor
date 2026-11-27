import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { badRequest, readJson, withUser } from '../../../lib/api';
import { normWord } from '../../../lib/data';
import { one, run } from '../../../lib/db';

/** Тренировки, ответы в которых идут в график «Повторения по дням» (расписание не трогают). */
const MODES = new Set(['cloze']);

/**
 * Отметка «слово пройдено в тренировке» — только для дашборда (practice_logs, миграция 030).
 * Слово должно быть в списке человека: иначе в журнал можно было бы писать что угодно.
 */
export async function POST(request: Request): Promise<NextResponse> {
  return withUser(request, async (user) => {
    const body = await readJson(request);
    const word = normWord(String(body?.word ?? ''));
    const mode = String(body?.mode ?? '');
    if (!word || !MODES.has(mode)) return badRequest('Неверный запрос');
    if (!one('SELECT 1 FROM saved_words WHERE user_id = ? AND word = ?', user.id, word)) {
      return NextResponse.json({ error: 'Слово не найдено' }, { status: 404 });
    }
    run(
      'INSERT INTO practice_logs (id, user_id, word, mode, practiced_at) VALUES (?, ?, ?, ?, ?)',
      randomBytes(16).toString('hex'),
      user.id,
      word,
      mode,
      new Date().toISOString()
    );
    return NextResponse.json({ ok: true });
  });
}
