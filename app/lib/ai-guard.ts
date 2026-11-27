import { tooSoon } from './ai-rate-limit';
import { getAiQuota, isBudgetExhausted } from './ai-usage';
import type { User } from './auth';

export interface AiRefusal {
  status: number;
  error: string;
  code?: 'rate' | 'quota';
}

export function checkAiSpend(user: User, quotaError: string | null, usesPaidProvider = true): AiRefusal | null {
  if (quotaError !== null && getAiQuota(user.id).remaining <= 0) {
    return { status: 429, error: quotaError, code: 'quota' };
  }
  if (usesPaidProvider && isBudgetExhausted()) {
    return { status: 503, error: 'ИИ временно недоступен: исчерпан общий месячный бюджет' };
  }
  if (tooSoon(user.id)) {
    return { status: 429, error: 'Слишком часто — подождите пару секунд', code: 'rate' };
  }
  return null;
}
