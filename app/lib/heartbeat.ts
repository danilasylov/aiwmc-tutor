'use client';

import { useEffect } from 'react';

/**
 * Heartbeat учёта времени чтения (этап 3). Раз в 25с отправляет на сервер, сколько прошло
 * секунд и на сколько сдвинулась прокрутка — но только пока вкладка видима и человек не
 * молчал дольше 2 минут: без этого забытая открытая вкладка «читала» бы всю ночь.
 *
 * Не идемпотентно и не в общей очереди app/lib/sync.ts — как и оценки повторения, heartbeat
 * не переживает точно так же: пропавший интервал теряется молча, и это нормально для
 * приблизительной статистики, а не для критичных данных.
 */

const INTERVAL_MS = 25_000;
const ACTIVITY_TIMEOUT_MS = 2 * 60_000;
const ACTIVITY_EVENTS = ['mousemove', 'keydown', 'scroll', 'click'] as const;

function scrollPercent(): number {
  const scrollable = document.documentElement.scrollHeight - window.innerHeight;
  return scrollable > 0 ? Math.min(1, Math.max(0, window.scrollY / scrollable)) : 0;
}

export function useReadingHeartbeat(bookId: string, chapterId: string): void {
  useEffect(() => {
    let lastActivity = Date.now();
    let lastPercent = scrollPercent();
    const onActivity = () => {
      lastActivity = Date.now();
    };
    for (const event of ACTIVITY_EVENTS) window.addEventListener(event, onActivity, { passive: true });

    const timer = setInterval(() => {
      const percent = scrollPercent();
      const deltaPercent = Math.max(0, percent - lastPercent);
      lastPercent = percent;

      const active = document.visibilityState === 'visible' && Date.now() - lastActivity <= ACTIVITY_TIMEOUT_MS;
      if (!active) return;

      void fetch('/api/stats/heartbeat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ bookId, chapterId, seconds: INTERVAL_MS / 1000, deltaPercent }),
        keepalive: true,
      }).catch(() => {
        /* пропущенный интервал не критичен — точность и так приблизительная */
      });
    }, INTERVAL_MS);

    return () => {
      clearInterval(timer);
      for (const event of ACTIVITY_EVENTS) window.removeEventListener(event, onActivity);
    };
  }, [bookId, chapterId]);
}
