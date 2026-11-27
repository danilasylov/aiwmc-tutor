/**
 * Серверный клиент Dahl с резервом Vercel → OpenRouter для всех ИИ-функций. Наружу уходят только текст,
 * системный промпт и параметры задачи. Квоты, кэш и учёт пользователей остаются здесь.
 * DAHL_API_KEY хранится в окружении основного приложения и не передаётся браузеру.
 */
const DEFAULT_DAHL_MODEL = 'deepseek-ai/DeepSeek-V4-Flash-0731';

export interface EngineRequest {
  sentence: string;
  systemPrompt: string;
  model: string;
  maxTokens: number;
  /** Без явной температуры используется 0.3. */
  temperature?: number;
}

/** Реальные токены и необязательная цена в USD из ответа Dahl. */
export interface EngineUsage {
  promptTokens: number;
  completionTokens: number;
  costUsd?: number;
  provider?: string;
  model?: string;
}

export type EngineResult =
  | { ok: true; analysis: string; provider?: string; model?: string; usage?: EngineUsage }
  | { ok: false; error: string };

// Single-process circuit breaker: only availability failures count, never bad input.
let failures = 0;
let retryAt = 0;
let probing = false;
const UNAVAILABLE = 'Сервис ИИ сейчас недоступен, попробуйте позже';
type Attempt = EngineResult & { retryable?: boolean; reason?: string };

function relayConfig(): { url: string; secret: string } | null {
  const secret = process.env.AI_ENGINE_SECRET?.trim();
  try {
    const url = new URL(process.env.AI_ENGINE_URL?.trim() || '');
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || !secret) return null;
    return { url: url.href, secret };
  } catch { return null; }
}

export async function callAiEngine(req: EngineRequest): Promise<EngineResult> {
  const relay = relayConfig();
  const key = process.env.DAHL_API_KEY?.trim();
  const model = process.env.DAHL_MODEL?.trim() || DEFAULT_DAHL_MODEL;
  const fallbackModel = process.env.DAHL_FALLBACK_MODEL?.trim();
  if (!key && !relay) return { ok: false, error: 'ИИ ещё не настроен. Попросите администратора подключить провайдера.' };
  const deadline = Date.now() + 55_000;
  const skipDahl = Boolean(relay && (Date.now() < retryAt || probing));
  if (key && !skipDahl) {
    const isProbe = retryAt > 0;
    if (isProbe) probing = true;
    let result: Attempt;
    try {
      result = await callDahl(req, key, model, relay ? 20_000 : 55_000);
      if (!result.ok && result.reason === 'model_concurrency' && fallbackModel && fallbackModel !== model) {
        const reserve = relay ? 25_000 : 0;
        result = await callDahl(req, key, fallbackModel, Math.max(1, Math.min(35_000, deadline - Date.now() - reserve)));
      }
    } finally { if (isProbe) probing = false; }
    if (result.ok) {
      failures = 0;
      retryAt = 0;
      return result;
    }
    console.warn(JSON.stringify({ event: 'ai_attempt_failed', provider: 'dahl', reason: result.reason }));
    if (!result.retryable) return result;
    if (++failures >= 3) retryAt = Date.now() + 60_000;
    if (!relay) return result;
  }
  if (!relay) return { ok: false, error: UNAVAILABLE };
  return callRelay(req, relay, Math.max(1, Math.min(35_000, deadline - Date.now())));
}

async function callDahl(req: EngineRequest, key: string, model: string, timeout: number): Promise<Attempt> {
  try {
    const response = await fetch('https://inference.dahl.global/v1/chat/completions', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeout),
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        max_tokens: req.maxTokens,
        chat_template_kwargs: { enable_thinking: false },
        temperature: temperatureOf(req.temperature),
        messages: [{ role: 'system', content: req.systemPrompt }, { role: 'user', content: req.sentence }],
      }),
    });
    if (!response.ok) {
      const rateLimit = response.status === 429 ? await response.json().catch(() => null) : null;
      return {
        ok: false, error: UNAVAILABLE,
        reason: rateLimit?.error?.code === 'model_concurrency' ? 'model_concurrency' : `http_${response.status}`,
        // 403 can be moderation; do not bypass it through another provider.
        retryable: [401, 402, 408, 429].includes(response.status) || response.status >= 500,
      };
    }
    const data = await response.json();
    const choice = data?.choices?.[0];
    if (choice?.finish_reason === 'content_filter') return { ok: false, error: UNAVAILABLE, retryable: false, reason: 'content_filter' };
    const analysis = choice?.message?.content;
    if (data?.error || choice?.error || choice?.finish_reason === 'error' || typeof analysis !== 'string' || !analysis.trim()) {
      return { ok: false, error: UNAVAILABLE, retryable: true, reason: 'invalid_response' };
    }
    return { ok: true, analysis, provider: 'dahl', model, usage: withSource(parseUsage(data.usage), 'dahl', model) };
  } catch {
    return { ok: false, error: UNAVAILABLE, retryable: true, reason: 'network_timeout_or_json' };
  }
}

async function callRelay(req: EngineRequest, relay: { url: string; secret: string }, timeout: number): Promise<EngineResult> {
  try {
    const response = await fetch(relay.url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeout),
      headers: { Authorization: `Bearer ${relay.secret}`, 'Content-Type': 'application/json' },
      // Explicit allowlist: never forward caller account data or a provider key.
      body: JSON.stringify({ sentence: req.sentence, systemPrompt: req.systemPrompt,
        model: req.model, maxTokens: req.maxTokens, temperature: temperatureOf(req.temperature) }),
    });
    const data = await response.json();
    if (!response.ok || data?.error || typeof data?.analysis !== 'string' || !data.analysis.trim() ||
        data.provider !== 'openrouter' || typeof data.model !== 'string') throw Error('Invalid relay response');
    const usage = data.usage;
    return { ok: true, analysis: data.analysis, provider: 'openrouter', model: data.model,
      usage: withSource(parseUsage(usage && { prompt_tokens: usage.promptTokens, completion_tokens: usage.completionTokens, cost: usage.costUsd }), 'openrouter', data.model) };
  } catch {
    console.warn(JSON.stringify({ event: 'ai_attempt_failed', provider: 'openrouter', reason: 'relay_failure' }));
    return { ok: false, error: UNAVAILABLE };
  }
}

function temperatureOf(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1.5 ? value : 0.3;
}

function withSource(usage: EngineUsage | undefined, provider: string, model: string): EngineUsage {
  return { promptTokens: usage?.promptTokens ?? 0, completionTokens: usage?.completionTokens ?? 0,
    costUsd: usage?.costUsd, provider, model };
}

/** Числа приходят по сети — проверяем их здесь, а не верим на слово. */
function parseUsage(raw: unknown): EngineUsage | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const u = raw as Record<string, unknown>;
  const promptTokens = u.prompt_tokens;
  const completionTokens = u.completion_tokens;
  const costUsd = u.cost;
  if (typeof promptTokens !== 'number' || typeof completionTokens !== 'number' ||
      !Number.isFinite(promptTokens) || !Number.isFinite(completionTokens) ||
      promptTokens < 0 || completionTokens < 0) return undefined;
  return {
    promptTokens: Math.max(0, Math.round(promptTokens)),
    completionTokens: Math.max(0, Math.round(completionTokens)),
    costUsd: typeof costUsd === 'number' && Number.isFinite(costUsd) && costUsd >= 0 ? costUsd : undefined,
  };
}
