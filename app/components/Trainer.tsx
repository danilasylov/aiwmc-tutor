'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { applyMnemonic, removeWord, restoreWord, reviewWord, toggleStar, useSavedWords } from '../lib/vocab';
import type { MnemonicState } from '../lib/vocab';
import { normWord } from '../lib/data';
import { pluralRu, previewIntervals, Rating } from '../lib/srs';
import { prefetchWordAudio, speak } from '../lib/speech';
import { useRole } from '../lib/me';
import { modeInfo, newQueueSeed, queueFor, type TrainingMode } from '../lib/training';
import type { Grade } from '../lib/srs';
import type { SavedWord } from '../lib/types';
import MatchGame from './MatchGame';
import ClozeTrainer from './ClozeTrainer';
import { useMirrorSolution } from './StudentMirror';
import { ArrowBackIcon, CheckIcon, PlusIcon, ReissueIcon, SpeakerIcon, StarIcon, ThumbDownIcon, ThumbUpIcon } from './icons';

const GRADES: { value: Grade; label: string }[] = [
  { value: Rating.Again, label: 'Забыл' },
  { value: Rating.Hard, label: 'Трудно' },
  { value: Rating.Good, label: 'Помню' },
  { value: Rating.Easy, label: 'Легко' },
];

/** Задержка перед повтором запроса после ответа «слишком часто». */
const RATE_RETRY_MS = 3500;

export default function Trainer({ mode }: { mode: TrainingMode }) {
  const words = useSavedWords();
  if (mode === 'cloze') return <ClozeTrainer />;
  if (mode === 'match') {
    return words ? <MatchGame words={words} /> : <main className="toc"><p>Загрузка…</p></main>;
  }
  return <TrainingSession key={mode} mode={mode} />;
}

