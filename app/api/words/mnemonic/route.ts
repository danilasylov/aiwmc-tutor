import { NextResponse } from 'next/server';
import { badRequest, readJson, withUser } from '../../../lib/api';
import { normWord } from '../../../lib/data';
import { generateMnemonic } from '../../../lib/mnemonics';

/**
 * Мнемоническая подсказка к слову — вся логика в app/lib/mnemonics.ts. Уже составленная (кем
 * угодно — подсказка общая на слово) отдаётся бесплатно. Другую подсказку составляет только
 * владелец, из словаря мнемоники (/api/admin/mnemonics).
 */
export async function POST(request: Request): Promise<NextResponse> {
  return withUser(request, async (user) => {
    const body = await readJson(request);
    const word: unknown = body?.word;
    if (typeof word !== 'string' || !word.trim()) return badRequest('Нет слова');

    const result = await generateMnemonic(user, normWord(word));
    if (!result.ok) {
      return NextResponse.json({ error: result.error, code: result.code }, { status: result.status });
    }
    return NextResponse.json({
      word: result.word,
      mnemonic: result.mnemonic,
      none: result.none,
      vote: result.vote,
    });
  });
}
