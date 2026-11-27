'use client';

import { createStore, drain, enqueue } from './sync';

/**
 * Позиции чтения. Раньше в localStorage лежал один ключ aiwmc-tutor:pos на всю библиотеку,
 * поэтому открытая вторая книга затирала позицию первой. Теперь ключ — книга, и позиция
 * едет за человеком между устройствами.
 */

export interface Position {
  bookId: string;
  chapterId: string;
  y: number;
  percent: number;
  updatedAt: string;
}

export type Positions = Record<string, Position>;

/** На сервер пишем не чаще, чем раз в столько миллисекунд, — прокрутка событий не жалеет. */
const SERVER_INTERVAL = 3000;

const store = createStore<Positions>('positions', async () => {
  const response = await fetch('/api/positions');
  if (!response.ok) return null;
  const data = (await response.json()) as { positions?: Positions };
  return data.positions ?? {};
});

export function usePositions(): Positions | null {
  return store.use();
}

export function readPositions(): Positions {
  return store.get() ?? {};
}

let pending: Omit<Position, 'updatedAt'> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

function flush(): void {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (!pending) return;
  enqueue({ kind: 'position:set', ...pending });
  pending = null;
}

/** Локально — сразу, на сервер — с задержкой: за одну прокрутку это десятки вызовов. */
export function savePosition(bookId: string, chapterId: string, y: number, percent: number): void {
  const positions = { ...readPositions() };
  positions[bookId] = {
    bookId,
    chapterId,
    y,
    percent,
    updatedAt: new Date().toISOString(),
  };
  store.set(positions);

  pending = { bookId, chapterId, y, percent };
  if (!timer) timer = setTimeout(flush, SERVER_INTERVAL);
}

/** Дослать позицию немедленно — на закрытии вкладки и уходе со страницы чтения. */
export function flushPosition(): void {
  flush();
  void drain();
}

export function positionFor(positions: Positions | null, bookId: string): Position | null {
  return positions?.[bookId] ?? null;
}
