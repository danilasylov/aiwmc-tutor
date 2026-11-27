import { NextResponse } from 'next/server';
import { badRequest, readJson, withUser } from '../../../lib/api';
import { generateExamples } from '../../../lib/examples';

/** Предложения для режима «пропуск в предложении» — вся логика в app/lib/examples.ts. */
export async function POST(request: Request): Promise<NextResponse> {
  return withUser(request, async (user) => {
    const body = await readJson(request);
    const raw: unknown = body?.words;
    if (!Array.isArray(raw)) return badRequest('Нет списка слов');
    const words = raw.filter((w): w is string => typeof w === 'string');

    const result = await generateExamples(user, words);
    if (!result.ok) {
      return NextResponse.json({ error: result.error, code: result.code }, { status: result.status });
    }
    return NextResponse.json({ examples: result.examples, failed: result.failed });
  });
}
