import { NextResponse } from 'next/server';
import { badRequest, readJson, withUser } from '../../../lib/api';
import { refreshTranslations } from '../../../lib/translations-refresh';

/**
 * «Актуализировать переводы» в «Моих словах» — одна пачка слов за запрос, вся логика в
 * app/lib/translations-refresh.ts. Заменил прежний /api/words/translation (принять
 * предложение «чаще переводят иначе» из «Мнемоники», убрано 2026-09-23).
 */
export async function POST(request: Request): Promise<NextResponse> {
  return withUser(request, async (user) => {
    const body = await readJson(request);
    const raw: unknown = body?.words;
    if (!Array.isArray(raw)) return badRequest('Нет списка слов');
    const words = raw.filter((w): w is string => typeof w === 'string');

    const result = await refreshTranslations(user, words);
    if (!result.ok) {
      return NextResponse.json({ error: result.error, code: result.code }, { status: result.status });
    }
    return NextResponse.json({ updated: result.updated, failed: result.failed });
  });
}
