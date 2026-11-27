'use client';

import { useState } from 'react';
import Link from 'next/link';
import { removeWord, toggleStar, useSavedWords } from '../lib/vocab';
import { speak } from '../lib/speech';
import { queueFor, TRAINING_MODES } from '../lib/training';
import type { TrainingModeInfo } from '../lib/training';
import type { SavedWord, SavedWords } from '../lib/types';
import TranslationsRefresh from '../components/TranslationsRefresh';
import { CloseIcon, SpeakerIcon, StarIcon } from '../components/icons';

type WordSort = 'date' | 'alpha';

export default function WordsPage() {
  // Список приходит из общего хранилища: удаление слова здесь само перерисует и бейдж в шапке.
  const words = useSavedWords();

  const [sort, setSort] = useState<WordSort>('date');

  if (words === null) return <main className="toc"><p className="author">Загрузка…</p></main>;

  const list: SavedWord[] = Object.values(words)
    .filter((w): w is SavedWord => !!w)
    .sort((a, b) =>
      sort === 'alpha'
        ? a.word.localeCompare(b.word, 'en')
        : b.addedAt.localeCompare(a.addedAt),
    );

  return (
    <main className="toc">
      <h1>Мои слова</h1>

      {list.length === 0 ? (
        <p className="author" style={{ marginTop: '1rem', lineHeight: 1.7 }}>
          Пока нет сохранённых слов. Кликните слово при чтении и нажмите «+ сохранить» в карточке
          снизу.
        </p>
      ) : (
        <>
          <TrainingHub words={words} />
          {/* Строка, а не .range-switch/.seg (те — плашки-таблетки, выбранные под переключатель
              периода в /admin, где вариантов иногда четыре-пять). Тут выбор из двух и на
              каждой странице, поэтому владелец попросил мельче: просто текст, активное слово
              выделено подчёркиванием и цветом, а не отдельным фоном. */}
          <div className="words-tools">
          <p className="sort-line" role="group" aria-label="Сортировка">
            Сортировка:{' '}
            <button
              type="button"
              className={sort === 'date' ? 'sort-opt on' : 'sort-opt'}
              aria-pressed={sort === 'date'}
              onClick={() => setSort('date')}
            >
              по времени
            </button>
            {' · '}
            <button
              type="button"
              className={sort === 'alpha' ? 'sort-opt on' : 'sort-opt'}
              aria-pressed={sort === 'alpha'}
              onClick={() => setSort('alpha')}
            >
              по алфавиту
            </button>
          </p>
          <TranslationsRefresh words={list} />
          </div>
          <ol className="words">
            {list.map((w) => (
              <li key={w.word}>
                <div className="chip">
                  <span className="en">{w.word}</span>
                  <button
                    type="button"
                    className="speak"
                    aria-label="Произнести"
                    onClick={() => speak(w.word)}
                  >
                    <SpeakerIcon />
                  </button>
                  {w.base && <span className="base">← {w.base}</span>}
                  {w.p && <span className="pos">{w.p}</span>}
                  <span className="ru">{w.r.length > 0 ? w.r.join(', ') : 'нет в словаре'}</span>
                </div>
                {/* Звёздочка и крестик — пара действий над словом, поэтому вынесены из .chip
                    в свою группу: у длинного перевода .chip обрезается многоточием (max-width
                    на .chip .ru), а эти две кнопки — постоянные элементы строки и обрезаться
                    не должны. Внутри группы зазор меньше, чем между ней и словом (.word-actions
                    в globals.css): рядом стоящее — одно, отдельное — другое. */}
                <div className="word-actions">
                  <button
                    type="button"
                    className={w.starredAt ? 'star on' : 'star'}
                    aria-label={w.starredAt ? 'Убрать из «Мнемоники»' : 'Добавить в «Мнемонику»'}
                    onClick={() => toggleStar(w.word)}
                  >
                    <StarIcon />
                  </button>
                  {/* Без подписи — только крестик (2026-09-18, просьба владельца). Размер
                      выравнен со звёздочкой в .words .save: у .save собственный кегль, заведённый
                      под подпись, и рядом с соседкой он читался как иконка помельче. */}
                  <button
                    type="button"
                    className="save on"
                    aria-label="Убрать из списка"
                    onClick={() => removeWord(w.word)}
                  >
                    <CloseIcon />
                  </button>
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
    </main>
  );
}

/**
 * Заходы в тренажёр — здесь, а не отдельной вкладкой в шапке (убрана 2026-09-10): повторение
 * это действие над этим самым списком, и своего содержания у раздела не было.
 *
 * Число стоит только у двух режимов: у «Карточек» — сколько пора повторить (расписание двигают
 * только они, см. training.ts), у «Мнемоники» — сколько отмечено звёздочкой. Тренировки с
 * 2026-09-23 берут все слова вперемешку, и число на них было бы просто размером списка —
 * рядом с «к повторению» у карточек оно читалось бы как ещё один долг.
 */
function TrainingHub({ words }: { words: SavedWords }) {
  return (
    <section className="train-modes-wrap">
      <div className="train-modes">
        {TRAINING_MODES.map((mode) => <ModeButton key={mode.id} mode={mode} count={queueFor(mode.id, words).length} />)}
      </div>
    </section>
  );
}

function ModeButton({ mode, count }: { mode: TrainingModeInfo; count: number }) {
  return (
    <Link href={`/words/train/${mode.id}`} className="train-mode">
      <span className="train-mode-head">
        <span className="train-mode-title">{mode.title}</span>
        {(mode.kind === 'review' || mode.id === 'mnemonic') && <span className="train-mode-count">{count}</span>}
      </span>
      <span className="train-mode-hint">{mode.hint}</span>
    </Link>
  );
}
