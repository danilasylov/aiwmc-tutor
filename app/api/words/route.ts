import { NextResponse } from 'next/server';
import { badRequest, readJson, withUser } from '../../lib/api';
import { normWord } from '../../lib/data';
import { deleteSavedWord, getSavedWords, upsertSavedWord } from '../../lib/progress';
import { newCard } from '../../lib/srs';
import type { SavedWord } from '../../lib/types';

export async function GET(request: Request): Promise<NextResponse> {
  return withUser(request, (user) => NextResponse.json({ words: getSavedWords(user.id) }));
}

/** Сохранение слова. Идемпотентно: повтор запроса не сбрасывает расписание повторений. */
export async function PUT(request: Request): Promise<NextResponse> {
  return withUser(request, async (user) => {
    const body = await readJson(request);
    const raw = body?.word;
    if (!raw || typeof raw !== 'object') return badRequest('Нет слова');

    const word = raw as Partial<SavedWord>;
    if (typeof word.word !== 'string' || !word.word.trim()) return badRequest('Пустое слово');

    const entry: SavedWord = {
      word: word.word,
      p: typeof word.p === 'string' ? word.p : '',
      r: Array.isArray(word.r) ? word.r.filter((t): t is string => typeof t === 'string') : [],
      base: typeof word.base === 'string' ? word.base : undefined,
      bookId: typeof word.bookId === 'string' ? word.bookId : '',
      bookTitle: typeof word.bookTitle === 'string' ? word.bookTitle : '',
      addedAt: typeof word.addedAt === 'string' ? word.addedAt : new Date().toISOString(),
      // Единственное поле, куда клиент кладёт произвольный текст, а не короткий
      // идентификатор, — поэтому режется по длине. 600 символов с запасом покрывают самое
      // длинное предложение у Толкина и всё равно больше, чем влезет в карточку.
      sentence:
        typeof word.sentence === 'string' && word.sentence.trim()
          ? word.sentence.trim().slice(0, 600)
          : undefined,
      starredAt: typeof word.starredAt === 'string' ? word.starredAt : undefined,
      srs: word.srs ?? newCard(),
    };
    upsertSavedWord(user.id, normWord(entry.word), entry);
    return NextResponse.json({ ok: true });
  });
}

export async function DELETE(request: Request): Promise<NextResponse> {
  return withUser(request, (user) => {
    const word = new URL(request.url).searchParams.get('word');
    if (!word) return badRequest('Не указано слово');
    deleteSavedWord(user.id, normWord(word));
    return NextResponse.json({ ok: true });
  });
}