function TrainingSession({ mode }: { mode: 'cards' | 'mnemonic' }) {
  const info = modeInfo(mode);
  const words = useSavedWords();
  const [seen, setSeen] = useState(0);
  const [flipped, setFlipped] = useState(false);
  // Пройденное за заход — для тренировок, которые в расписание не пишут (kind: 'practice').
  const [done, setDone] = useState<string[]>([]);
  // Оценённые карточки возвращаются после непройденных; последняя оценка — в конце.
  const [reviewed, setReviewed] = useState<string[]>([]);
  // Перемешивание очереди тренировки — одно на заход (queueFor в training.ts).
  const [seed] = useState(() => newQueueSeed());
  const practice = mode === 'mnemonic';

  const [unstarred, setUnstarred] = useState<string[]>([]);

  const queue = useMemo(() => {
    if (words === null) return null;
    let q = queueFor(mode, words, undefined, seed, reviewed);
    // Только что погашенные звёзды queueFor уже не отдаёт (он строит список ровно по
    // starredAt) — возвращаем их на прежнее место в начале очереди, пока не сработал
    // фильтр по done ниже. Слово из words, а не из q: оно там уже гарантированно есть,
    // потому что unstarred пополняется только словом, которое только что было current.
    if (mode === 'mnemonic' && unstarred.length) {
      const kept = unstarred
        .map((key) => words[key])
        .filter((w): w is SavedWord => !!w && !q.some((x) => x.word === w.word));
      q = [...kept, ...q];
    }
    if (practice) q = q.filter((w) => !done.includes(w.word));
    return q;
  }, [
    words,
    mode,
    seed,
    practice,
    done,
    reviewed,
    unstarred,
  ]);

  // Сколько слов в списке вообще: нужно только чтобы различить «слов ещё нет» и «слова есть,
  // но этот режим такие не берёт».
  const wordTotal = useMemo(() => (words === null ? 0 : Object.keys(words).length), [words]);

  // Слово, убранное крестиком с карточки, из очереди выпадает сразу (его нет в words), поэтому
  // держим его снимок и показываем, пока не перешли дальше: повторный клик возвращает слово
  // в список целиком, с прогрессом и подсказками, — как галочка в книге.
  const [removed, setRemoved] = useState<SavedWord | null>(null);
  const current = removed ?? queue?.[0] ?? null;
  const toggleRemoved = () => {
    if (removed) {
      restoreWord(removed);
      setRemoved(null);
    } else if (current) {
      setRemoved(current);
      removeWord(current.word);
    }
  };
  useMirrorSolution(current ? {
    title: mode === 'cards' ? 'Обе стороны карточки' : 'Слово и ассоциация',
    lines: [
      current.word,
      current.r.length ? current.r.join(', ').slice(0, 1000) : 'Перевода в словаре нет',
      ...(mode === 'mnemonic' && current.mnemonic ? [current.mnemonic.slice(0, 1000)] : []),
    ],
  } : null);
  const intervals = current ? previewIntervals(current.srs) : null;

  // Оценка в FSRS — только из «Карточек» (kind: 'review' в training.ts).
  // Сеттеры в зависимостях не лишние: с зерном перемешивания из useState React Compiler выводит
  // их как зависимости, и без них отказывается оптимизировать весь компонент.
  const grade = useCallback(
    (rating: Grade) => {
      if (!current) return;
      setReviewed((prev) => [...prev.filter((word) => word !== current.word), current.word]);
      reviewWord(current.word, rating);
      setRemoved(null);
      setSeen((n) => n + 1);
      setFlipped(false);
    },
    [current, setSeen, setFlipped, setRemoved, setReviewed]
  );

  /**
   * Дальше в тренировке: слово вычёркивается из захода, в расписание не пишется ничего — ни
   * верный ответ, ни ошибка (решение владельца 2026-09-23: повторять слово или нет, решают
   * только карточки). Ошибка в выборе перевода раньше уходила как «Забыл», в антонимах — тоже,
   * хотя незнание антонима о знании самого слова не говорит.
   */
  const next = useCallback(() => {
    if (!current) return;
    setDone((d) => [...d, current.word]);
    setRemoved(null);
    setSeen((n) => n + 1);
    setFlipped(false);
  }, [current, setDone, setSeen, setFlipped, setRemoved]);

  // Записи ближайших слов тянем заранее. Особенно это нужно режиму «на слух»: нажатие на
  // динамик — первое действие человека с новой карточкой, и ждать в этот момент, пока сервер
  // сходит на Викисклад, не годится. Три слова вперёд, а не одно: к моменту, когда карточка
  // сменится, следующая уже готова.
  useEffect(() => {
    if (!queue) return;
    for (const item of queue.slice(0, 3)) prefetchWordAudio(item.word);
  }, [queue]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!current || e.metaKey || e.ctrlKey || e.altKey) return;
      if (!flipped) {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          setFlipped(true);
        }
        return;
      }
      // Оценки есть только у «Карточек». В тренировках («Мнемоника», «На слух») цифры не значат
      // ничего, а пробел и Enter делают то же, что единственная кнопка под карточкой. Без этой
      // ветки клавиатура ставила бы оценку там, где её нет на экране, — расписание двигалось
      // бы молча, мимо того, что человек видит.
      if (practice) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          next();
        }
        return;
      }
      if (e.key === '1') grade(Rating.Again);
      else if (e.key === '2') grade(Rating.Hard);
      else if (e.key === '3' || e.key === 'Enter' || e.key === ' ') grade(Rating.Good);
      else if (e.key === '4') grade(Rating.Easy);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [practice, flipped, current, grade, next]);

  if (words === null || queue === null) {
    return (
      <main className="toc">
        <p className="author">Загрузка…</p>
      </main>
    );
  }

  if (!current) {
    return (
      <main className="toc review-page">
        <h1>{info.title}</h1>
        <p className="author" style={{ marginTop: '1rem', lineHeight: 1.7 }}>
          {seen > 0
            ? `Готово — ${seen} ${pluralRu(seen, ['слово', 'слова', 'слов'])} за этот раз.`
            : emptyText(wordTotal, mode)}
        </p>
        <p style={{ marginTop: '1.5rem' }}>
          <Link href="/words" className="author">
            <ArrowBackIcon />
            Закончить
          </Link>
        </p>
      </main>
    );
  }

  return (
    <main className="toc review-page">
      <p className="author">
        {info.title} · осталось: {queue.length}
      </p>

      <div
        className="review-card"
        onClick={() => !flipped && setFlipped(true)}
        role="button"
        tabIndex={0}
      >
        {/* Звёздочка — в углу карточки, а не в строке слова (перенесено туда же, 2026-09-18,
            по просьбе владельца) — .card-star одна на всё .review-card, а не в WordRow:
            сетка строки слова осталась такой же, как у остальных режимов.

            В «Мнемонике» (2026-09-22) та же кнопка, а не отдельная: слово сюда и попало
            потому, что помечено, так что звёздочка горит с самого начала, и «потушить» её —
            снять ту же самую пометку, которой держится очередь. Разница с «Карточками» —
            не в кнопке, а в том, что происходит после клика: там снятие пометки ничего не
            рушит (очередь «Карточек» не от неё зависит), а здесь слово тут же выпало бы из
            queueFor('mnemonic', …) и карточка мгновенно сменилась бы под пальцем. unstarred
            ниже держит её на экране искусственно до тех пор, пока не нажали «Следующее
            слово» . */}
        <button
          type="button"
          className={current.starredAt ? 'card-star star on' : 'card-star star'}
          aria-label={current.starredAt ? 'Убрать из «Мнемоники»' : 'Добавить в «Мнемонику»'}
          onClick={(e) => {
            e.stopPropagation();
            toggleStar(current.word);
            if (mode === 'mnemonic') setUnstarred((list) => [...list, current.word]);
          }}
        >
          <StarIcon />
        </button>
        <RemoveButton word={current} removed={removed !== null} onToggle={toggleRemoved} />
        <Face word={current} flipped={flipped} />
        {!flipped && <p className="review-hint">Нажмите, чтобы увидеть ответ (Space)</p>}
        {/* Подсказка живёт внутри карточки, а не под ней: карточка — то самое место, где
            текст и показывается. key сбрасывает состояние подсказки на каждом новом слове. */}
        {mode === 'mnemonic' && flipped && <Mnemonic key={current.word} word={current} />}
      </div>

      {/* Четыре оценки — только у «Карточек» (kind: 'review'): это единственный режим, который
          двигает расписание. «На слух» до 2026-09-23 получал те же кнопки; теперь после ответа
          у него «Следующее слово», как у «Мнемоники». */}
      {flipped && intervals && !practice && (
        <div className="review-actions">
          {GRADES.map((g) => (
            <button
              key={g.value}
              type="button"
              className={`grade grade-${g.value}`}
              onClick={() => grade(g.value)}
            >
              <span className="grade-label">{g.label}</span>
              <span className="grade-interval">{intervals[g.value]}</span>
            </button>
          ))}
        </div>
      )}

      {mode === 'mnemonic' && (
        <div className="type-result">
          <button type="button" className="btn" onClick={next}>
            Следующее слово
          </button>
        </div>
      )}

      <p style={{ marginTop: '2rem' }}>
        <Link href="/words" className="author">
          <ArrowBackIcon />
          Закончить
        </Link>
      </p>
    </main>
  );
}

