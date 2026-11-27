'use client';

import { normWord } from './data';
import { createStore, enqueue, notifyLocal } from './sync';
import { gradeCard, isDue, newCard } from './srs';
import type { Grade } from './srs';
import type { SavedWord, SavedWords } from './types';

/**
 * Сохранённые слова. Источник правды — таблица saved_words на сервере; localStorage
 * остаётся кэшем, чтобы список появлялся мгновенно и переживал офлайн (см. app/lib/sync.ts).
 */

/** Ключ, под которым слова лежали до появления аккаунтов, — нужен для переноса на /account. */
const LEGACY_KEY = 'book-read:words';

const store = createStore<SavedWords>('words', async () => {
  const response = await fetch('/api/words');
  if (!response.ok) return null;
  const data = (await response.json()) as { words?: SavedWords };
  return data.words ?? {};
});

/** Для компонентов: null, пока ничего не загружено, — страницы показывают «Загрузка…». */
export function useSavedWords(): SavedWords | null {
  return store.use();
}

export function readSavedWords(): SavedWords {
  return store.get() ?? {};
}

export function refreshSavedWords(): void {
  store.refresh();
}

/**
 * Написание, под которым слово ложится в список. С 2026-09-16 — всегда строчными, по просьбе
 * владельца.
 *
 * До этого сохранялась форма ровно как в тексте, и у этого была своя причина: «London» не должен
 * возвращаться как «london». Но цену платило каждое слово, которому случилось открывать
 * предложение: «Suddenly», «He», «Then» приходили в список с заглавной, хотя заглавная в них —
 * про место в предложении, а не про слово. Таких слов на порядок больше, чем имён собственных,
 * и владелец выбрал правило без исключений: предсказуемое написание всего списка важнее
 * правильного написания меньшинства.
 *
 * Регистр — единственное, что здесь меняется: типографский апостроф из книги остаётся как есть
 * (don’t), и именно этим display по-прежнему отличается от ключа, который его выпрямляет.
 */
function displayForm(word: string): string {
  return word.toLowerCase();
}

export function saveWord(entry: Omit<SavedWord, 'srs'>): SavedWords {
  const words = { ...readSavedWords() };
  const key = normWord(entry.word);
  const prev = words[key];
  // при повторном сохранении того же слова (напр. встретилось в другой книге) не сбрасываем
  // уже накопленный прогресс повторений — и всё, что придумал ИИ: предложение для пропуска и
  // мнемонику. На сервере они остаются (upsertSavedWord их не трогает), и локальная копия не
  // должна их терять
  const word: SavedWord = {
    ...entry,
    word: displayForm(entry.word),
    srs: prev?.srs ?? newCard(),
    example: prev?.example,
    exampleHint: prev?.exampleHint,
    mnemonic: prev?.mnemonic,
    mnemonicNone: prev?.mnemonicNone,
    mnemonicVote: prev?.mnemonicVote,
    starredAt: prev?.starredAt,
    // Перевод, обновлённый ИИ, сервер при повторном сохранении не перезаписывает
    // (progress.ts::upsertSavedWord) — локальная копия тоже не должна откатываться к словарю.
    ...(prev?.aiTranslated ? { r: prev.r, p: prev.p, aiTranslated: true as const } : {}),
  };
  words[key] = word;
  store.set(words);
  enqueue({ kind: 'word:put', word });
  return words;
}

/**
 * Звёздочка для режима «Мнемоника» — переключатель, а не только «добавить»: список настолько
 * же под управлением человека, насколько и пополняется им. Идёт тем же word:put, что обычное
 * сохранение слова: пометка — не составленное ИИ, третья сторона её не пишет, так что достаточно
 * клиентского merge (как у base/pos), отдельная защита от перезаписи, как у mnemonic/example, не
 * нужна.
 */
export function toggleStar(word: string): SavedWords {
  const words = { ...readSavedWords() };
  const key = normWord(word);
  const prev = words[key];
  if (!prev) return words;
  const updated: SavedWord = { ...prev, starredAt: prev.starredAt ? undefined : new Date().toISOString() };
  words[key] = updated;
  store.set(words);
  enqueue({ kind: 'word:put', word: updated });
  return words;
}

/**
 * Предложения, составленные сервером для режима с пропуском (/api/words/examples), — в
 * локальную копию списка. В очередь на отправку не идут: сервер их уже записал сам.
 */
export function applyExamples(examples: Record<string, { example: string; exampleHint: string }>): void {
  const words = { ...readSavedWords() };
  let changed = false;
  for (const [key, value] of Object.entries(examples)) {
    const entry = words[key];
    if (!entry || (entry.example === value.example && entry.exampleHint === value.exampleHint)) continue;
    words[key] = { ...entry, example: value.example, exampleHint: value.exampleHint };
    changed = true;
  }
  if (changed) store.set(words);
}

/**
 * Мнемоническая подсказка, придуманная сервером (/api/words/mnemonic), — в локальную копию
 * списка. Как и applyExamples, в очередь на отправку не идёт: сервер её уже записал, а повтор
 * той же строки обратно ничего бы не добавил.
 *
 * С 2026-09-22 вместе с подсказкой приходит всё её состояние («созвучия нет», голос), и
 * локальная копия заменяет эти поля разом, а не сливает.
 */
export interface MnemonicState {
  mnemonic: string | null;
  none: boolean;
  vote: 1 | -1 | null;
}

