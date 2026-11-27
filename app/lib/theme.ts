'use client';

import { useEffect, useSyncExternalStore } from 'react';

/**
 * Светлая/тёмная тема — личное предпочтение экрана, как и размер текста в reading-prefs.ts:
 * живёт только в localStorage этого браузера, без синхронизации с сервером. По умолчанию
 * ('system') тема идёт за prefers-color-scheme (globals.css); явный выбор пишет data-theme
 * на <html> и переопределяет системную в обе стороны — см. комментарий у :root[data-theme]
 * в globals.css.
 */

export type Theme = 'light' | 'dark' | 'system';

const KEY = 'aiwmc-tutor:theme';

function read(): Theme {
  try {
    const raw = localStorage.getItem(KEY);
    return raw === 'light' || raw === 'dark' ? raw : 'system';
  } catch {
    return 'system';
  }
}

function apply(theme: Theme): void {
  if (theme === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}

// localStorage не шлёт событие 'storage' в той же вкладке, где было записано —
// оповещаем подписчиков useSyncExternalStore сами, чтобы вкладка перерисовалась сразу.
const listeners = new Set<() => void>();

function write(theme: Theme): void {
  try {
    if (theme === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {
    /* приватный режим — не критично, просто не запомнится между сессиями */
  }
  apply(theme);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, read, () => 'system' as Theme);

  // Сам возврат хука ничего не применяет к DOM — applyTheme здесь нужен и на маунте (страница
  // могла отрендериться без data-theme, ещё не зная о сохранённом выборе), и на каждой
  // странице, где смонтирован ReadingSettings, а не только там, где его поменяли.
  useEffect(() => {
    apply(theme);
  }, [theme]);

  return { theme, setTheme: write };
}