/**
 * Крестик «убрать из списка» в левом углу карточки, зеркально звёздочке (2026-09-30, просьба
 * владельца): неактуальное слово убирается прямо с карточки, не ища его в «Моих словах». Та же
 * операция, что крестик там; очередь пересчитается и покажет следующее слово.
 */
function RemoveButton({ word, removed, onToggle }: { word: SavedWord; removed: boolean; onToggle: () => void }) {
  // Как кнопка сохранения в книге: галочка — слово в списке; нажатие убирает его, кнопка гаснет
  // и показывает плюс, повторное нажатие возвращает слово обратно.
  return (
    <button
      type="button"
      className={removed ? 'card-remove save' : 'card-remove save on'}
      aria-label={removed ? `Вернуть «${word.word}» в список` : 'Убрать из списка'}
      title={removed ? 'Вернуть в список' : 'Убрать из списка'}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
    >
      {removed ? <PlusIcon /> : <CheckIcon />}
    </button>
  );
}

/** Звёздочка «в Мнемонику» в правом углу карточки — та же, что у «Карточек». */
function Mnemonic({ word }: { word: SavedWord }) {
  const isOwner = useRole() === 'admin';
  const [error, setError] = useState<string | null>(null);
  // Перезапуск через счётчик, а не повторный вызов той же функции из себя самой: тот же приём,
  // что у предложений-упражнений выше (attempt + RATE_RETRY_MS в самом Trainer).
  const [attempt, setAttempt] = useState(0);
  // Строго один заход к модели на попытку: key={word} в родителе пересоздаёт компонент на
  // каждое новое слово, а в dev-режиме эффект вызывается дважды подряд.
  const asked = useRef(-1);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  // Черновик перегенерации — только у владельца: пока он не принят, у всех прежняя подсказка.
  const [draft, setDraft] = useState<{ mnemonic: string | null; none: boolean } | null>(null);
  const [voting, setVoting] = useState(false);
  const key = normWord(word.word);
  // «Созвучия нет» — тоже готовый ответ: просить подсказку снова на каждом открытии не нужно.
  const ready = word.mnemonic != null || !!word.mnemonicNone;

  useEffect(() => () => {
    if (retryTimer.current) clearTimeout(retryTimer.current);
  }, []);

  useEffect(() => {
    if (ready || asked.current === attempt) return;
    asked.current = attempt;
    void (async () => {
      setError(null);
      try {
        const response = await fetch('/api/words/mnemonic', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ word: key }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          if (data.code === 'rate') {
            retryTimer.current = setTimeout(() => setAttempt((n) => n + 1), RATE_RETRY_MS);
            return;
          }
          setError(data.error ?? 'Не получилось придумать подсказку');
          return;
        }
        // В общий список слов: подсказка уже записана на сервере, и на следующем заходе она
        // придёт вместе со словом — локальную копию только приводим в соответствие.
        applyMnemonic(key, mnemonicState(data));
      } catch {
        setError('Нет связи с сервером — подсказку придумывает ИИ на сервере');
      }
    })();
  }, [ready, key, attempt]);

  /** Действие владельца над общей подсказкой — тот же роут, что у словаря мнемоники. */
  async function ownerAction(action: 'regenerate' | 'accept' | 'reject') {
    const response = await fetch('/api/admin/mnemonics', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ word: key, action }),
    });
    const data = await response.json().catch(() => ({}));
    return { response, data };
  }

  /**
   * Другая подсказка — черновиком (только владелец). «Слишком часто» переспрашиваем сами, как и
   * при составлении: значок появляется, едва подсказка готова, и нажать на него раньше, чем
   * истекут три секунды ограничителя, проще простого.
   */
  async function refresh() {
    if (refreshing) return;
    setRefreshing(true);
    setRefreshError(null);
    try {
      for (let tries = 0; ; tries++) {
        const { response, data } = await ownerAction('regenerate');
        if (response.ok && data.entry?.draft) {
          setDraft({ mnemonic: data.entry.draft.mnemonic ?? null, none: !!data.entry.draft.none });
          return;
        }
        if (data.code === 'rate' && tries < 2) {
          await new Promise((resolve) => setTimeout(resolve, RATE_RETRY_MS));
          continue;
        }
        setRefreshError(data.error ?? 'Не получилось придумать другую подсказку');
        return;
      }
    } catch {
      setRefreshError('Нет связи с сервером — подсказку придумывает ИИ на сервере');
    } finally {
      setRefreshing(false);
    }
  }

  async function decide(action: 'accept' | 'reject') {
    setRefreshError(null);
    try {
      const { response, data } = await ownerAction(action);
      if (!response.ok) {
        setRefreshError(data.error ?? 'Не получилось сохранить');
        return;
      }
      setDraft(null);
      if (action === 'accept') {
        // Новая версия — прежний голос к ней не относится.
        applyMnemonic(key, {
          mnemonic: data.entry?.mnemonic ?? null,
          none: !!data.entry?.none,
          vote: null,
        });
      }
    } catch {
      setRefreshError('Нет связи с сервером');
    }
  }

  /** Лайк/дизлайк; повторное нажатие на уже выбранный снимает голос. */
  async function vote(value: 1 | -1) {
    if (voting) return;
    setVoting(true);
    try {
      const response = await fetch('/api/words/mnemonic/vote', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ word: key, vote: word.mnemonicVote === value ? 0 : value }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok) applyMnemonic(key, mnemonicState(data));
    } catch {
      // голос — не то, ради чего стоит показывать ошибку: кнопка просто не изменилась
    } finally {
      setVoting(false);
    }
  }

  return (
    // Клавиши с кнопок внутри не должны доходить до обработчика тренажёра на window: там пробел
    // и Enter значат «Следующее слово», и нажатие на значок с клавиатуры листало бы карточку.
    <div className="mnemonic-block" onKeyDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
      <div className="mnemonic">
        <div className="mnemonic-head">
          <span className="mnemonic-label">Как запомнить</span>
          {/* Только значок: две стрелки в кружке, без рамки. Название — в aria-label и title,
              иначе у кнопки не было бы имени вовсе (иконки aria-hidden, см. icons.tsx). */}
          {ready && isOwner && (
            <button
              type="button"
              className="mnemonic-refresh"
              disabled={refreshing}
              aria-label="Другая подсказка"
              title="Другая подсказка"
              onClick={() => void refresh()}
            >
              <ReissueIcon />
            </button>
          )}
        </div>
        <p className={`mnemonic-text${word.mnemonicNone ? ' none' : ''}${refreshing ? ' pending' : ''}`}>
          {word.mnemonic ??
            (word.mnemonicNone
              ? 'Явных ассоциаций у этого слова нет — созвучие получилось бы натяжкой.'
              : error ?? 'Придумываю…')}
        </p>
        {word.mnemonic && !isOwner && (
          <div className="mnemonic-votes">
            <button
              type="button"
              className={`mnemonic-vote${word.mnemonicVote === 1 ? ' on' : ''}`}
              disabled={voting}
              aria-pressed={word.mnemonicVote === 1}
              aria-label="Подсказка помогает"
              title="Подсказка помогает"
              onClick={() => void vote(1)}
            >
              <ThumbUpIcon />
            </button>
            <button
              type="button"
              className={`mnemonic-vote down${word.mnemonicVote === -1 ? ' on' : ''}`}
              disabled={voting}
              aria-pressed={word.mnemonicVote === -1}
              aria-label="Подсказка неудачная"
              title="Подсказка неудачная"
              onClick={() => void vote(-1)}
            >
              <ThumbDownIcon />
            </button>
          </div>
        )}
        {draft && (
          <div className="mnemonic-draft">
            <span className="mnemonic-label">Новый вариант</span>
            <p className={`mnemonic-text${draft.none ? ' none' : ''}`}>
              {draft.mnemonic ?? 'Явных ассоциаций нет.'}
            </p>
            <div className="mnemonic-draft-actions">
              <button type="button" className="btn" onClick={() => void decide('accept')}>
                Принять
              </button>
              <button type="button" className="btn ghost" onClick={() => void decide('reject')}>
                Оставить старую
              </button>
            </div>
          </div>
        )}
        {refreshError && <p className="mnemonic-note error">{refreshError}</p>}
        {error && (
          <button type="button" className="mnemonic-retry" onClick={() => setAttempt((n) => n + 1)}>
            Попробовать ещё раз
          </button>
        )}
      </div>
    </div>
  );
}

