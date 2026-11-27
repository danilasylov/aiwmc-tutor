import { timingSafeEqual } from 'node:crypto';

/** Isolated OpenRouter relay. Only task text and generation parameters cross this boundary. */
export const runtime = 'nodejs';
export const maxDuration = 45;
const DEFAULT_OPENROUTER_MODEL = 'deepseek/deepseek-v4-flash';

interface EngineBody {
  sentence: string;
  systemPrompt: string;
  model: string;
  maxTokens: number;
  /** Необязательная (2026-09-22, мнемоника): без неё — 0.3, как было всегда. */
  temperature?: number;
}

const DEFAULT_TEMPERATURE = 0.3;

/** Температура из запроса, если она разумная, иначе прежние 0.3. */
function temperatureOf(body: EngineBody): number {
  const t = body.temperature;
  return typeof t === 'number' && Number.isFinite(t) && t >= 0 && t <= 1.5 ? t : DEFAULT_TEMPERATURE;
}

function isEngineBody(value: unknown): value is EngineBody {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.sentence === 'string' &&
    v.sentence.trim().length > 0 &&
    typeof v.systemPrompt === 'string' &&
    v.systemPrompt.trim().length > 0 &&
    typeof v.model === 'string' &&
    v.model.trim().length > 0 &&
    typeof v.maxTokens === 'number' &&
    Number.isInteger(v.maxTokens) &&
    v.maxTokens > 0 && v.maxTokens <= 4096 &&
    v.sentence.length <= 100_000 && v.systemPrompt.length <= 50_000
  );
}

/** Сравнение постоянным временем — секрет из заголовка не должен угадываться по задержке ответа. */
function isAuthorized(request: Request): boolean {
  const expected = process.env.AI_ENGINE_SECRET;
  if (!expected) return false;
  const header = request.headers.get('authorization') ?? '';
  const given = header.startsWith('Bearer ') ? header.slice(7) : '';
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Результат одной попытки у одного провайдера — успех с текстом или причина отказа. */
type Attempt = { ok: true; analysis: string; usage?: ReturnType<typeof pickUsage> } | { ok: false; error: string };

async function callOpenRouter(apiKey: string, body: EngineBody): Promise<Attempt> {
  let upstream: Response;
  try {
    upstream = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(30_000),
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: process.env.OPENROUTER_MODEL?.trim() || DEFAULT_OPENROUTER_MODEL,
        max_tokens: body.maxTokens,
        reasoning: { enabled: false },
        temperature: temperatureOf(body),
        messages: [
          { role: 'system', content: body.systemPrompt },
          { role: 'user', content: body.sentence },
        ],
      }),
    });
  } catch {
    return { ok: false, error: 'Не удалось связаться с OpenRouter' };
  }

  if (!upstream.ok) {
    return { ok: false, error: `OpenRouter: HTTP ${upstream.status}` };
  }

  const data = await upstream.json().catch(() => null);
  if (data?.error || data?.choices?.[0]?.error || ['error', 'content_filter'].includes(data?.choices?.[0]?.finish_reason)) {
    return { ok: false, error: 'OpenRouter вернул ошибку генерации' };
  }
  const analysis = data?.choices?.[0]?.message?.content;
  if (typeof analysis !== 'string' || !analysis.trim()) {
    return { ok: false, error: 'Пустой ответ OpenRouter' };
  }
  return { ok: true, analysis, usage: pickUsage(data) };
}

export async function POST(request: Request): Promise<Response> {
  if (!isAuthorized(request)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const openrouterKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!openrouterKey) {
    return Response.json({ error: 'OPENROUTER_API_KEY не задан' }, { status: 500 });
  }

  if (Number(request.headers.get('content-length')) > 200_000) return Response.json({ error: 'Request too large' }, { status: 413 });
  // Bound streamed bodies too, rather than trusting Content-Length.
  const reader = request.body?.getReader();
  if (!reader) return Response.json({ error: 'Empty body' }, { status: 400 });
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 200_000) { await reader.cancel(); return Response.json({ error: 'Request too large' }, { status: 413 }); }
    chunks.push(value);
  }
  let body: unknown;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { return Response.json({ error: 'Invalid JSON' }, { status: 400 }); }
  if (!isEngineBody(body)) {
    return Response.json({ error: 'Некорректный запрос' }, { status: 400 });
  }

  const result = await callOpenRouter(openrouterKey, body);
  if (!result.ok) {
    return Response.json({ error: result.error }, { status: 502 });
  }
  return Response.json({ analysis: result.analysis, usage: result.usage, provider: 'openrouter',
    model: process.env.OPENROUTER_MODEL?.trim() || DEFAULT_OPENROUTER_MODEL }, { headers: { 'Cache-Control': 'no-store' } });
}

/** Токены OpenRouter сохраняются отдельно от цены: отсутствие цены не означает нулевой расход. */
function pickUsage(data: unknown): { promptTokens: number; completionTokens: number; costUsd?: number } | undefined {
  const usage = (data as { usage?: Record<string, unknown> } | null)?.usage;
  if (!usage || typeof usage !== 'object') return undefined;
  const promptTokens = usage.prompt_tokens;
  const completionTokens = usage.completion_tokens;
  if (typeof promptTokens !== 'number' || typeof completionTokens !== 'number' ||
      !Number.isFinite(promptTokens) || !Number.isFinite(completionTokens) ||
      promptTokens < 0 || completionTokens < 0) return undefined;
  const cost = usage.cost;
  return {
    promptTokens: Math.max(0, Math.round(promptTokens)),
    completionTokens: Math.max(0, Math.round(completionTokens)),
    costUsd: typeof cost === 'number' && Number.isFinite(cost) && cost >= 0 ? cost : undefined,
  };
}
