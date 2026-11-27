'use client';

import { useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import Link from 'next/link';
import { pluralRu } from '../lib/srs';
import { buildMatchRound, MATCH_MIN, matchCapacity, shuffle } from '../lib/training';
import type { MatchPair } from '../lib/training';
import type { SavedWords } from '../lib/types';
import { ArrowBackIcon } from './icons';
import { useMirrorSolution } from './StudentMirror';

type Side = 'en' | 'ru';

interface Round {
  pairs: MatchPair[];
  left: MatchPair[];
  right: MatchPair[];
  startedAt: number;
}

/**
 * Сопоставление: слева слова, справа переводы, каждая колонка перемешана отдельно. Нажать слово,
 * потом его перевод (или наоборот): совпало — пара гаснет, нет — обе подсвечиваются красным и
 * ошибка записывается.
 *
 * В FSRS отсюда не пишется ничего, и это решение, а не недоделка — см. kind: 'game' в
 * training.ts. Выбор пары из десяти — узнавание с подсказкой исключением (последнюю пару знать
 * не нужно вовсе), и засчитывать его как «Помню» значило бы отодвигать слова, которых человек на
 * самом деле не вспоминает.
 *
 * Раунд перемешивается в обработчике «Начать», а не при монтировании: Math.random() в рендере и
 * setState в эффекте монтирования eslint-plugin-react-hooks 7 считает ошибками. Заодно время
 * раунда меряется честно — с нажатия, а не с загрузки страницы. По той же причине красная
 * подсветка ошибки гаснет по animationend, а не по таймеру; при reduced motion анимации нет, и
 * подсветка снимается следующим нажатием.
 *
 * Время раунда берётся из event.timeStamp, а не из Date.now(). pick() вызывается из обработчиков,
 * созданных внутри item(), а item() работает во время рендера, и react-hooks/purity отмечал
 * Date.now() в pick() как нечистый вызов при рендере (это сказал линтер, а не догадка). У start()
 * и pick() одни часы — отсчёт от загрузки страницы, так что разность честная.
 */
export default function MatchGame({ words }: { words: SavedWords }) {
  const [round, setRound] = useState<Round | null>(null);
  const [selected, setSelected] = useState<{ side: Side; word: string } | null>(null);
  const [matched, setMatched] = useState<string[]>([]);
  const [wrong, setWrong] = useState<{ en: string; ru: string } | null>(null);
  const [mistakes, setMistakes] = useState<Record<string, number>>({});
  const [finishedAt, setFinishedAt] = useState<number | null>(null);
  const [status, setStatus] = useState('');

  useMirrorSolution(round ? {
    title: 'Правильные пары',
    lines: round.pairs.map((pair) => (
      (matched.includes(pair.word) ? '✓ ' : '') + (pair.word + ' — ' + pair.ru).slice(0, 998)
    )),
  } : null);

  // Сколько пар наберётся — без случайности и без текущего времени (см. matchCapacity), поэтому
  // можно считать прямо в рендере.
  const capacity = useMemo(() => matchCapacity(words), [words]);

  function start(timeStamp: number) {
    const pairs = buildMatchRound(words, Math.random);
    setRound({
      pairs,
      left: shuffle(pairs, Math.random),
      right: shuffle(pairs, Math.random),
      startedAt: timeStamp,
    });
    setSelected(null);
    setMatched([]);
    setWrong(null);
    setMistakes({});
    setFinishedAt(null);
    setStatus('');
  }

  function pick(side: Side, word: string, timeStamp: number) {
    if (!round || matched.includes(word)) return;
    setWrong(null);

    if (!selected || selected.side === side) {
      // Та же колонка: повторное нажатие снимает выбор, другое слово — переносит его.
      const same = selected !== null && selected.side === side && selected.word === word;
      setSelected(same ? null : { side, word });
      return;
    }

    const en = side === 'en' ? word : selected.word;
    const ru = side === 'ru' ? word : selected.word;
    setSelected(null);

    if (en === ru) {
      const pair = round.pairs.find((p) => p.word === en);
      const next = [...matched, en];
      setMatched(next);
      setStatus(`Верно: ${en} — ${pair?.ru ?? ''}`);
      if (next.length === round.pairs.length) setFinishedAt(timeStamp);
      return;
    }

    // Ошибка — на слово, выбранное первым: к нему человек и искал пару. Второе нажатие — только
    // попытка, и само то слово он мог знать прекрасно.
    const first = selected.word;
    setMistakes((m) => ({ ...m, [first]: (m[first] ?? 0) + 1 }));
    setWrong({ en, ru });
    setStatus('Не пара');
  }

  if (!round) {
    if (capacity < MATCH_MIN) {
      return (
        <main className="toc review-page">
          <h1>Сопоставление</h1>
          <p className="author" style={{ marginTop: '1rem', lineHeight: 1.7 }}>
            Для раунда нужно хотя бы {MATCH_MIN} слова с разными переводами, а сейчас набирается{' '}
            {capacity}. Сохраните ещё слов при чтении — и возвращайтесь.
          </p>
          <BackLink label="Закончить" />
        </main>
      );
    }
    return (
      <main className="toc review-page">
        <h1>Сопоставление</h1>
        <p className="author" style={{ marginTop: '1rem', lineHeight: 1.7 }}>
          Слева слова, справа переводы вперемешку. Нажмите слово, потом его перевод — или наоборот.
          Первыми в раунд попадают слова, которые пора повторить. Расписание повторений это
          упражнение не двигает: это разминка, а не проверка.
        </p>
        <button type="button" className="btn match-start" onClick={(e) => start(e.timeStamp)}>
          Начать — {capacity} {pluralRu(capacity, ['пара', 'пары', 'пар'])}
        </button>
        <BackLink label="Закончить" />
      </main>
    );
  }

  if (finishedAt !== null) {
    const seconds = Math.max(1, Math.round((finishedAt - round.startedAt) / 1000));
    const total = Object.values(mistakes).reduce((sum, n) => sum + n, 0);
    const trouble = round.pairs.filter((p) => mistakes[p.word]);
    return (
      <main className="toc review-page">
        <h1>Раунд пройден</h1>
        <p className="author" style={{ marginTop: '1rem' }}>
          {round.pairs.length} {pluralRu(round.pairs.length, ['пара', 'пары', 'пар'])} за{' '}
          {formatSeconds(seconds)} ·{' '}
          {total === 0
            ? 'без единой ошибки'
            : `${total} ${pluralRu(total, ['ошибка', 'ошибки', 'ошибок'])}`}
        </p>
        {trouble.length > 0 && (
          <div className="match-trouble">
            <p className="author">Путались в этих словах — к ним стоит вернуться:</p>
            <ul>
              {trouble.map((p) => (
                <li key={p.word}>
                  <span className="en" lang="en">
                    {p.word}
                  </span>{' '}
                  — {p.ru}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="match-actions">
          <button type="button" className="btn" onClick={(e) => start(e.timeStamp)}>
            Ещё раунд
          </button>
          <Link href="/words" className="author">
            <ArrowBackIcon />
            Закончить
          </Link>
        </div>
      </main>
    );
  }

  const remaining = round.pairs.length - matched.length;

  function item(side: Side, pair: MatchPair) {
    const isSelected = selected !== null && selected.side === side && selected.word === pair.word;
    const isWrong = wrong !== null && (side === 'en' ? wrong.en : wrong.ru) === pair.word;
    return (
      <li key={pair.word}>
        <button
          type="button"
          className={`match-item ${side}${isWrong ? ' wrong' : ''}`}
          lang={side === 'en' ? 'en' : undefined}
          aria-pressed={isSelected}
          disabled={matched.includes(pair.word)}
          onClick={(e) => pick(side, pair.word, e.timeStamp)}
          onAnimationEnd={() => setWrong(null)}
        >
          {side === 'en' ? pair.word : pair.ru}
        </button>
      </li>
    );
  }

  return (
    <main className="toc review-page">
      <p className="author">Сопоставление · осталось пар: {remaining}</p>
      {/* Число строк родительская сетка сама не знает, а subgrid в колонках требует, чтобы
          дорожки были заданы явно, — отсюда переменная. */}
      <div
        className="match-board"
        style={{ '--match-rows': round.left.length } as CSSProperties}
      >
        <ul className="match-col" aria-label="Слова">
          {round.left.map((p) => item('en', p))}
        </ul>
        <ul className="match-col" aria-label="Переводы">
          {round.right.map((p) => item('ru', p))}
        </ul>
      </div>
      <p className="match-status" aria-live="polite">
        {status}
      </p>
      <BackLink label="Закончить" />
    </main>
  );
}

function BackLink({ label }: { label: string }) {
  return (
    <p style={{ marginTop: '1.5rem' }}>
      <Link href="/words" className="author">
        <ArrowBackIcon />
        {label}
      </Link>
    </p>
  );
}

function formatSeconds(total: number): string {
  if (total < 60) return `${total} с`;
  return `${Math.floor(total / 60)} мин ${String(total % 60).padStart(2, '0')} с`;
}
