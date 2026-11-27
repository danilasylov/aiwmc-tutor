'use client';

import { createStore, enqueue } from './sync';

/**
 * Отметки «правило изучено». Раньше жили только в localStorage, теперь — в таблице
 * grammar_progress; localStorage остался кэшем. Ключ записи — id правила из
 * app/lib/grammar.ts, значение — дата отметки (ISO).
 */

export type LearnedRules = Record<string, string | undefined>;

const store = createStore<LearnedRules>('grammar', async () => {
  const response = await fetch('/api/grammar');
  if (!response.ok) return null;
  const data = (await response.json()) as { learned?: LearnedRules };
  return data.learned ?? {};
});

/** Для компонентов: null, пока ничего не загружено. */
export function useLearnedRules(): LearnedRules | null {
  return store.use();
}

export function readLearned(): LearnedRules {
  return store.get() ?? {};
}

/** Ставит или снимает отметку у одного правила и возвращает обновлённый набор. */
export function toggleLearned(ruleId: string): LearnedRules {
  const learned = { ...readLearned() };
  const next = !learned[ruleId];
  if (next) learned[ruleId] = new Date().toISOString();
  else delete learned[ruleId];
  store.set(learned);
  // В очередь уходит целевое состояние, а не «переключить»: так повтор запроса безопасен.
  enqueue({ kind: 'grammar:set', ruleId, learned: next });
  return learned;
}

/** Сколько правил из списка уже отмечено — для строки прогресса темы. */
export function countLearned(learned: LearnedRules, ruleIds: string[]): number {
  return ruleIds.filter((id) => !!learned[id]).length;
}
