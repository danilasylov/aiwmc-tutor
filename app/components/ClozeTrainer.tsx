'use client';

import { useMirrorSolution } from './StudentMirror';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Ref } from 'react';
import { EXAMPLES_BATCH } from '../lib/cloze';
import type { ClozeSegment } from '../lib/cloze';
import { prefetchWordAudio, speak } from '../lib/speech';
import { pluralRu } from '../lib/srs';
import { drain, enqueue, pendingClozeAnswer } from '../lib/sync';
import { clozeOf, isAnswerCorrect, modeInfo } from '../lib/training';
import type { SavedWord, SavedWords } from '../lib/types';
import { applyExamples, logPractice, useSavedWords } from '../lib/vocab';
import { ArrowBackIcon, ArrowNextIcon, SpeakerIcon } from './icons';

interface Round {
  id: string;
  order: string[];
  lastWord: string | null;
  updatedAt: number;
}

const info = modeInfo('cloze');
const RATE_RETRY_MS = 3500;

export default function ClozeTrainer() {
  const words = useSavedWords();
  const [round, setRound] = useState<Round | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void drain().then(async () => {
      if (controller.signal.aborted) return;
      const response = await fetch('/api/words/cloze', { method: 'POST', signal: controller.signal });
      if (!response.ok) throw new Error('Не удалось открыть тренировку');
      const saved = await response.json() as Round;
      const pending = pendingClozeAnswer(saved.id, saved.updatedAt);
      if (pending) {
        saved.updatedAt = pending.updatedAt;
        if (pending.word && saved.order.includes(pending.word)) saved.lastWord = pending.word;
      }
      if (!controller.signal.aborted) setRound(saved);
    }).catch(() => {
      if (!controller.signal.aborted) setLoadError(true);
    });
    return () => controller.abort();
  }, [loadAttempt]);

  if (loadError) {
    return (
      <main className="toc review-page">
        <h1>{info.title}</h1>
        <p className="review-hint">Не удалось загрузить прогресс тренировки.</p>
        <button
          type="button"
          className="btn"
          style={{ marginTop: '1rem' }}
          onClick={() => {
            setLoadError(false);
            setLoadAttempt((n) => n + 1);
          }}
        >
          Попробовать ещё раз
        </button>
        <FinishLink />
      </main>
    );
  }

  if (!round || !words) {
    return <main className="toc"><p className="author">Загрузка…</p></main>;
  }

  return <ClozeRound key={round.id} round={round} words={words} />;
}

