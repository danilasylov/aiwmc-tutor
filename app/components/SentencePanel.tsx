'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { getCachedAnalysis, setCachedAnalysis } from '../lib/analysis';
import { refreshAiQuota } from '../lib/quota';
import { CloseIcon } from './icons';

interface Props {
  /** Текст выбранного предложения — панель ничего не рендерит, если null. */
  sentence: string | null;
  /** Кнопка «✕» — просто закрывает панель, этот клик ни на что больше не влияет. */
  onClose: () => void;
  /**
   * Клик вне панели и вне шапки чтения (.chapter-head) — тоже закрывает, но тем же жестом,
   * которым читатель мог целиться в слово или ссылку под панелью. Отдельный колбэк от onClose:
   * Reader.tsx на нём же взводит suppressWordClick, чтобы этот клик не выбрал слово вдобавок
   * к закрытию панели — второе действие ждёт следующего, отдельного клика.
   */
  onDismissOutside: () => void;
}

export default function SentencePanel({ sentence, onClose, onDismissOutside }: Props) {
  const [fetched, setFetched] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Дёргает эффект разбора заново после автоповтора на 429 — см. комментарий там.
  const [retryTick, setRetryTick] = useState(0);
  const panelRef = useRef<HTMLDivElement>(null);

  // Готовый разбор из localStorage — производное от предложения, а не состояние: считаем
  // при рендере. Панель монтируется заново на каждое предложение (key в Reader.tsx), поэтому
  // сбрасывать состояние вручную не нужно, и setState в теле эффекта не остаётся.
  const cached = useMemo(() => (sentence ? (getCachedAnalysis(sentence) ?? null) : null), [sentence]);
  const result = cached ?? fetched;
  // Ждём ответа, пока нет ни кэша, ни разбора, ни ошибки. quotaOut — тоже конец ожидания:
  // без него панель осталась бы на «Разбираю…» навсегда, ведь текста ошибки у этой ветки нет.
  const loading = sentence !== null && result === null && error === null;

  // Тап вне панели закрывает её — кроме шапки чтения целиком (.chapter-head: «к главам»,
  // перевод слова, «Aa» и его выпадающая панель размера/темы). Иначе любое действие в шапке —
  // например открыть настройки шрифта или глянуть перевод другого слова — тут же гасило бы
  // открытый разбор предложения, хотя человек его не закрывал и не собирался: он никуда не
  // делся, доступен снова тем же кликом по кнопке ИИ. Кнопка самого разбора входит в шапку,
  // но её отдельно проверять уже не нужно — этой же проверкой она и накрыта.
  // Панель больше не прячется от скролла (как раньше) — читают дальше, она остаётся на месте,
  // пока её не закроют явно: тапом по тексту книги, мимо шапки, или крестиком.
  //
  // Решение — не на pointerdown, а на pointerup, и только если палец почти не сдвинулся между
  // ними: любой скролл на сенсорном экране тоже НАЧИНАЕТСЯ с касания вне панели, и на чистом
  // pointerdown это неотличимо от тапа для закрытия — панель гасла от одного намерения
  // проскроллить дальше, ещё до того, как жест вообще стал скроллом. TAP_SLOP — обычный допуск
  // на дрожание пальца при тапе, а не порог для распознавания скролла как такового.
  useEffect(() => {
    const TAP_SLOP = 10;
    let start: { x: number; y: number; target: HTMLElement } | null = null;

    const onPointerDown = (e: PointerEvent) => {
      start = { x: e.clientX, y: e.clientY, target: e.target as HTMLElement };
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!start) return;
      const { x, y, target } = start;
      start = null;
      if (Math.hypot(e.clientX - x, e.clientY - y) > TAP_SLOP) return;
      if (panelRef.current?.contains(target)) return;
      if (target.closest('.chapter-head')) return;
      onDismissOutside();
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('pointerup', onPointerUp);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('pointerup', onPointerUp);
    };
  }, [onDismissOutside]);

  useEffect(() => {
    if (!sentence || cached) return;

    let alive = true;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    fetch('/api/sentence-analysis', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sentence }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          const err = new Error(data?.error ?? `HTTP ${res.status}`) as Error & {
            status?: number;
            code?: string;
          };
          err.status = res.status;
          err.code = typeof data?.code === 'string' ? data.code : undefined;
          throw err;
        }
        return data as { analysis: string };
      })
      .then((data) => {
        if (!alive) return;
        // Пустой ответ — тоже ошибка: иначе «Разбираю…» осталось бы висеть навсегда,
        // ведь loading выводится из отсутствия и разбора, и ошибки.
        if (!data?.analysis) throw new Error('Пустой ответ от разбора');
        setFetched(data.analysis);
        setCachedAnalysis(sentence, data.analysis);
        // Клиентский кэш (localStorage) не различает попадание в общий серверный кэш и
        // настоящий вызов ИИ — в обоих случаях сюда попадает уже готовый текст. Остаток
        // квоты дешевле просто перечитать, чем протаскивать флаг "это стоило квоты" через
        // API ответа наружу.
        refreshAiQuota();
      })
      .catch((e: unknown) => {
        if (!alive) return;
        const failure = e as Error & { status?: number; code?: string };

        // ДВА РАЗНЫХ 429, И РАЗЛИЧАТЬ ИХ ОБЯЗАТЕЛЬНО — по коду, не по статусу. Пока их
        // различал только статус, исчерпанная суточная квота попадала в ветку автоповтора
        // ниже: панель навсегда застревала на «Разбираю…», раз в 3,2 секунды дёргая сервер
        // за ответом, который не изменится до завтра, — и человек не узнавал ни что
        // разборы кончились, ни что с этим делать.
        if (failure.code === 'quota') {
          setError(failure.message);
          return;
        }

        // Rate limit (app/lib/ai-rate-limit.ts) — раз в 3 секунды на пользователя и снимается
        // сам. Читателю это незачем видеть как ошибку: не setError, а тихий автоповтор — панель
        // просто продолжает показывать «Разбираю…», как будто запрос ещё не вернулся. Без этого
        // автоповтора панель осталась бы с текстом ошибки навсегда: sentence не меняется, эффект
        // больше не перезапускается сам собой.
        if (failure.status === 429) {
          retryTimer = setTimeout(() => {
            if (!alive) return;
            setRetryTick((t) => t + 1);
          }, 3200);
          return;
        }
        setError(e instanceof Error ? e.message : 'Не удалось получить разбор');
      });

    return () => {
      alive = false;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [sentence, cached, retryTick]);

  if (!sentence) return null;

  return (
    <div className="analysis-panel" ref={panelRef}>
      <div className="analysis-head">
        <span>Разбор предложения</span>
        <button type="button" className="analysis-close" onClick={onClose} aria-label="Закрыть">
          <CloseIcon />
        </button>
      </div>
      <p className="analysis-sentence">{sentence}</p>
      {loading && (
        <p className="analysis-status">
          Разбираю
          <span className="loading-dots" aria-hidden="true">
            <span>.</span>
            <span>.</span>
            <span>.</span>
          </span>
        </p>
      )}
      {error && <p className="analysis-status analysis-error">{error}</p>}
      {result && (
        <div className="analysis-result">
          {result
            .split(/\n{2,}/)
            .map((s) => s.trim())
            .filter(Boolean)
            .map((para, i) => (
              <p key={i}>{para}</p>
            ))}
        </div>
      )}

    </div>
  );
}