export function applyMnemonic(key: string, state: MnemonicState): void {
  const words = readSavedWords();
  const entry = words[key];
  if (!entry) return;
  store.set({
    ...words,
    [key]: {
      ...entry,
      mnemonic: state.mnemonic ?? undefined,
      mnemonicNone: state.none ? true : undefined,
      mnemonicVote: state.vote ?? undefined,
    },
  });
}

/**
 * «Актуализировать переводы» (/api/words/translations) — в локальную копию, пачкой. Сервер уже
 * записал, в очередь не идёт. Переводы и часть речи приходят от сервера, а не собираются здесь.
 */
export function applyTranslations(updated: Record<string, { r: string[]; p: string; to?: string }>): void {
  const words = readSavedWords();
  const next = { ...words };
  for (const [key, value] of Object.entries(updated)) {
    const entry = words[key];
    if (!entry) continue;
    const fresh = { r: value.r, p: value.p, aiTranslated: true as const };
    // Сервер привёл слово к начальной форме — переносим под новый ключ (см. translations-refresh.ts).
    if (value.to && value.to !== key) {
      delete next[key];
      const existing = next[value.to];
      next[value.to] = existing ? { ...existing, ...fresh } : { ...entry, ...fresh, word: value.to, base: undefined };
      continue;
    }
    next[key] = { ...entry, ...fresh };
  }
  store.set(next);
}

/** Вернуть слово, только что убранное из тренажёра, целиком — с расписанием и подсказками. */
export function restoreWord(word: SavedWord): SavedWords {
  const words = { ...readSavedWords(), [normWord(word.word)]: word };
  store.set(words);
  enqueue({ kind: 'word:put', word });
  return words;
}

export function removeWord(word: string): SavedWords {
  const words = { ...readSavedWords() };
  const key = normWord(word);
  delete words[key];
  store.set(words);
  enqueue({ kind: 'word:del', word: key });
  return words;
}

/**
 * Дописать уже сохранённому слову предложение, в котором оно встретилось, — контекст для
 * режима с пропуском (app/lib/training.ts). Зовётся из читалки при каждом клике по слову.
 *
 * Нужно это ровно для слов, сохранённых до появления режима: у них контекста нет и взять
 * его задним числом негде, а без него режим с пропуском у человека с готовым списком слов
 * был бы пуст. Так он наполняется сам, по ходу чтения.
 *
 * Тихо выходит, если слово не сохранено или предложение уже есть: запись ровно одна на
 * слово за всю его жизнь, и расписание повторений при этом не трогается.
 */
export function attachSentence(word: string, sentence: string): void {
  const words = readSavedWords();
  const key = normWord(word);
  const entry = words[key];
  if (!entry || entry.sentence) return;
  const updated: SavedWord = { ...entry, sentence };
  store.set({ ...words, [key]: updated });
  enqueue({ kind: 'word:put', word: updated });
}

/**
 * Слово пройдено в тренировке без оценки («Выбор перевода», «На слух», «Пропуск»): расписание
 * не двигается, отметка идёт только в график «Повторения по дням». Потеря офлайн — не беда.
 */
export function logPractice(word: string, mode: string): void {
  void fetch('/api/words/practice', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ word: normWord(word), mode }),
  }).catch(() => {});
}

/**
 * Оценка в тренажёре. Локально считаем сразу, чтобы кнопка отвечала мгновенно, и тут же
 * отправляем на сервер — там оценка пересчитывается заново и одной транзакцией ложится
 * в review_logs. В офлайн-очередь это не попадает: повтор сдвинул бы расписание дважды.
 */
export function reviewWord(word: string, rating: Grade): SavedWords {
  const words = { ...readSavedWords() };
  const key = normWord(word);
  const entry = words[key];
  if (!entry) return words;
  words[key] = { ...entry, srs: gradeCard(entry.srs, rating) };
  store.set(words);

  void fetch('/api/words/review', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ word: key, rating }),
  })
    .then(async (response) => {
      if (!response.ok) return;
      const data = (await response.json()) as { srs?: SavedWord['srs'] };
      if (!data.srs) return;
      // Серверное расписание — источник правды: заменяем им локальную догадку.
      const current = { ...readSavedWords() };
      const target = current[key];
      if (target) {
        current[key] = { ...target, srs: data.srs };
        store.set(current);
      }
    })
    .catch(() => {
      /* офлайн — на сервере повторение не зачтётся, локальное расписание разъедется до
         следующей загрузки списка; сознательный размен ради простоты */
    });

  return words;
}

export function dueFrom(words: SavedWords, now: Date = new Date()): SavedWord[] {
  return Object.values(words)
    .filter((w): w is SavedWord => !!w && isDue(w.srs, now))
    .sort((a, b) => new Date(a.srs.due).getTime() - new Date(b.srs.due).getTime());
}

/**
 * Список из localStorage, накопленный до появления аккаунтов. Слова без карточки FSRS
 * (сохранённые ещё до перехода на повторения) достраиваем на лету — иначе сервер их отвергнет.
 */
export function readLegacyWords(): SavedWords {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    const words: SavedWords = raw ? JSON.parse(raw) : {};
    for (const word of Object.values(words)) {
      if (word && !word.srs) word.srs = newCard();
    }
    return words;
  } catch {
    return {};
  }
}

export function countLegacyWords(): number {
  return Object.keys(readLegacyWords()).length;
}

export function forgetLegacyWords(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(LEGACY_KEY);
    notifyLocal();
  } catch {
    /* не критично */
  }
}
