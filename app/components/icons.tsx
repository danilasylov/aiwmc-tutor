import type { ReactNode, SVGProps } from 'react';

/**
 * Иконки интерфейса вместо эмодзи. Эмодзи рисует шрифт системы: в каждой ОС свой рисунок,
 * всегда цветной и мимо тёплой палитры страницы, да ещё и не наследует цвет кнопки при
 * наведении. Эти — обычный inline-svg: обводка берётся из currentColor, размер считается
 * от кегля кнопки (см. `.icon` в globals.css), так что одна и та же иконка одинаково
 * уместна и в полосе перевода, и в мелкой боковой колонке справочника.
 *
 * Файл намеренно без 'use client' — чистая разметка без хуков, поэтому иконки
 * подключаются и из серверных страниц (`/join`, `/invite`), и из клиентских компонентов.
 */

type Props = SVGProps<SVGSVGElement>;

/** Общая рамка: одна сетка 24×24 и одна толщина линии на весь набор. */
function Icon({ children, className, ...rest }: Props & { children: ReactNode }) {
  return (
    <svg
      className={className ? `icon ${className}` : 'icon'}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

/** Динамик — «произнести слово». */
export function SpeakerIcon(props: Props) {
  return (
    <Icon {...props}>
      <path d="M11 5 6.5 9H3.5v6h3l4.5 4z" />
      <path d="M14.5 9.3a3.6 3.6 0 0 1 0 5.4" />
      <path d="M17 6.9a7 7 0 0 1 0 10.2" />
    </Icon>
  );
}

/** Корзина — удаление книги. Красная (см. `.icon-trash` в globals.css). */
export function TrashIcon({ className, ...rest }: Props) {
  return (
    <Icon className={className ? `icon-trash ${className}` : 'icon-trash'} {...rest}>
      <path d="M4 6.4h16" />
      <path d="M9.6 6.4V5a1.2 1.2 0 0 1 1.2-1.2h2.4A1.2 1.2 0 0 1 14.4 5v1.4" />
      <path d="M6.6 6.4 7.4 19.1a1.7 1.7 0 0 0 1.7 1.6h5.8a1.7 1.7 0 0 0 1.7-1.6l.8-12.7" />
      <path d="M10.4 10.3v6.4" />
      <path d="M13.6 10.3v6.4" />
    </Icon>
  );
}

/** Крестик — закрыть панель, убрать слово из списка. */
export function CloseIcon(props: Props) {
  return (
    <Icon {...props}>
      <path d="m6.4 6.4 11.2 11.2" />
      <path d="M17.6 6.4 6.4 17.6" />
    </Icon>
  );
}

/** Раскрытая книга — переключатель разбора предложения. */
export function BookIcon(props: Props) {
  return (
    <Icon {...props}>
      <path d="M12 7.4C10.3 6 7.7 5.3 4.2 5.5v11.8c3.5-.2 6.1.5 7.8 1.9 1.7-1.4 4.3-2.1 7.8-1.9V5.5c-3.5-.2-6.1.5-7.8 1.9z" />
      <path d="M12 7.4v11.8" />
    </Icon>
  );
}

/** Галочка — слово сохранено, урок изучен. */
export function CheckIcon(props: Props) {
  return (
    <Icon {...props}>
      <path d="m5 12.4 4.6 4.6L19 6.8" />
    </Icon>
  );
}

/** Два листа — «скопировать» (ссылка-приглашение на /teach). */
export function CopyIcon(props: Props) {
  return (
    <Icon {...props}>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
      <path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
    </Icon>
  );
}

/** Плюс — добавить слово, отметить урок. */
export function PlusIcon(props: Props) {
  return (
    <Icon {...props}>
      <path d="M12 5.6v12.8" />
      <path d="M5.6 12h12.8" />
    </Icon>
  );
}

/** Замок — возможность по подписке (закрытый способ повторения в «Моих словах»). */
export function LockIcon(props: Props) {
  return (
    <Icon {...props}>
      <rect x="4.8" y="10.4" width="14.4" height="9.4" rx="2" />
      <path d="M8.2 10.4V7.6a3.8 3.8 0 0 1 7.6 0v2.8" />
    </Icon>
  );
}

/** Огонёк — серия дней подряд. Всегда цветом акцента (`.icon-flame`). */
export function FlameIcon({ className, ...rest }: Props) {
  return (
    <Icon className={className ? `icon-flame ${className}` : 'icon-flame'} {...rest}>
      <path d="M12 3.3c-.4 2.3-1.9 3.5-3.4 5.1C7.1 9.9 6.2 11.3 6.2 13a5.8 5.8 0 0 0 11.6 0c0-3.1-2.3-5.7-5.8-9.7z" />
      <path d="M12 19.9a2.7 2.7 0 0 1-2.7-2.7c0-1.5 1.3-2.5 2.7-4.2 1.4 1.7 2.7 2.7 2.7 4.2a2.7 2.7 0 0 1-2.7 2.7z" />
    </Icon>
  );
}

/**
 * Звезда — пометить слово для «Мнемоники» (2026-09-18). Один контур на оба состояния:
 * закрашивается через CSS (`.star.on .icon { fill: currentColor }`), а не подменой на вторую
 * иконку, — так пятиконечная форма не может разъехаться между «пусто» и «отмечено».
 * Точки посчитаны по окружности (R=9 снаружи, r=3.5 внутри, шаг 36°), а не подобраны на глаз.
 */
export function StarIcon(props: Props) {
  return (
    <Icon {...props}>
      <path d="M12 3 14.1 9.2 20.6 9.2 15.3 13.1 17.3 19.3 12 15.5 6.7 19.3 8.7 13.1 3.4 9.2 9.9 9.2 Z" />
    </Icon>
  );
}

/**
 * Палец вверх — лайк подсказке в «Мнемонике» (2026-09-22). Закрашивается через CSS на `.on`, как
 * звезда. Дизлайк — тот же контур, повёрнутый на 180°: так две кнопки гарантированно зеркальны.
 */
export function ThumbUpIcon(props: Props) {
  return (
    <Icon {...props}>
      <path d="M7 10.5v9.5H4.5a1 1 0 0 1-1-1v-7.5a1 1 0 0 1 1-1z" />
      <path d="M7 10.5 10.6 3.6a1.9 1.9 0 0 1 3.4 1.4l-.9 4.5h5.3a2 2 0 0 1 2 2.4l-1.3 6.4a2 2 0 0 1-2 1.7H7" />
    </Icon>
  );
}

export function ThumbDownIcon(props: Props) {
  return (
    <Icon {...props}>
      <g transform="rotate(180 12 12)">
        <path d="M7 10.5v9.5H4.5a1 1 0 0 1-1-1v-7.5a1 1 0 0 1 1-1z" />
        <path d="M7 10.5 10.6 3.6a1.9 1.9 0 0 1 3.4 1.4l-.9 4.5h5.3a2 2 0 0 1 2 2.4l-1.3 6.4a2 2 0 0 1-2 1.7H7" />
      </g>
    </Icon>
  );
}

/**
 * Круг из двух стрелок — «выдать новую ссылку-приглашение». Две дуги по 160° на одной
 * окружности (r = 7.3 в сетке 24×24) с разрывом слева и справа, каждая заканчивается
 * галочкой-остриём по касательной: стрелки идут друг за другом по кругу, а не смотрят
 * в разные стороны. Координаты посчитаны по окружности, а не подобраны на глаз — иначе
 * острие уезжает с касательной и дуга выглядит сломанной.
 */
export function ReissueIcon(props: Props) {
  return (
    <Icon {...props}>
      <path d="M4.81 10.73A7.3 7.3 0 0 1 19.19 10.73" />
      <path d="M20.32 7.95 19.19 10.73 17.18 8.5" />
      <path d="M19.19 13.27A7.3 7.3 0 0 1 4.81 13.27" />
      <path d="M3.68 16.05 4.81 13.27 6.82 15.5" />
    </Icon>
  );
}

/**
 * Стрелки перехода — «шевроны», без хвостика: в строке со ссылкой хвостик спорит с
 * подчёркиванием и с буквами, а угол читается как направление сам по себе.
 * Отступ от текста и уменьшенный кегль зашиты в классы, чтобы на местах вызова
 * оставалось просто <ArrowBackIcon />.
 */
export function ArrowBackIcon({ className, ...rest }: Props) {
  return (
    <Icon
      className={className ? `icon-chevron icon-chevron-back ${className}` : 'icon-chevron icon-chevron-back'}
      {...rest}
    >
      <path d="M14.2 5.6 8 12l6.2 6.4" />
    </Icon>
  );
}

export function ArrowNextIcon({ className, ...rest }: Props) {
  return (
    <Icon
      className={className ? `icon-chevron icon-chevron-next ${className}` : 'icon-chevron icon-chevron-next'}
      {...rest}
    >
      <path d="M9.8 5.6 16 12l-6.2 6.4" />
    </Icon>
  );
}
