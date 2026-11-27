/** Кэш разборов предложений (по точному тексту) — чтобы не платить за один и тот же запрос дважды. */
const KEY = 'aiwmc-tutor:cache:sentence-analysis';

function readCache(): Record<string, string> {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function getCachedAnalysis(sentence: string): string | undefined {
  return readCache()[sentence];
}

export function setCachedAnalysis(sentence: string, analysis: string): void {
  const cache = readCache();
  cache[sentence] = analysis;
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    /* не критично — просто не закэшируется между сессиями */
  }
}