/** Ответ /api/words/mnemonic → состояние для локальной копии. Данные по сети — проверяем форму. */
function mnemonicState(data: Record<string, unknown>): MnemonicState {
  return {
    mnemonic: typeof data.mnemonic === 'string' ? data.mnemonic : null,
    none: data.none === true,
    vote: data.vote === 1 ? 1 : data.vote === -1 ? -1 : null,
  };
}

/** Лицевая и обратная сторона карточки — для «карточек» и «Мнемоники». У пропуска, выбора
    перевода и «на слух» ответ не открывается кликом, у каждого своя карточка ниже. */
function Face({ word, flipped }: { word: SavedWord; flipped: boolean }) {
  return (
    <>
      <WordRow word={word} />
      {flipped && <Meaning word={word} />}
    </>
  );
}

/**
 * Слово и кнопка «произнести». Отдельным компонентом, потому что строка эта одна и та же в
 * четырёх карточках, а её вёрстка (см. .review-word-row в globals.css) — сетка из трёх
 * колонок ровно затем, чтобы слово стояло по центру карточки НЕСМОТРЯ на кнопку сбоку.
 *
 * text — чем подменить написание (у «на слух» до ответа это многоточие). Звёздочка сюда не
 * входит (до 2026-09-18 сидела здесь, зеркально «Произнести») — теперь это .card-star в углу
 * самой .review-card, см. основной рендер: строка слова у всех режимов с ней устроена одинаково.
 */
