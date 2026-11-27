import { NextResponse } from 'next/server';
import { callAiEngine } from '../../lib/ai-engine';
import { badRequest, readJson, withUser } from '../../lib/api';
import { checkAiSpend } from '../../lib/ai-guard';
import { cacheAnalysis, getCachedAnalysis, recordAiUsage } from '../../lib/ai-usage';

// Поле model сохранено для совместимости протокола; модель Dahl задаёт серверный клиент.
const MODEL = 'deepseek/deepseek-v4-flash';
const MAX_TOKENS = 500;

const SYSTEM_PROMPT =
  'Ты помогаешь читателю, изучающему английский по художественным книгам. Тебе дают одно ' +
  'предложение из книги. Ответь кратко на русском: 1) точный перевод предложения; 2) 1-3 ' +
  'коротких заметки о грамматике или лексике, если в предложении есть что-то нетривиальное ' +
  '(инверсия, сослагательное наклонение, фразовый глагол, идиома, устаревшая форма). Если ' +
  'предложение простое — так и скажи одной фразой, не выдумывай сложность. Без вступлений и ' +
  'общих фраз, сразу по делу.';

export async function POST(request: Request): Promise<NextResponse> {
  return withUser(request, async (user) => {
    const body = await readJson(request);
    const sentence = typeof body?.sentence === 'string' ? body.sentence.trim() : '';
    if (!sentence) return badRequest('Пустое предложение');

    const cached = getCachedAnalysis(sentence);
    if (cached !== null) {
      recordAiUsage(user.id, sentence, true);
      return NextResponse.json({ analysis: cached });
    }

    const refusal = checkAiSpend(user, 'Дневной лимит ИИ исчерпан. Счётчик обновится в 00:00 UTC.');
    if (refusal) return NextResponse.json({ error: refusal.error, code: refusal.code }, { status: refusal.status });

    // Неудавшийся вызов не тратит квоту — она списывается только после успешного ответа.
    const result = await callAiEngine({
      sentence,
      systemPrompt: SYSTEM_PROMPT,
      model: MODEL,
      maxTokens: MAX_TOKENS,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 502 });
    }

    cacheAnalysis(sentence, result.analysis, result.model ?? MODEL);
    // usage — фактические токены и необязательная цена от провайдера, если движок их прислал; без них
    // recordAiUsage пишет прежнюю оценку (см. billing.ts::estimateCost).
    recordAiUsage(user.id, sentence, false, result.usage);
    return NextResponse.json({ analysis: result.analysis });
  });
}
