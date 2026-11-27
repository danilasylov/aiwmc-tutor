import { NextResponse } from 'next/server';
import { badRequest, readJson, withUser } from '../../lib/api';
import { checkAiSpend } from '../../lib/ai-guard';
import { cacheAnalysis, getCachedAnalysis, recordAiUsage } from '../../lib/ai-usage';
import { analyzeLocally } from '../../lib/local-sentence-ai';

export async function POST(request: Request): Promise<NextResponse> {
  return withUser(request, async (user) => {
    const body = await readJson(request);
    const sentence = typeof body?.sentence === 'string' ? body.sentence.trim() : '';
    if (!sentence) return badRequest('Пустое предложение');
    if (sentence.length > 1600) return badRequest('Для разбора выберите предложение до 1600 символов');

    const cached = getCachedAnalysis(user.id, sentence);
    if (cached !== null) {
      recordAiUsage(user.id, sentence, true);
      return NextResponse.json({ analysis: cached });
    }

    const refusal = checkAiSpend(user, 'Дневной лимит ИИ исчерпан. Счётчик обновится в 00:00 UTC.', false);
    if (refusal) return NextResponse.json({ error: refusal.error, code: refusal.code }, { status: refusal.status });

    const result = await analyzeLocally(sentence, request.signal);
    if (!result.ok) {
      return NextResponse.json({ error: result.error, code: 'code' in result ? result.code : undefined }, { status: result.status });
    }
    cacheAnalysis(user.id, sentence, result.analysis);
    recordAiUsage(user.id, sentence, false, result.usage);
    return NextResponse.json({ analysis: result.analysis });
  });
}