function WordRow({ word, text }: { word: SavedWord; text?: string }) {
  return (
    <div className="review-word-row">
      <span className="review-word">{text ?? word.word}</span>
      <button
        type="button"
        className="speak"
        aria-label="Произнести"
        onClick={(e) => {
          e.stopPropagation();
          speak(word.word);
        }}
      >
        <SpeakerIcon />
      </button>
    </div>
  );
}

/** Начальная форма, часть речи и переводы. Центруется по той же оси, что и слово над ним. */
function Meaning({ word }: { word: SavedWord }) {
  return (
    <div className="review-answer">
      {word.base && <span className="base">← {word.base}</span>}
      {word.p && <span className="pos">{word.p}</span>}
      <span className="ru">{word.r.length > 0 ? word.r.join(', ') : 'нет в словаре'}</span>
    </div>
  );
}

function emptyText(wordTotal: number, mode: 'cards' | 'mnemonic'): string {
  if (mode === 'mnemonic') {
    return 'Пока нет ни одной звёздочки. Отметьте слово в «Карточках» или в списке «Мои слова».';
  }
  if (wordTotal === 0) return 'Пока нет слов. Сохраняйте их при чтении — они появятся здесь.';
  return 'На сегодня всё — слова появятся здесь снова по расписанию.';
}
