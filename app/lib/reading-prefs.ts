'use client';

import { useSyncExternalStore } from 'react';

/**
 * Размер текста при чтении — личное предпочтение экрана, не данные аккаунта: живёт только
 * в localStorage этого браузера, без синхронизации с сервером (как и клиентский кэш
 * разбора предложений в app/lib/analysis.ts). Светлая/тёмная тема — тем же способом,
 * но отдельным ключом, см. app/lib/theme.ts.
 */

const MIN_SIZE = 0.95;
const MAX_SIZE = 1.7;
const SIZE_STEP = 0.08;
const DEFAULT_SIZE = 1.22;
const KEY = 'aiwmc-tutor:reading-size';

function read(): number {
  try {
    const raw = localStorage.getItem(KEY);
    const n = raw ? Number(raw) : NaN;
    return Number.isFinite(n) && n >= MIN_SIZE && n <= MAX_SIZE ? n : DEFAULT_SIZE;
  } catch {
    return DEFAULT_SIZE;
  }
}

// localStorage не шлёт событие 'storage' в той же вкладке, где было записано —
// оповещаем подписчиков useSyncExternalStore сами, чтобы вкладка перерисовалась сразу.
const listeners = new Set<() => void>();

function write(size: number): void {
  try {
    localStorage.setItem(KEY, String(size));
  } catch {
    /* приватный режим — не критично, просто не запомнится между сессиями */
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useReadingSize() {
  const size = useSyncExternalStore(subscribe, read, () => DEFAULT_SIZE);

  return {
    size,
    grow: () => write(Math.min(MAX_SIZE, Math.round((size + SIZE_STEP) * 100) / 100)),
    shrink: () => write(Math.max(MIN_SIZE, Math.round((size - SIZE_STEP) * 100) / 100)),
    canGrow: size < MAX_SIZE,
    canShrink: size > MIN_SIZE,
  };
}
