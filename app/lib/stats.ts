import { randomBytes } from 'node:crypto';
import { all, one, run, tx } from './db';
import { getBook, listBooks } from './books';

/**
 * Статистика чтения (этап 3). Источник — heartbeat из Reader.tsx: сколько секунд человек
 * был активен и на сколько процентов сдвинулась прокрутка с прошлого heartbeat. Слова
 * считаются как прирост процента × число слов в главе, а не как точный подсчёт токенов —
 * этого достаточно для оценки скорости, а не для биллинга.
 */

/** Обрезка на сервере, а не доверие клиенту: забытая вкладка не «читает» всю ночь. */
const MAX_EVENT_SECONDS = 60;

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function recordHeartbeat(
  userId: string,
  bookId: string,
  chapterId: string,
  seconds: number,
  deltaPercent: number
): void {
  const capped = Math.max(0, Math.min(MAX_EVENT_SECONDS, Math.round(seconds)));
  if (capped <= 0) return;

  const book = getBook(userId, bookId);
  const chapter = book?.chapters.find((c) => c.id === chapterId);
  const clampedDelta = Math.max(0, Math.min(1, deltaPercent));
  const wordsEst = chapter ? clampedDelta * chapter.words : 0;

  const now = new Date();
  const day = isoDay(now);
  tx(() => {
    run(
      `INSERT INTO reading_events (id, user_id, book_id, chapter_id, at, seconds, words_est)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      randomBytes(16).toString('hex'),
      userId,
      bookId,
      chapterId,
      now.toISOString(),
      capped,
      wordsEst
    );
    run(
      `INSERT INTO daily_stats (user_id, day, seconds, words) VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, day) DO UPDATE SET
         seconds = seconds + excluded.seconds,
         words = words + excluded.words`,
      userId,
      day,
      capped,
      wordsEst
    );
  });
}

export interface DashboardStats {
  todaySeconds: number;
  weekSeconds: number;
  allSeconds: number;
  /** Дней подряд с чтением, до сегодня (или до вчера, если сегодня ещё не читали). */
  streakDays: number;
  /** Последние 30 дней — для графика по дням на дашборде. */
  last30: { day: string; seconds: number }[];
  /**
   * Сколько новых слов добавлено в словарь в каждый из последних 30 дней — второй график
   * по дням, в том же окне и по тем же ключам, что и last30. Считается по
   * saved_words.added_at, а не отдельным счётчиком: удалённое слово пропадает и из истории,
   * то есть график всегда сходится со списком в /words, а не показывает «сколько раз я
   * когда-то нажимал плюс».
   */
  wordsAdded: { day: string; count: number }[];
  wordsToday: number;
  wordsAllTime: number;
  /** Личная скорость чтения, слов/мин; null — пока данных недостаточно. */
  wpm: number | null;
  vocab: { total: number; learning: number; learned: number; accuracy: number | null };
  /**
   * Сколько раз оценена карточка в каждый из последних 30 дней — по review_logs.reviewed_at,
   * тем же ключом дня (UTC, первые 10 символов ISO-строки), что и last30/wordsAdded, иначе три
   * графика по дням разъехались бы на день у всех, кроме нулевого часового пояса. Одно слово,
   * оценённое дважды за день (например, «Забыл» и его возврат в том же сеансе), считается
   * дважды: график про число самих повторов, а не про то, сколько разных слов было тронуто.
   */
  reviewsByDay: { day: string; count: number }[];
  books: { bookId: string; title: string; percent: number; remainingMinutes: number | null }[];

}

export function getDashboard(userId: string): DashboardStats {
  const today = new Date();
  const todayKey = isoDay(today);

  const byDay = new Map<string, { seconds: number; words: number }>();
  for (const row of all('SELECT day, seconds, words FROM daily_stats WHERE user_id = ?', userId)) {
    byDay.set(String(row.day), { seconds: Number(row.seconds), words: Number(row.words) });
  }

  const todaySeconds = byDay.get(todayKey)?.seconds ?? 0;
  const wordsToday = byDay.get(todayKey)?.words ?? 0;

  let allSeconds = 0;
  let wordsAllTime = 0;
  for (const v of byDay.values()) {
    allSeconds += v.seconds;
    wordsAllTime += v.words;
  }

  let weekSeconds = 0;
  for (let i = 0; i < 7; i++) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    weekSeconds += byDay.get(isoDay(d))?.seconds ?? 0;
  }

  let streakDays = 0;
  {
    const cursor = new Date(today);
    if (!byDay.has(todayKey)) cursor.setDate(cursor.getDate() - 1);
    while ((byDay.get(isoDay(cursor))?.seconds ?? 0) > 0) {
      streakDays += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
  }

  // added_at — ISO-строка в UTC (Reader.tsx пишет new Date().toISOString()), первые 10
  // символов — тот же ключ дня, что и daily_stats.day: обе даты считаются по UTC, иначе
  // два графика по дням разъехались бы на день у всех, кроме нулевого часового пояса.
  const addedByDay = new Map<string, number>();
  for (const row of all(
    `SELECT substr(added_at, 1, 10) AS day, COUNT(*) AS n
     FROM saved_words WHERE user_id = ? GROUP BY day`,
    userId
  )) {
    addedByDay.set(String(row.day), Number(row.n));
  }

  // Тот же приём, что у addedByDay чуть выше: одна сгруппированная выборка, а не 30 запросов
  // по одному на день.
  const reviewsByDayMap = new Map<string, number>();
  for (const row of all(
    `SELECT substr(reviewed_at, 1, 10) AS day, COUNT(*) AS n
     FROM (SELECT reviewed_at FROM review_logs WHERE user_id = ?
           UNION ALL SELECT practiced_at FROM practice_logs WHERE user_id = ?)
     GROUP BY day`,
    userId,
    userId
  )) {
    reviewsByDayMap.set(String(row.day), Number(row.n));
  }

  const last30: { day: string; seconds: number }[] = [];
  const wordsAdded: { day: string; count: number }[] = [];
  const reviewsByDay: { day: string; count: number }[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const key = isoDay(d);
    last30.push({ day: key, seconds: byDay.get(key)?.seconds ?? 0 });
    wordsAdded.push({ day: key, count: addedByDay.get(key) ?? 0 });
    reviewsByDay.push({ day: key, count: reviewsByDayMap.get(key) ?? 0 });
  }

  const wpm = allSeconds > 0 && wordsAllTime > 0 ? wordsAllTime / (allSeconds / 60) : null;

  const vocabRow = one(
    `SELECT
       COUNT(*) AS total,
       SUM(CASE WHEN state IN (1, 3) THEN 1 ELSE 0 END) AS learning,
       SUM(CASE WHEN state = 2 THEN 1 ELSE 0 END) AS learned
     FROM saved_words WHERE user_id = ?`,
    userId
  );
  const vocab = {
    total: Number(vocabRow?.total ?? 0),
    learning: Number(vocabRow?.learning ?? 0),
    learned: Number(vocabRow?.learned ?? 0),
    accuracy: null as number | null,
  };

  const accRow = one(
    `SELECT COUNT(*) AS total, SUM(CASE WHEN rating >= 3 THEN 1 ELSE 0 END) AS correct
     FROM review_logs WHERE user_id = ?`,
    userId
  );
  const reviewsTotal = Number(accRow?.total ?? 0);
  vocab.accuracy = reviewsTotal > 0 ? Number(accRow?.correct ?? 0) / reviewsTotal : null;

  const positions = new Map<string, number>();
  for (const row of all('SELECT book_id, percent FROM positions WHERE user_id = ?', userId)) {
    positions.set(String(row.book_id), Number(row.percent));
  }
  const books = listBooks(userId).map((b) => {
    const percent = positions.get(b.id) ?? 0;
    const remainingWords = Math.max(0, b.words * (1 - percent));
    return {
      bookId: b.id,
      title: b.title,
      percent,
      remainingMinutes: wpm ? remainingWords / wpm : null,
    };
  });

  return {
    todaySeconds,
    weekSeconds,
    allSeconds,
    streakDays,
    last30,
    wordsAdded,
    wordsToday,
    wordsAllTime,
    wpm,
    vocab,
    reviewsByDay,
    books,
  };
}

/** Последняя активность — для таблицы учеников учителя (этап 5). Дата, не только день. */
export function lastActiveAt(userId: string): string | null {
  const row = one('SELECT MAX(at) AS at FROM reading_events WHERE user_id = ?', userId);
  return row?.at ? String(row.at) : null;
}

/** Сколько раз всего оценивал карточки — для той же таблицы. */
export function reviewsCount(userId: string): number {
  const row = one('SELECT COUNT(*) AS n FROM review_logs WHERE user_id = ?', userId);
  return Number(row?.n ?? 0);
}
