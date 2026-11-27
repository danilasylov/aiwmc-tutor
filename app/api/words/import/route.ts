import { NextResponse } from 'next/server';
import { badRequest, readJson, withUser } from '../../../lib/api';
import { getSavedWords, importSavedWords } from '../../../lib/progress';
import type { SavedWords } from '../../../lib/types';

/** Перенос списка слов из localStorage браузера в аккаунт — разовая операция на /account. */
export async function POST(request: Request): Promise<NextResponse> {
  return withUser(request, async (user) => {
    const body = await readJson(request);
    const incoming = body?.words;
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
      return badRequest('Нет списка слов');
    }
    const added = importSavedWords(user.id, incoming as SavedWords);
    return NextResponse.json({ added, words: getSavedWords(user.id) });
  });
}
