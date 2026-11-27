import { NextResponse } from 'next/server';
import { badRequest, readJson, withUser } from '../../../../lib/api';
import { normWord } from '../../../../lib/data';
import { voteMnemonic } from '../../../../lib/mnemonics';

/** Лайк (1), дизлайк (-1) или снятие голоса (0) подсказке к слову из своего списка. */
export async function POST(request: Request): Promise<NextResponse> {
  return withUser(request, async (user) => {
    const body = await readJson(request);
    const word: unknown = body?.word;
    if (typeof word !== 'string' || !word.trim()) return badRequest('Нет слова');

    const result = voteMnemonic(user, normWord(word), Number(body?.vote));
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({
      word: result.word,
      mnemonic: result.mnemonic,
      none: result.none,
      vote: result.vote,
    });
  });
}
