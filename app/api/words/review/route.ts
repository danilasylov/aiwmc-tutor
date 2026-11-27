import { NextResponse } from 'next/server';
import { badRequest, readJson, withUser } from '../../../lib/api';
import { normWord } from '../../../lib/data';
import { reviewSavedWord } from '../../../lib/progress';
import type { Grade } from '../../../lib/srs';

const GRADES = new Set([1, 2, 3, 4]);

/**
 * Оценку считает сервер: карточка и строка журнала должны записаться одной транзакцией.
 * Запрос не идемпотентен — повтор сдвинет расписание ещё раз, поэтому в офлайн-очередь
 * повторения не попадают (см. app/lib/sync.ts).
 */
export async function POST(request: Request): Promise<NextResponse> {
  return withUser(request, async (user) => {
    const body = await readJson(request);
    const word = String(body?.word ?? '');
    const rating = Number(body?.rating);
    if (!word) return badRequest('Не указано слово');
    if (!GRADES.has(rating)) return badRequest('Недопустимая оценка');

    const card = reviewSavedWord(user.id, normWord(word), rating as Grade);
    if (!card) return NextResponse.json({ error: 'Слово не найдено' }, { status: 404 });
    return NextResponse.json({ srs: card });
  });
}
