'use client';

import { useEffect, useSyncExternalStore } from 'react';
import type { SavedWord } from './types';

/**
 * Кэш и фоновая синхронизация. Источник правды — база на сервере, localStorage остаётся
 * кэшем ради мгновенного отклика: список слов виден сразу, не дожидаясь ответа сети.
 *
 * Правки применяются оптимистично и уходят в очередь. Все операции в очереди идемпотентны
 * («поставить такое значение», а не «переключить»), поэтому повтор после обрыва связи
 * ничего не портит. Повторения (FSRS) сюда намеренно не попадают — они не идемпотентны,
 * второй такой же запрос сдвинул бы расписание ещё раз.
 */

const CACHE_PREFIX = 'aiwmc-tutor:cache:';
const OUTBOX_KEY = 'aiwmc-tutor:outbox';
/** Чей кэш сейчас лежит в этом браузере. Намеренно вне CACHE_PREFIX: clearLocalCaches()
    сносит всё с этим префиксом, а метка должна пережить собственную же уборку. */
const ACCOUNT_KEY = 'aiwmc-tutor:account';

export type Op =
  | { kind: 'word:put'; word: SavedWord }
  | { kind: 'word:del'; word: string }
  | { kind: 'grammar:set'; ruleId: string; learned: boolean }
  | { kind: 'position:set'; bookId: string; chapterId: string; y: number; percent: number }
  | { kind: 'cloze:save'; roundId: string; word: string | null; updatedAt: number };

// --- localStorage ------------------------------------------------------------------------

function readLocal<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocal(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* приватный режим или переполнение — переживём, сервер всё равно источник правды */
  }
}

/**
 * Подписка на величины, которые живут в localStorage, а не в хранилищах ниже: длина
 * очереди отправки и список слов, оставшийся от версии без аккаунтов. Через
 * useSyncExternalStore, чтобы не читать localStorage прямо в рендере (на сервере его нет)
 * и не тянуть setState в эффект.
 */
const localListeners = new Set<() => void>();

export function notifyLocal(): void {
  for (const listener of localListeners) listener();
}

function subscribeLocal(listener: () => void): () => void {
  localListeners.add(listener);
  return () => localListeners.delete(listener);
}

export function useLocalValue<T>(read: () => T, serverValue: T): T {
  return useSyncExternalStore(subscribeLocal, read, () => serverValue);
}

/** Вызывается при входе и выходе: чужой кэш не должен пережить смену аккаунта. */
export function clearLocalCaches(): void {
  if (typeof window === 'undefined') return;
  try {
    const doomed = Object.keys(localStorage).filter((k) => k.startsWith(CACHE_PREFIX));
    for (const key of [...doomed, OUTBOX_KEY]) localStorage.removeItem(key);
  } catch {
    /* не критично */
  }
}

/**
 * Сверка «чей это браузер». Вызывается из app/lib/me.ts, как только /api/account назвал
 * вошедшего, и если это другой человек — весь локальный кэш сносится.
 *
 * Зачем: кэш один на браузер, а не на аккаунт. Выход через «Аккаунт» кэш чистит
 * (clearLocalCaches), но сменить аккаунт можно и не выходя: сессия протухла, вошли другим
 * логином, открыли другую ссылку на общем компьютере. Тогда первый кадр рисовался по
 * ответу предыдущего — чужие слова в списке и чужие разделы в меню, из-за чего вход по
 * ссылке выглядел как «я попал в его учётку». Сессия при этом всегда своя: она в куке с
 * подписью, и никакая ссылка чужую не выдаёт — расходился только кэш поверх неё.
 *
 * Заодно выбрасывается очередь неотправленных правок: она бы ушла на сервер от имени
 * НОВОГО аккаунта, то есть чужие слова попали бы человеку в список уже по-настоящему.
 */
export function syncAccount(userId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const known = localStorage.getItem(ACCOUNT_KEY);
    if (known === userId) return;
    clearLocalCaches();
    localStorage.setItem(ACCOUNT_KEY, userId);
  } catch {
    /* приватный режим — кэша всё равно нет */
  }
}

// --- очередь отправки ---------------------------------------------------------------------

function readOutbox(): Op[] {
  const ops = readLocal<Op[]>(OUTBOX_KEY, []);
  return Array.isArray(ops) ? ops : [];
}

export function pendingClozeAnswer(roundId: string, since: number) {
  return readOutbox().findLast(
    (op): op is Extract<Op, { kind: 'cloze:save' }> =>
      op.kind === 'cloze:save' && op.roundId === roundId && op.updatedAt > since
  );
}

/** В очереди хранится последняя позиция для каждой книги и каждого круга тренировки. */
function collapse(ops: Op[]): Op[] {
  const out: Op[] = [];
  for (const op of ops) {
    if (op.kind === 'position:set') {
      const i = out.findIndex((o) => o.kind === 'position:set' && o.bookId === op.bookId);
      if (i >= 0) {
        out[i] = op;
        continue;
      }
    }
    if (op.kind === 'cloze:save') {
      const index = out.findIndex((queued) => queued.kind === 'cloze:save' && queued.roundId === op.roundId);
      if (index !== -1) out.splice(index, 1);
    }
    out.push(op);
  }
  return out;
}

export function enqueue(op: Op): void {
  writeLocal(OUTBOX_KEY, collapse([...readOutbox(), op]));
  notifyLocal();
  void drain();
}

