'use client';

import Link from 'next/link';
import type { DashboardStats } from '../lib/stats';
import { BookIcon, CheckIcon, FlameIcon } from './icons';
import { ChartTable, Column, ColumnChart, Meter, StageBar } from './charts';

/**
 * Разметка дашборда, отдельно от загрузки данных — используется дважды (этап 5):
 * на /dashboard для себя (fetch /api/stats) и на /teach/[groupId]/[userId] для ученика
 * глазами учителя (fetch другого роута). Тот же компонент, другой источник данных.
 *
 * Форма выбрана по работе, которую делает число, а не «чтобы был график»:
 * одно ведущее число — крупная цифра, несколько итогов — плитки, доля к пределу —
 * полоса прогресса, изменение во времени — столбики. Разбор графиков в ./charts.tsx.
 */

export function formatDuration(seconds: number): string {
  const totalMinutes = Math.round(seconds / 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m} мин`;
  if (m === 0) return `${h} ч`;
  return `${h} ч ${m} мин`;
}

/** То же самое, но по кускам — крупной цифре нужна единица меньшим кеглем. */
function durationParts(seconds: number): { n: number; u: string }[] {
  const totalMinutes = Math.round(seconds / 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return [{ n: m, u: 'мин' }];
  if (m === 0) return [{ n: h, u: 'ч' }];
  return [
    { n: h, u: 'ч' },
    { n: m, u: 'мин' },
  ];
}

const compact = new Intl.NumberFormat('ru-RU', { notation: 'compact', maximumFractionDigits: 1 });
const plain = new Intl.NumberFormat('ru-RU');

function formatCount(n: number): string {
  return n < 10000 ? plain.format(Math.round(n)) : compact.format(Math.round(n));
}

function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

/**
 * С этого числа книг раздел «Книги» открывается свёрнутым. Порог, а не «всегда свёрнут»:
 * у кого две книги, тому нечего сворачивать, и пустая полоса вместо статистики читается
 * как поломка. Общая библиотека уже даёт три книги каждому новому аккаунту, так что
 * граница стоит выше этого.
 */
const FOLD_BOOKS_FROM = 6;

/** «2026-08-31» → локальная дата. Через new Date(iso) день уезжает при отрицательном UTC. */
function parseDay(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

const dayLong = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' });
const dayShort = new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit' });

function StatTile({ label, value, unit, note }: { label: string; value: string; unit?: string; note?: string }) {
  return (
    <div className="stat-tile">
      <span className="k">{label}</span>
      <p className="v">
        {value}
        {unit ? <em>{unit}</em> : null}
      </p>
      {note ? <span className="n">{note}</span> : null}
    </div>
  );
}

export default function DashboardView({
  stats,
  /** Учителю прямая ссылка на книгу ученика ни к чему — у него нет доступа к чужой книге. */
  linkBooks = true,
}: {
  stats: DashboardStats;
  linkBooks?: boolean;
}) {
  const hero = durationParts(stats.todaySeconds);

  // График по дням: значения сразу в минутах — «круглый» верх сетки должен быть круглым
  // в тех же единицах, что и подписи оси.
  const dayCols: Column[] = stats.last30.map((d, i) => {
    const date = parseDay(d.day);
    const last = stats.last30.length - 1;
    return {
      key: d.day,
      value: d.seconds / 60,
      title: i === last ? 'Сегодня' : dayLong.format(date),
      xLabel: i === 0 || i === 9 || i === 19 || i === last ? dayShort.format(date) : undefined,
      marked: i === last,
    };
  });
  const avgMinutes = stats.last30.length
    ? stats.last30.reduce((s, d) => s + d.seconds, 0) / 60 / stats.last30.length
    : 0;

  // Новые слова — тот же график в том же окне: те же подписи оси, тот же выделенный
  // «сегодня». Шкала целочисленная (штуки, не минуты), поэтому верх сетки не станет дробным.
  const wordCols: Column[] = stats.wordsAdded.map((d, i) => {
    const date = parseDay(d.day);
    const last = stats.wordsAdded.length - 1;
    return {
      key: d.day,
      value: d.count,
      title: i === last ? 'Сегодня' : dayLong.format(date),
      xLabel: i === 0 || i === 9 || i === 19 || i === last ? dayShort.format(date) : undefined,
      marked: i === last,
    };
  });
  const addedTotal = stats.wordsAdded.reduce((s, d) => s + d.count, 0);

  // Тот же приём, что у dayCols/wordCols выше: 30 дней подряд, подписи оси только у первого,
  // десятого, двадцатого и последнего столбика, «сегодня» — последний, а не первый.
  const reviewCols: Column[] = stats.reviewsByDay.map((d, i) => {
    const date = parseDay(d.day);
    const last = stats.reviewsByDay.length - 1;
    return {
      key: d.day,
      value: d.count,
      title: i === last ? 'Сегодня' : dayLong.format(date),
      xLabel: i === 0 || i === 9 || i === 19 || i === last ? dayShort.format(date) : undefined,
      marked: i === last,
    };
  });
  const reviewsTotal = stats.reviewsByDay.reduce((s, d) => s + d.count, 0);

  const newWords = Math.max(0, stats.vocab.total - stats.vocab.learning - stats.vocab.learned);

  // Порядок по прогрессу, от большего к меньшему: список полос читается как «где я ближе
  // всего к концу», а дочитанное стоит сверху. При равном проценте — по названию: иначе
  // все непрочитанные (ровно 0%) сохраняют порядок listBooks, и он меняется от загрузки
  // к загрузке без всякой причины, видимой читателю.
  const books = [...stats.books].sort(
    (a, b) => b.percent - a.percent || a.title.localeCompare(b.title, 'ru'),
  );
  const finishedBooks = books.filter((b) => b.percent >= 0.999).length;

  return (
    <div className="dash">
      <section className="dash-top">
        <div className="stat-hero">
          <span className="k">Сегодня</span>
          <p className="v">
            {hero.map((p) => (
              <span key={p.u}>
                {p.n}
                <em>{p.u}</em>
              </span>
            ))}
          </p>
          <span className="n">
              {stats.streakDays > 0 ? (
                <>
                  <FlameIcon /> {stats.streakDays} {plural(stats.streakDays, 'день', 'дня', 'дней')} подряд
                </>
              ) : (
                'серия дней прервалась — прочтите что-нибудь сегодня'
              )}
          </span>
        </div>

        <div className="stat-grid">
          <StatTile label="За неделю" value={formatDuration(stats.weekSeconds)} note="последние 7 дней" />
          <StatTile
            label="Слов прочитано"
            value={formatCount(stats.wordsToday)}
            note={`всего ${formatCount(stats.wordsAllTime)}`}
          />
          <StatTile label="Всего времени" value={formatDuration(stats.allSeconds)} note="за всё время" />
          <StatTile
            label="Скорость"
            value={stats.wpm ? String(Math.round(stats.wpm)) : '—'}
            unit={stats.wpm ? 'слов/мин' : undefined}
            note={stats.wpm ? 'личная средняя' : 'пока мало данных'}
          />
        </div>
      </section>

      {dayCols.length > 0 ? (
        <figure className="chart-card">
          <figcaption>
            <h2>Чтение по дням</h2>
            <span>минут в день · последние 30 дней · в среднем {Math.round(avgMinutes)} мин</span>
          </figcaption>
          <ColumnChart
            cols={dayCols}
            height={104}
            formatValue={(v) => formatDuration(v * 60)}
            formatTick={(v) => String(Math.round(v))}
          />
          <ChartTable
            head={['День', 'Время чтения']}
            rows={stats.last30.map((d) => ({
              key: d.day,
              label: dayShort.format(parseDay(d.day)),
              value: formatDuration(d.seconds),
            }))}
          />
        </figure>
      ) : null}

      {wordCols.length > 0 ? (
        <figure className="chart-card">
          <figcaption>
            <h2>Новые слова по дням</h2>
            <span>
              сохранено в словарь · последние 30 дней · всего {addedTotal}{' '}
              {plural(addedTotal, 'слово', 'слова', 'слов')}
            </span>
          </figcaption>
          <ColumnChart
            cols={wordCols}
            height={104}
            integer
            formatValue={(v) => `${v} ${plural(v, 'слово', 'слова', 'слов')}`}
            formatTick={(v) => String(v)}
          />
          {/* Таблицы-двойника здесь нет — убрана по просьбе владельца. Значения всё равно
              доступны без мыши: у каждого столбика есть aria-label «14 августа: 12 слов»,
              и он получает фокус с клавиатуры (см. ColumnChart в ./charts.tsx). */}
        </figure>
      ) : null}

      <section className="dash-section">
        {books.length === 0 ? (
          <>
            <h2>Книги</h2>
            <p className="empty">
              <BookIcon /> Пока нет загруженных книг.{' '}
              {linkBooks ? <Link href="/upload">Загрузить первую</Link> : null}
            </p>
          </>
        ) : (
          // <details>, а не своя кнопка со state: раскрытие/сворачивание с клавиатуры и
          // объявление состояния читалке экрана браузер делает сам. Заголовок раздела
          // живёт внутри <summary> — по спецификации там разрешён ровно один заголовок,
          // и так вся строка «Книги · 12 книг, 3 прочитано» становится одним переключателем.
          //
          // Открыт по умолчанию, только пока список короткий (FOLD_BOOKS_FROM): на трёх
          // книгах сворачивать нечего, а на двадцати именно длина списка и мешает.
          <details className="book-fold" open={books.length < FOLD_BOOKS_FROM}>
            <summary>
              <h2>Книги</h2>
              <span className="c">
                {books.length} {plural(books.length, 'книга', 'книги', 'книг')}
                {finishedBooks > 0
                  ? `, ${finishedBooks} ${plural(finishedBooks, 'прочитана', 'прочитано', 'прочитано')}`
                  : ''}
              </span>
            </summary>
            <ul className="book-progress-list">
              {books.map((b) => {
                const pct = b.percent * 100;
                const done = b.percent >= 0.999;
                return (
                  <li key={b.bookId}>
                    <div className="r-head">
                      <span className="t">
                        {linkBooks ? <Link href={`/books/${b.bookId}`}>{b.title}</Link> : b.title}
                      </span>
                      <span className="v">{pct >= 1 || pct === 0 ? Math.round(pct) : pct.toFixed(1)}%</span>
                    </div>
                    <Meter percent={b.percent} label={`${b.title}: прочитано ${Math.round(pct)}%`} />
                    <span className="n">
                      {done ? (
                        <>
                          <CheckIcon /> прочитано
                        </>
                      ) : b.remainingMinutes !== null ? (
                        `осталось ≈ ${formatDuration(b.remainingMinutes * 60)}`
                      ) : (
                        'осталось — узнаем, когда появится скорость чтения'
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </details>
        )}
      </section>

      <section className="dash-section">
        <h2>Словарь</h2>

        {stats.vocab.total === 0 ? (
          <p className="empty">Пока нет сохранённых слов — нажмите на слово в книге, чтобы добавить.</p>
        ) : (
          <>
            <div className="stat-grid two">
              <StatTile
                label="Слов сохранено"
                value={formatCount(stats.vocab.total)}
                note={`${stats.vocab.learned} уже выучено`}
              />
              <div className="stat-tile">
                <span className="k">Точность повторений</span>
                <p className="v">
                  {stats.vocab.accuracy !== null ? (
                    <span>
                      {Math.round(stats.vocab.accuracy * 100)}
                      <em>%</em>
                    </span>
                  ) : (
                    <span>—</span>
                  )}
                </p>
                {stats.vocab.accuracy !== null ? (
                  <Meter
                    percent={stats.vocab.accuracy}
                    label={`Точность повторений ${Math.round(stats.vocab.accuracy * 100)}%`}
                  />
                ) : (
                  <span className="n">ещё не было повторений</span>
                )}
              </div>
            </div>

            <figure className="chart-card">
              <figcaption>
                <h3>Этапы изучения</h3>
                <span>
                  {stats.vocab.total} {plural(stats.vocab.total, 'слово', 'слова', 'слов')} в списке
                </span>
              </figcaption>
              <StageBar
                stages={[
                  { key: 'new', label: 'Новые', value: newWords },
                  { key: 'learning', label: 'На изучении', value: stats.vocab.learning },
                  { key: 'learned', label: 'Выучено', value: stats.vocab.learned },
                ]}
              />
            </figure>

            <figure className="chart-card">
              <figcaption>
                <h3>Повторения по дням</h3>
                <span>
                  повторений в день · последние 30 дней · всего {reviewsTotal}{' '}
                  {plural(reviewsTotal, 'повторение', 'повторения', 'повторений')}
                </span>
              </figcaption>
              <ColumnChart
                cols={reviewCols}
                height={72}
                integer
                formatValue={(v) => `${v} ${plural(v, 'повторение', 'повторения', 'повторений')}`}
                formatTick={(v) => String(v)}
              />
              <ChartTable
                head={['День', 'Повторений']}
                rows={stats.reviewsByDay.map((d) => ({
                  key: d.day,
                  label: dayShort.format(parseDay(d.day)),
                  value: String(d.count),
                }))}
              />
            </figure>
          </>
        )}
      </section>
    </div>
  );
}