function ClozeRound({ round, words }: { round: Round; words: SavedWords }) {
  const [position, setPosition] = useState(() => Math.max(0, round.order.indexOf(round.lastWord ?? '')));
  const [seen, setSeen] = useState(0);
  const [noExample, setNoExample] = useState<string[]>([]);
  const [exampleError, setExampleError] = useState<{ word: string; text: string; quota: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const requested = useRef(new Set<string>());
  const lastUpdate = useRef(round.updatedAt);

  const queue = useMemo(() => {
    const failed = new Set(noExample);
    return round.order.flatMap((key, index) => {
      const word = words[key];
      if (!word) return [];
      const segments = clozeOf(word);
      if (!segments && failed.has(key)) return [];
      return [{ key, index, word, segments }];
    });
  }, [round.order, words, noExample]);
  const index = queue.findIndex((item) => item.index >= position);
  const current = queue[index];
  const previous = queue[index - 1];
  const error = current && exampleError?.word === current.key ? exampleError : null;

  useEffect(() => {
    if (!current || current.segments || error || requested.current.has(current.key)) return;
    const batch = queue.slice(index)
      .filter((item) => !item.segments && !requested.current.has(item.key))
      .slice(0, EXAMPLES_BATCH)
      .map((item) => item.key);
    for (const key of batch) requested.current.add(key);
    void requestExamples(batch).then((outcome) => {
      if (outcome.ok) {
        for (const key of batch) requested.current.delete(key);
        applyExamples(outcome.examples);
        if (outcome.failed.length > 0) setNoExample((prev) => [...prev, ...outcome.failed]);
        return;
      }
      if (outcome.code === 'rate') {
        setTimeout(() => {
          for (const key of batch) requested.current.delete(key);
          setAttempt((n) => n + 1);
        }, RATE_RETRY_MS);
        return;
      }
      for (const key of batch) requested.current.delete(key);
      setExampleError({ word: current.key, text: outcome.error, quota: outcome.code === 'quota' });
    });
  }, [current, index, queue, error, attempt]);

  useEffect(() => {
    if (index === -1) return;
    for (const item of queue.slice(index, index + 3)) prefetchWordAudio(item.word.word);
  }, [index, queue]);

  function save(word: string | null) {
    const updatedAt = Math.max(Date.now(), lastUpdate.current + 1);
    lastUpdate.current = updatedAt;
    enqueue({ kind: 'cloze:save', roundId: round.id, word, updatedAt });
  }

  function goBack() {
    if (!previous) return;
    setPosition(previous.index);
  }

  function goForward() {
    const next = queue[index + 1];
    setPosition(next?.index ?? round.order.length);
    if (!next) save(null);
  }

  async function flushProgress(finishRound = false) {
    if (finishRound) save(null);
    if (!pendingClozeAnswer(round.id, round.updatedAt)) return;
    await Promise.race([drain(), new Promise<void>((resolve) => setTimeout(resolve, 1500))]);
  }

  if (!current) {
    const empty = Object.keys(words).length === 0
      ? 'Пока нет слов. Сохраняйте их при чтении — они появятся здесь.'
      : info.skipNote;
    return (
      <main className="toc review-page">
        <h1>{info.title}</h1>
        <p className="author" style={{ marginTop: '1rem', lineHeight: 1.7 }}>
          {seen > 0 ? `Готово — ${seen} ${pluralRu(seen, ['слово', 'слова', 'слов'])} за этот раз.`
            : noExample.length > 0 ? 'На этот раз подходящих предложений больше нет.' : empty}
        </p>
        {noExample.length > 0 && (
          <p className="author" style={{ marginTop: '0.75rem', lineHeight: 1.7 }}>
            Для {noExample.length} {pluralRu(noExample.length, ['слова', 'слов', 'слов'])} не удалось
            составить предложение.
          </p>
        )}
        <FinishLink beforeLeave={() => flushProgress(seen > 0 && position < round.order.length)} />
      </main>
    );
  }

  return (
    <main className="toc review-page">
      <p className="author">{info.title} · осталось: {queue.length - index}</p>
      {current.segments ? (
        <ClozeCard
          key={current.key}
          word={current.word}
          segments={current.segments}
          canGoBack={!!previous}
          onBack={goBack}
          onCheck={() => {
            save(current.key);
            logPractice(current.word.word, 'cloze');
            setSeen((count) => count + 1);
          }}
          onNext={goForward}
        />
      ) : (
        <div className="review-card static">
          <p className="review-hint" role="status">{error?.text ?? 'Составляю предложения…'}</p>
          {error?.quota ? (
            <p className="review-hint">
              <Link href="/words/train/cards">Обычные карточки</Link> работают без ИИ.
            </p>
          ) : error && (
            <button
              type="button"
              className="btn"
              style={{ marginTop: '1rem' }}
              onClick={() => setExampleError(null)}
            >
              Попробовать ещё раз
            </button>
          )}
          <div className="type-form">
            <ClozeControls canGoBack={!!previous} onBack={goBack} forwardDisabled />
          </div>
        </div>
      )}
      <FinishLink beforeLeave={() => flushProgress()} />
    </main>
  );
}

function FinishLink({ beforeLeave }: { beforeLeave?: () => Promise<void> }) {
  const router = useRouter();
  return (
    <p style={{ marginTop: '2rem' }}>
      <Link
        href="/words"
        className="author"
        onNavigate={beforeLeave && ((event) => {
          event.preventDefault();
          const path = window.location.pathname;
          void beforeLeave().finally(() => {
            if (window.location.pathname === path) router.push('/words');
          });
        })}
      >
        <ArrowBackIcon />Закончить
      </Link>
    </p>
  );
}

function ClozeCard({
  word, segments, canGoBack, onBack, onCheck, onNext,
}: {
  word: SavedWord;
  segments: ClozeSegment[];
  canGoBack: boolean;
  onBack: () => void;
  onCheck: () => void;
  onNext: () => void;
}) {
  const [typed, setTyped] = useState('');
  const [verdict, setVerdict] = useState<'right' | 'wrong' | null>(null);
  useMirrorSolution({
    title: 'Правильный ответ',
    gaps: segments.slice(0, 32).map((part) => ({ text: part.text.slice(0, 1000), gap: part.gap })),
    lines: [word.word],
    typed: typed.slice(0, 256),
  });
  const inputRef = useRef<HTMLInputElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const hint = word.exampleHint || (word.r.length > 0 ? word.r.join(', ') : 'нет в словаре');

  useEffect(() => {
    if (verdict) nextRef.current?.focus();
    else inputRef.current?.focus();
  }, [verdict]);

  const controls = (
    <ClozeControls
      canGoBack={canGoBack}
      onBack={onBack}
      forwardLabel={verdict ? 'Следующее задание' : 'Проверить ответ'}
      forwardRef={nextRef}
    />
  );

  return (
    <form
      className="review-card static"
      onSubmit={(event) => {
        event.preventDefault();
        if (verdict) {
          onNext();
          return;
        }
        setVerdict(isAnswerCorrect(word, typed) ? 'right' : 'wrong');
        onCheck();
      }}
    >
      <p className="cloze">
        {segments.map((segment, index) => {
          if (!segment.gap) return <span key={index}>{segment.text}</span>;
          if (verdict) return <strong key={index} className={`cloze-word ${verdict}`}>{segment.text}</strong>;
          return <span key={index} className="cloze-gap" aria-label="пропущенное слово" />;
        })}
      </p>
      <p className="cloze-hint">
        {word.exampleHint ? 'Перевод слова в этом предложении' : `Перевод слова${word.p ? ` (${word.p})` : ''}`}:{' '}
        <b>{hint}</b>
      </p>
      {verdict ? (
        <div className="type-result">
          <p className={`type-verdict ${verdict}`} role="status">
            {verdict === 'right' ? 'Верно' : 'Правильный ответ:'}
          </p>
          <div className="review-word-row">
            <span className={`review-word ${verdict}`}>{word.word}</span>
            <button type="button" className="speak" aria-label="Произнести" onClick={() => speak(word.word)}>
              <SpeakerIcon />
            </button>
          </div>
          {verdict === 'wrong' && typed.trim() && (
            <p className="type-given">Вы набрали: <span className="wrong">{typed.trim()}</span></p>
          )}
          {controls}
        </div>
      ) : (
        <div className="type-form">
          <input
            ref={inputRef}
            className="type-input"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder="слово по-английски"
            aria-label="Слово по-английски"
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
          />
          {controls}
        </div>
      )}
    </form>
  );
}

function ClozeControls({
  canGoBack, onBack, forwardLabel = 'Следующее задание', forwardDisabled = false, forwardRef,
}: {
  canGoBack: boolean;
  onBack: () => void;
  forwardLabel?: string;
  forwardDisabled?: boolean;
  forwardRef?: Ref<HTMLButtonElement>;
}) {
  return (
    <div className="cloze-controls">
      <button
        type="button"
        className="btn ghost"
        aria-label="Назад"
        title="Назад"
        disabled={!canGoBack}
        onClick={onBack}
      >
        <ArrowBackIcon />
      </button>
      <button
        type="submit"
        className="btn"
        aria-label={forwardLabel}
        title={forwardLabel}
        disabled={forwardDisabled}
        ref={forwardRef}
      >
        <ArrowNextIcon />
      </button>
    </div>
  );
}

type ExamplesOutcome =
  | { ok: true; examples: Record<string, { example: string; exampleHint: string }>; failed: string[] }
  | { ok: false; code?: string; error: string };

async function requestExamples(keys: string[]): Promise<ExamplesOutcome> {
  try {
    const response = await fetch('/api/words/examples', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ words: keys }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return { ok: false, code: data.code, error: data.error ?? 'Не получилось составить предложения' };
    }
    return { ok: true, examples: data.examples ?? {}, failed: data.failed ?? [] };
  } catch {
    return {
      ok: false,
      error: 'Нет связи с сервером — предложения составляются на сервере, без сети их не получить',
    };
  }
}
