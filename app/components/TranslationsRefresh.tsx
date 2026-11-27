'use client';

import { useEffect, useRef, useState } from 'react';
import { applyTranslations } from '../lib/vocab';
import { normWord } from '../lib/data';
import type { SavedWord } from '../lib/types';
import { CloseIcon } from './icons';

const BATCH = 15;
const RATE_RETRY_MS = 3500;

type Phase = { kind: 'idle'; error?: string } | { kind: 'confirm' } | { kind: 'running'; done: number; total: number };

export default function TranslationsRefresh({ words }: { words: SavedWord[] }) {
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });

  // Новые слова — плюс уже обновлённые, но оставшиеся словоформой (running при base run):
  // их сервер приводит к начальной форме без обращения к модели.
  const fresh = words.filter(
    (w) => !w.aiTranslated || (!!w.base && w.base.toLowerCase() !== normWord(w.word) && !w.p?.startsWith('фраз'))
  );

  async function run(list: SavedWord[]) {
    // Серверу — ключ, как в saved_words.word (normWord), а не написание из списка.
    const keys = list.map((w) => normWord(w.word));
    const total = keys.length;
    setPhase({ kind: 'running', done: 0, total });
    for (let i = 0; i < total; ) {
      const batch = keys.slice(i, i + BATCH);
      let data: Record<string, unknown> = {};
      let response: Response;
      try {
        response = await fetch('/api/words/translations', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ words: batch }),
        });
        data = await response.json().catch(() => ({}));
      } catch {
        setPhase({ kind: 'idle', error: 'Нет связи с сервером' });
        return;
      }
      if (response.status === 429 && data.code === 'rate') {
        await new Promise((resolve) => setTimeout(resolve, RATE_RETRY_MS));
        continue;
      }
      if (!response.ok) {
        const error = typeof data.error === 'string' ? data.error : 'Не получилось обновить переводы';
        setPhase({ kind: 'idle', error });
        return;
      }
      applyTranslations((data.updated ?? {}) as Record<string, { r: string[]; p: string; to?: string }>);
      i += BATCH;
      setPhase({ kind: 'running', done: Math.min(i, total), total });
    }
    setPhase({ kind: 'idle' });
  }

  if (words.length === 0) return null;

  return (
    <div className="refresh-tr">
      {phase.kind === 'running' ? (
        <span className="refresh-tr-progress" role="status">
          Обновляю переводы… {phase.done} из {phase.total}
        </span>
      ) : (
        <button
          type="button"
          className="refresh-tr-link"
          title="ИИ пересмотрит переводы ваших слов"
          onClick={() => setPhase({ kind: 'confirm' })}
        >
          Актуализировать переводы
        </button>
      )}
      {phase.kind === 'idle' && phase.error && <span className="refresh-tr-error">{phase.error}</span>}

      {phase.kind === 'confirm' && (
        <ConfirmRefresh
          empty={fresh.length === 0}
          onCancel={() => setPhase({ kind: 'idle' })}
          onConfirm={() => void run(fresh)}
        />
      )}
    </div>
  );
}

function ConfirmRefresh({
  empty,
  onCancel,
  onConfirm,
}: {
  empty: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const okRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    okRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onCancel]);

  return (
    <div
      className="paywall-back"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="paywall-modal offer-card" role="dialog" aria-modal="true" aria-labelledby="refresh-title">
        <button type="button" className="paywall-x" onClick={onCancel} aria-label="Закрыть">
          <CloseIcon />
        </button>
        <h2 id="refresh-title">
          Актуализировать <span className="pw-ember">переводы</span>
        </h2>
        {empty ? (
          <>
            <p className="pw-sub">Все слова уже обновлены — новые можно будет актуализировать здесь же.</p>
            <button ref={okRef} type="button" className="btn" onClick={onCancel}>
              Хорошо
            </button>
          </>
        ) : (
          <>
            <p className="pw-sub">
              ИИ пересмотрит переводы ваших слов и поставит первыми самые употребительные значения
              вместо редких или неточных из словаря.
            </p>
            <button ref={okRef} type="button" className="btn" onClick={onConfirm}>
              Обновить
            </button>
          </>
        )}
      </div>
    </div>
  );
}
