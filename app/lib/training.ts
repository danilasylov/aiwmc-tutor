import { isDue } from './srs';
import { dueFrom } from './vocab';
import { clozeSegments } from './cloze';
import type { ClozeSegment } from './cloze';
import type { SavedWord, SavedWords } from './types';

export type TrainingMode = 'cards' | 'cloze' | 'mnemonic' | 'match';
export type { ClozeSegment };

export interface TrainingModeInfo {
  id: TrainingMode;
  kind: 'review' | 'practice' | 'game';
  title: string;
  hint: string;
  skipNote?: string;
}

export const TRAINING_MODES: TrainingModeInfo[] = [
  { id: 'cards', kind: 'review', title: 'Карточки', hint: 'Сначала слово, потом перевод. Ваша оценка задаёт расписание.' },
  { id: 'cloze', kind: 'practice', title: 'Пропуск в предложении', hint: 'Впишите пропущенное слово в английском предложении.', skipNote: 'Для упражнения нужны слова с переводом или контекстом из книги.' },
  { id: 'mnemonic', kind: 'practice', title: 'Мнемоника', hint: 'Запоминайте слова со звёздочкой с помощью ассоциаций.' },
  { id: 'match', kind: 'game', title: 'Сопоставление', hint: 'Соедините английские слова с их переводами.' },
];

export function isTrainingMode(value: string): value is TrainingMode {
  return TRAINING_MODES.some((m) => m.id === value);
}

export function modeInfo(id: TrainingMode): TrainingModeInfo {
  // Несуществующий id сюда не доходит: страница режима зовёт isTrainingMode и отдаёт 404.
  return TRAINING_MODES.find((m) => m.id === id) as TrainingModeInfo;
}

/**
 * Очередь режима. У «Карточек» — просроченные (dueFrom, он же за бейджем в шапке). У тренировок
 * — все подходящие слова в случайном порядке: seed задаёт перемешивание на заход (Trainer берёт
 * его один раз при открытии), порядок от него зависит только через хэш, поэтому не прыгает,
 * когда список слов меняется посреди захода.
 */
/**
 * Зерно перемешивания на заход тренировки — Trainer берёт его ленивым инициализатором useState,
 * то есть один раз при открытии. Живёт здесь, а не в компоненте: Math.random в теле того же
 * файла React Compiler считает нечистым рендером и отказывается оптимизировать весь тренажёр.
 */
export function newQueueSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}

export function queueFor(
  mode: TrainingMode,
  words: SavedWords,
  now: Date = new Date(),
  seed = 0,
  reviewed: readonly string[] = []
): SavedWord[] {
  if (mode === 'match') return [];
  // Порядок во всех режимах случайный, свой на каждый заход (2026-09-30, просьба владельца):
  // и «Карточки» (раньше — по сроку повторения), и «Мнемоника» (раньше — последние помеченные
  // первыми). Перемешивание по seed, а не Math.random() — очередь пересчитывается на каждом
  // рендере, и порядок не должен прыгать внутри одного захода.
  const all = Object.values(words).filter((w): w is SavedWord => !!w);
  let pool = all;
  if (mode === 'cards') pool = dueFrom(words, now);
  if (mode === 'mnemonic') pool = all.filter((w) => !!w.starredAt);
  // Готовое предложение для очереди не нужно — тренажёр попросит его, когда слово до неё
  // дойдёт. Нужно, чтобы ИИ было из чего понять значение: перевод из словаря или фраза из книги.
  if (mode === 'cloze') pool = all.filter((w) => w.r.length > 0 || !!w.sentence);
  const rank = new Map(pool.map((w) => [w.word, seededRandom(`queue:${seed}:${w.word}`)()]));
  // Вернувшиеся после короткого интервала карточки идут за ещё не пройденными за этот
  // заход. Повторная оценка переносит слово в конец reviewed, поэтому трудное слово
  // не обгоняет остальные при каждом возвращении. В тренировках порядок прежний.
  const reviewedRank = new Map(mode === 'cards' ? reviewed.map((word, i) => [word, i]) : []);
  return pool.sort((a, b) => {
    const aReview = reviewedRank.get(a.word);
    const bReview = reviewedRank.get(b.word);
    if (aReview !== undefined || bReview !== undefined) {
      if (aReview === undefined) return -1;
      if (bReview === undefined) return 1;
      return aReview - bReview;
    }
    return rank.get(a.word)! - rank.get(b.word)!;
  });
}

