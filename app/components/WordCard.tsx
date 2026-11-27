'use client';

import { useEffect, useRef, useState } from 'react';
import type { DictEntry } from '../lib/types';
import { prefetchWordAudio, speak } from '../lib/speech';
import { useAiQuota } from '../lib/quota';
import { BookIcon, CheckIcon, PlusIcon, SpeakerIcon } from './icons';

interface Props {
  /** Кликнутое английское слово; null — ещё ничего не выбрано, полоса пустая. */
  word: string | null;
  entry: DictEntry | null;
  /** Сохранено ли слово в личном списке для изучения. */
  saved: boolean;
  onToggleSave?: () => void;
  /** Открыта ли панель разбора предложения — подсвечивает кнопку с раскрытой книгой. */
  analysisOpen?: boolean;
  onToggleAnalysis?: () => void;
}

export default function WordCard({
  word,
  entry,
  saved,
  onToggleSave,
  analysisOpen,
  onToggleAnalysis,
}: Props) {
  const quota = useAiQuota();
  const scrollRef = useRef<HTMLDivElement>(null);
  /** Ширина и позиция бегунка полоски прокрутки, в долях [0..1]; null — прокручивать нечего. */
  const [thumb, setThumb] = useState<{ width: number; left: number } | null>(null);

  // Пока человек читает перевод, запись слова уже едет: к нажатию кнопки она лежит в кэше
  // браузера и звучит без паузы. Без этого первое произнесение нового слова ждёт, пока
  // сервер сходит на Викисклад, — а это как раз самый частый случай в книге.
  useEffect(() => {
    if (word) prefetchWordAudio(word);
  }, [word]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => {
      const { scrollLeft, scrollWidth, clientWidth } = el;
      if (scrollWidth <= clientWidth + 1) {
        setThumb(null);
        return;
      }
      setThumb({ width: clientWidth / scrollWidth, left: scrollLeft / scrollWidth });
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);

    // обычное колесо мыши крутит только по вертикали — без этого горизонтальную прокрутку
    // полосы можно было запустить только трекпадом или зажав Shift. deltaX уже ненулевой,
    // когда жест сам горизонтальный (трекпад, Shift+колесо) — тогда браузер и так скроллит
    // по X сам, вмешиваться не нужно.
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + 1) return;
      if (Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      el.removeEventListener('scroll', update);
      ro.disconnect();
      el.removeEventListener('wheel', onWheel);
    };
    // при смене слова/перевода содержимое полосы меняется — пересчитываем, влезает ли оно
  }, [word, entry, analysisOpen]);

  return (
    <div className={word ? 'bar' : 'bar bar-empty'}>
      <div className="bar-scroll" ref={scrollRef} role="status" aria-live="polite">
        {word && (
          <div className="chip">
            {onToggleAnalysis && (
              <button
                type="button"
                className={analysisOpen ? 'speak on' : 'speak'}
                aria-label="Разбор предложения (ИИ)"
                data-analysis-toggle=""
                onClick={onToggleAnalysis}
                title={
                  quota && !quota.unlimited ? `Осталось разборов: ${quota.remaining} из ${quota.limit}` : undefined
                }
              >
                <BookIcon />
                {quota && !quota.unlimited && <span className="quota-badge">{quota.remaining}</span>}
              </button>
            )}
            <span className="en">{word}</span>
            <span className="chip-divider" aria-hidden="true" />
            <span className="ru">{entry ? entry.r.join(', ') : 'нет в словаре'}</span>
            {onToggleSave && (
              <button
                type="button"
                className={saved ? 'save on' : 'save'}
                aria-label={saved ? 'Убрать из списка' : 'Сохранить слово'}
                onClick={onToggleSave}
              >
                {saved ? <CheckIcon /> : <PlusIcon />}
              </button>
            )}
            <button
              type="button"
              className="speak"
              aria-label="Произнести"
              onClick={() => speak(word)}
            >
              <SpeakerIcon />
            </button>
            {/* Второй смысл другой частью речи — после кнопок, а не рядом с переводом: там он
                на телефоне и у длинных переводов на десктопе выталкивал «сохранить» и
                «произнести» за край полосы. Здесь он виден, когда есть место, и доступен
                прокруткой полосы, когда нет, а кнопки стоят там же, где стояли без него. */}
            {entry?.alt && (
              <span className="alt-sense">
                {entry.alt.p} {entry.alt.r.join(', ')}
              </span>
            )}
          </div>
        )}
      </div>
      {thumb && (
        <div className="bar-scrollbar" aria-hidden="true">
          <div
            className="bar-scrollbar-thumb"
            style={{ width: `${thumb.width * 100}%`, left: `${thumb.left * 100}%` }}
          />
        </div>
      )}
    </div>
  );
}
