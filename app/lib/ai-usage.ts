import { createHash, randomBytes } from 'node:crypto';
import { one, run } from './db';
import type { EngineUsage } from './ai-engine';

function newId(): string {
  return randomBytes(16).toString('hex');
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

const AI_DAILY_LIMIT = 100;
const AI_MONTHLY_BUDGET_USD = Number(process.env.AI_MONTHLY_BUDGET_USD || 10);

function periodKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function getAiQuota(userId: string) {
  const period = periodKey();
  const row = one('SELECT ai_calls FROM usage WHERE user_id = ? AND period = ?', userId, period);
  const used = Number(row?.ai_calls ?? 0);
  return {
    limit: AI_DAILY_LIMIT,
    used,
    remaining: Math.max(0, AI_DAILY_LIMIT - used),
    resetsAt: new Date(Date.parse(period) + 86_400_000).toISOString(),
  };
}

// --- кэш разборов (общий на всех пользователей) ------------------------------------------

/** Нормализация перед хэшем: те же пробелы/регистр не должны давать разные записи кэша. */
export function sentenceHash(sentence: string): string {
  return sha256(sentence.trim().toLowerCase().replace(/\s+/g, ' '));
}

export function getCachedAnalysis(sentence: string): string | null {
  const row = one('SELECT analysis FROM analysis_cache WHERE sentence_hash = ?', sentenceHash(sentence));
  return row ? String(row.analysis) : null;
}

export function cacheAnalysis(sentence: string, analysis: string, model: string): void {
  run(
    `INSERT INTO analysis_cache (sentence_hash, sentence, analysis, model, created_at)
     VALUES (?, ?, ?, ?, ?) ON CONFLICT(sentence_hash) DO NOTHING`,
    sentenceHash(sentence),
    sentence,
    analysis,
    model,
    new Date().toISOString()
  );
}

// --- стоимость и общий месячный потолок ---------------------------------------------------

/** Оценка для провайдера, который вернул ответ без стоимости. */
export function estimateCost(cacheHit: boolean): number {
  if (cacheHit) return 0;
  return (200 / 1_000_000) * 0.0679 + (250 / 1_000_000) * 0.168;
}

export function monthlySpendUsd(month: string = new Date().toISOString().slice(0, 7)): number {
  const row = one(`SELECT SUM(cost_est) AS total FROM ai_log WHERE at LIKE ? || '%'`, month);
  return Number(row?.total ?? 0);
}

export function isBudgetExhausted(): boolean {
  return monthlySpendUsd() >= AI_MONTHLY_BUDGET_USD;
}

/**
 * Пишется только после успешного ответа — неудавшийся вызов вверх по течению не должен
 * стоить пользователю квоты. Кэш-попадание пишется в ai_log для аудита, но не в usage:
 * "попадание в кэш не списывает квоту" — ключевое решение из плана.
 *
 * usage — токены и необязательная цена от провайдера (через ai-engine). Если цена есть, в cost_est
 * ложится настоящая цена ответа, а не estimateCost(); токены сохраняются рядом, и отчёт
 * владельца в /admin показывает точные числа. Когда его нет (движок старой версии, ответ
 * без usage), поведение прежнее — оценка и нули в токенах, по которым отчёт и отличает
 * приблизительные строки от точных.
 */
export function recordAiUsage(
  userId: string,
  sentence: string,
  cacheHit: boolean,
  usage?: EngineUsage,
  /** false — в журнал (и в расход) пишется, но в дневную квоту не идёт: актуализация переводов. */
  countQuota = true
): void {
  if (!cacheHit && countQuota) {
    const period = periodKey();
    run(
      `INSERT INTO usage (user_id, period, ai_calls) VALUES (?, ?, 1)
       ON CONFLICT(user_id, period) DO UPDATE SET ai_calls = ai_calls + 1`,
      userId,
      period
    );
  }
  // Попадание в кэш ничего не стоит и никаких токенов не жжёт, чей бы usage ни передали.
  const real = cacheHit ? undefined : usage;
  run(
    `INSERT INTO ai_log (id, user_id, at, sentence_hash, cache_hit, cost_est, prompt_tokens, completion_tokens, provider, model)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    newId(),
    userId,
    new Date().toISOString(),
    sentenceHash(sentence),
    cacheHit ? 1 : 0,
    real?.costUsd ?? estimateCost(cacheHit),
    real ? real.promptTokens : 0,
    real ? real.completionTokens : 0,
    real?.provider ?? null,
    real?.model ?? null
  );
}