// --- пропуск в предложении ---------------------------------------------------------------

/**
 * Предложение-упражнение, разобранное на «текст — пропуск — текст», или null, пока его нет.
 * Строится только из составленного ИИ предложения (example), фраза из книги сюда не идёт.
 */
export function clozeOf(word: SavedWord): ClozeSegment[] | null {
  return word.example ? clozeSegments(word.example, word.word) : null;
}

// --- проверка написанного ответа --------------------------------------------------------
//
// Раньше это общий раздел для двух режимов («ввод по памяти» и cloze); первый убран
// 2026-09-10, но сравнение ответа ему не принадлежало — оно и осталось здесь, cloze им
// и пользуется.

/**
 * Подготовка ответа к сравнению. Регистр, лишние пробелы и знаки вокруг слова ошибкой не
 * считаются — проверяется знание слова, а не аккуратность набора. Апострофы приводятся к
 * одному виду: типографский из книги и обычный с клавиатуры — одно и то же слово.
 */
export function normalizeAnswer(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‘’ʼ`]/g, "'")
    .replace(/[^a-z' -]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Начальная форма тоже принимается: «walk» на карточке «walked» — знание, а не промах. */
export function isAnswerCorrect(word: SavedWord, input: string): boolean {
  const given = normalizeAnswer(input);
  if (!given) return false;
  return [word.word, word.base]
    .filter((v): v is string => !!v)
    .map(normalizeAnswer)
    .includes(given);
}

// --- сопоставление -----------------------------------------------------------------------

/** Пар в раунде. */
export const MATCH_SIZE = 10;

/**
 * Меньше — уже не упражнение: из трёх пар третью угадывать не нужно вовсе, так что знание
 * проверялось бы разве что на двух.
 */
export const MATCH_MIN = 4;

export interface MatchPair {
  /** Слово как сохранено — оно же ключ пары: в списке слова уникальны. */
  word: string;
  /** Подпись в правой колонке: первые два перевода, длинный список в кнопку не влезает. */
  ru: string;
}

/**
 * Раунд сопоставления: сначала слова, которые пора повторить, потом остальные, каждая группа
 * перемешана. random передаётся снаружи, чтобы функция оставалась чистой и проверяемой, а
 * случайность жила в обработчике нажатия, а не в рендере.
 */
export function buildMatchRound(
  words: SavedWords,
  random: () => number,
  now: Date = new Date()
): MatchPair[] {
  const pool = withTranslation(words);
  const due = shuffle(pool.filter((w) => isDue(w.srs, now)), random);
  const rest = shuffle(pool.filter((w) => !isDue(w.srs, now)), random);
  return pickPairs([...due, ...rest]);
}

/**
 * Сколько пар наберётся — для экрана перед раундом. Без случайности и без текущего времени,
 * чтобы считать прямо в рендере: порядок тут не важен, важен размер.
 */
export function matchCapacity(words: SavedWords): number {
  return pickPairs(withTranslation(words).sort((a, b) => a.word.localeCompare(b.word))).length;
}

function withTranslation(words: SavedWords): SavedWord[] {
  return Object.values(words).filter((w): w is SavedWord => !!w && w.r.some((t) => t.trim()));
}

/**
 * Слова, у которых переводы пересекаются, в один раунд не попадают: иначе «big», соединённое с
 * «большой» от «large», засчиталось бы ошибкой, будучи верным. Сравниваются все переводы, а не
 * только два показанных: совпадение в третьем варианте путает так же.
 */
function pickPairs(ordered: SavedWord[]): MatchPair[] {
  const taken = new Set<string>();
  const pairs: MatchPair[] = [];
  for (const w of ordered) {
    if (pairs.length === MATCH_SIZE) break;
    const variants = w.r.map((t) => t.trim().toLowerCase()).filter(Boolean);
    if (variants.some((t) => taken.has(t))) continue;
    for (const t of variants) taken.add(t);
    pairs.push({ word: w.word, ru: w.r.map((t) => t.trim()).filter(Boolean).slice(0, 2).join(', ') });
  }
  return pairs;
}

function seededRandom(seed: string): () => number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
  }
  let state = hash >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