type SendResult = 'ok' | 'retry' | 'drop';

async function send(op: Op): Promise<SendResult> {
  const request = async (): Promise<Response> => {
    switch (op.kind) {
      case 'word:put':
        return fetch('/api/words', {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ word: op.word }),
        });
      case 'word:del':
        return fetch(`/api/words?word=${encodeURIComponent(op.word)}`, { method: 'DELETE' });
      case 'grammar:set':
        return fetch('/api/grammar', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ ruleId: op.ruleId, learned: op.learned }),
        });
      case 'position:set':
        return fetch('/api/positions', {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(op),
        });
      case 'cloze:save':
        return fetch('/api/words/cloze', {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(op),
          keepalive: true,
        });
    }
  };

  let response: Response;
  try {
    response = await request();
  } catch {
    return 'retry'; // сети нет — попробуем позже
  }
  if (response.ok) return 'ok';
  // 401 — сессия истекла, 429 — ограничитель, 5xx — сервер: всё это лечится ожиданием.
  if (response.status === 401 || response.status === 429 || response.status >= 500) return 'retry';
  // 400/403/404 повторять бессмысленно — операция никогда не пройдёт.
  return 'drop';
}

/**
 * Текущая отправка, а не просто флаг «идёт»: тем, кто вызвал drain() во время работы,
 * нужно дождаться её конца, иначе можно прочитать с сервера состояние без ещё не
 * отправленных правок и затереть ими кэш.
 */
let draining: Promise<void> | null = null;

export function drain(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (draining) return draining;
  draining = (async () => {
    let ops = readOutbox();
    while (ops.length > 0) {
      const sent = ops[0];
      const result = await send(sent);
      if (result === 'retry') break;
      // Пока шёл запрос, collapse мог поставить в очередь более свежую позицию.
      ops = readOutbox();
      const sentValue = JSON.stringify(sent);
      const index = ops.findIndex((op) => JSON.stringify(op) === sentValue);
      if (index !== -1) ops.splice(index, 1);
      writeLocal(OUTBOX_KEY, ops);
      notifyLocal();
    }
  })().finally(() => {
    draining = null;
  });
  return draining;
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => void drain());
  // И сразу при загрузке: вкладку могли закрыть с недосланными правками, а нового повода
  // вызвать drain() может не появиться до следующего сохранения слова.
  void drain();
}

/** Сколько правок ждёт отправки — показываем в аккаунте, чтобы «не сохранилось» не было тихим. */
export function pendingCount(): number {
  return readOutbox().length;
}

// --- хранилище с подпиской -----------------------------------------------------------------

export interface Store<T> {
  /** null — ещё не загружено и в кэше пусто; страницы показывают «Загрузка…». */
  get(): T | null;
  set(next: T): void;
  subscribe(listener: () => void): () => void;
  /** Тянет свежее состояние с сервера. Повторные вызовы во время загрузки игнорируются. */
  refresh(): void;
  use(): T | null;
}

/**
 * options.cache = false — не держать состояние в localStorage вовсе. Нужно тому, что
 * описывает не данные, а самого вошедшего: роль (app/lib/me.ts). Кэш общий
 * на браузер, а не на аккаунт, поэтому после смены аккаунта без выхода (сессия протухла,
 * вошли другим провайдером) первый кадр рисовался по чужому ответу — читателю на секунду
 * доставалась вкладка «Мои ученики» от прошлого учителя. Один короткий запрос дешевле
 * этого: раздел, появившийся на сто миллисекунд позже, лучше раздела, которого у человека
 * нет вовсе.
 */
export function createStore<T>(
  name: string,
  load: () => Promise<T | null>,
  options: { cache?: boolean } = {}
): Store<T> {
  const cached = options.cache !== false;
  const cacheKey = `${CACHE_PREFIX}${name}`;
  const listeners = new Set<() => void>();
  let state: T | null = null;
  let hydrated = false;
  let loading = false;

  const emit = (): void => {
    for (const listener of listeners) listener();
  };

  /** Кэш читаем лениво: на сервере localStorage нет, а модуль импортируется и там. */
  const hydrate = (): void => {
    if (hydrated || typeof window === 'undefined') return;
    hydrated = true;
    if (cached) state = readLocal<T | null>(cacheKey, null);
  };

  const store: Store<T> = {
    get() {
      hydrate();
      return state;
    },
    set(next: T) {
      hydrate();
      state = next;
      if (cached) writeLocal(cacheKey, next);
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    refresh() {
      if (loading || typeof window === 'undefined') return;
      loading = true;
      // Сначала дожидаемся отправки накопленных правок. Иначе ответ сервера, ещё не
      // знающий о них, затрёт кэш — сохранённое офлайн слово исчезнет из списка
      // до следующей перезагрузки, хотя на сервере оно уже есть.
      void drain()
        .then(load)
        .then((fresh) => {
          if (fresh !== null) store.set(fresh);
        })
        .catch(() => {
          /* офлайн — остаёмся на кэше */
        })
        .finally(() => {
          loading = false;
        });
    },
    use() {
      const value = useSyncExternalStore(
        store.subscribe,
        () => store.get(),
        // На сервере состояния нет — рендерим «Загрузка…», как и раньше делал useEffect.
        () => null
      );
      // Монтирование компонента — повод сверить кэш с сервером.
      useEffect(() => {
        store.refresh();
      }, []);
      return value;
    },
  };

  return store;
}
