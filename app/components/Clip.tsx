'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Место под короткий немой ролик на обзоре: экранная запись одного жеста, зациклённая,
 * показанная в рамке устройства — макбук для записи с компьютера, телефон для вертикальной.
 *
 * Четыре решения, которые стоит не переделывать вслепую:
 *
 * 1. **Пока файла нет (`src === null`), в продакшене не рисуется ничего.** Пустая рамка
 *    «здесь будет видео» на публичной странице хуже, чем её отсутствие: текст рядом и так
 *    объясняет фишку целиком. В разработке рамка, наоборот, рисуется — по ней видно, какие
 *    сцены ещё не сняты и куда они встанут.
 * 2. **Рамка живёт ВНУТРИ figure, а не в обёртке вокруг Clip.** Из пункта 1: всё, что
 *    нарисовано снаружи, пережило бы `return null` и осталось на странице пустой коробкой.
 * 3. **Ролик грузится и играет только когда доезжает до экрана** (IntersectionObserver +
 *    preload="none"): на обзоре их с десяток, и качать все сразу — это мегабайты трафика
 *    за первый экран у человека, который зашёл на минуту с телефона.
 * 4. **Без звука и без кнопок play.** Немой autoplay — единственный, который браузеры
 *    вообще разрешают без жеста пользователя. Подпись под роликом убрана по просьбе
 *    владельца, но сам текст остаётся в `caption` и уходит в `aria-label`: для читалки с
 *    экрана и для случая, когда видео не проигралось, это единственное содержание, и
 *    выкидывать его нельзя — просто он больше не виден глазами.
 */

export interface ClipSpec {
  /** Файл в public/promo. null — сцена ещё не снята. */
  src: string | null;
  /** Кадр-заставка (jpg тем же именем): показывается, пока ролик не начал играть. */
  poster?: string;
  /** Что происходит в кадре. Не рисуется, но уходит в aria-label — см. пункт 4 выше. */
  caption: string;
  /** Пропорции окна — ровно те же, что у файла, иначе браузер дорисует поля. */
  ratio?: string;
}

export default function Clip({ src, poster, caption, ratio = '16 / 10' }: ClipSpec) {
  const ref = useRef<HTMLVideoElement>(null);
  const onScreen = useRef(false);
  const [load, setLoad] = useState(false);
  const [still, setStill] = useState(false);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const quiet = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setStill(quiet);

    const io = new IntersectionObserver(
      ([entry]) => {
        onScreen.current = entry.isIntersecting;
        if (entry.isIntersecting) setLoad(true);
        if (quiet) return;
        if (entry.isIntersecting) void video.play().catch(() => {});
        else video.pause();
      },
      { rootMargin: '100px 0px' }
    );
    io.observe(video);
    return () => io.disconnect();
  }, []);

  // Запуск после того, как источник проставлен. Наблюдатель выше зовёт play() сразу за
  // setLoad(true), но состояние React к этому моменту ещё не применилось: у <video> нет
  // src, а при preload="none" такой вызов не грузит ничего и тихо отваливается. Второй
  // раз наблюдатель не сработает — пересечение не изменилось, — и ролик остался бы
  // стоять до тех пор, пока его не увезут с экрана и не вернут обратно. Для первого
  // экрана это значит «герой не играет, пока не прокрутишь страницу туда-сюда».
  useEffect(() => {
    const video = ref.current;
    if (!video || !load || still || !onScreen.current) return;
    void video.play().catch(() => {});
  }, [load, still]);

  // Портретность считается из самого ratio, а не по строке '9 / 16': пропорции слотов —
  // точные размеры файлов ('720 / 1468' и подобные), и проверка по префиксу их не ловит.
  const [rw, rh] = ratio.split('/').map((n) => Number.parseFloat(n.trim()));
  const portrait = Number.isFinite(rw) && Number.isFinite(rh) ? rh > rw : false;

  // Вертикальную запись с телефона нельзя растягивать на всю колонку: в один столбец она
  // займёт полтора экрана и вытолкнет текст, ради которого её и показывают.
  const box = `clip${portrait ? ' portrait' : ''}`;
  const device = `device ${portrait ? 'phone' : 'mac'}`;

  // Рамка устройства: у макбука это окно приложения в светлой теме — светлая шапка с
  // тремя точками светофора слева, без крышки и без площадки ноутбука (её убрали по
  // просьбе владельца 2026-09-03 — это уже не «ноутбук на столе», а окно поверх рабочего
  // стола). У телефона — просто корпус, без «чёлки»/острова камеры (тоже убрали по
  // просьбе владельца в тот же день).
  const frame = (screen: React.ReactNode) => (
    <div className={device}>
      <div className="screen">
        {!portrait && (
          <span className="dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        )}
        {screen}
      </div>
    </div>
  );

  if (src === null) {
    if (process.env.NODE_ENV === 'production') return null;
    return (
      <figure className={box}>
        {frame(
          <div className="clip-slot" style={{ aspectRatio: ratio }}>
            <span>Ролик не снят</span>
          </div>
        )}
      </figure>
    );
  }

  return (
    <figure className={box}>
      {frame(
        <video
          ref={ref}
          src={load ? src : undefined}
          poster={poster}
          style={{ aspectRatio: ratio }}
          preload="none"
          muted
          loop
          playsInline
          controls={still}
          aria-label={caption}
        />
      )}
    </figure>
  );
}
