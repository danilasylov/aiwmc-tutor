/**
 * Rate limit на /api/sentence-analysis — 1 запрос в 3 секунды на пользователя. В памяти
 * процесса, а не строкой в SQLite: тот же выбор и то же обоснование, что у
 * app/lib/parse-limiter.ts — один контейнер, кросс-инстансная координация не нужна, а лишняя
 * таблица не стоит своей сложности ради счётчика, которому не надо переживать рестарт.
 */

const MIN_INTERVAL_MS = 3000;
const lastCallAt = new Map<string, number>();

export function tooSoon(userId: string): boolean {
  const now = Date.now();
  const last = lastCallAt.get(userId);
  if (last !== undefined && now - last < MIN_INTERVAL_MS) return true;
  lastCallAt.set(userId, now);
  return false;
}
