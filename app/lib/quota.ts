'use client';

import { createStore } from './sync';

/** Остаток квоты ИИ-разбора — показывается проактивно в карточке слова (этап 4). */
export interface AiQuota {
  limit: number;
  used: number;
  remaining: number;
  unlimited: boolean;
}

const store = createStore<AiQuota>('ai-quota', async () => {
  const response = await fetch('/api/ai-quota');
  if (!response.ok) return null;
  return (await response.json()) as AiQuota;
});

export function useAiQuota(): AiQuota | null {
  return store.use();
}

/** После успешного (не из кэша) разбора остаток меняется — перечитать со следующего кадра. */
export function refreshAiQuota(): void {
  store.refresh();
}
