'use client';

import { useState, type CSSProperties } from 'react';

/**
 * Примитивы графиков дашборда. Держатся нескольких правил, которые стоит понимать
 * до правки, иначе они разъедутся:
 *
 * - Одна серия на график и один тон (акцент). Кодировать цветом тут нечего: величину
 *   читает длина столбика, а не оттенок. Разные оттенки одного тона (`--stage-*`)
 *   появляются только там, где порядок сам по себе значим — этапы изучения слова.
 * - Значение доступно тремя путями: прямая подпись у пика, подсказка при наведении
 *   *и фокусе с клавиатуры*, и таблица под графиком. Подсказка ничего не запирает —
 *   любое число можно прочитать, не наводя мышь.
 * - Столбик тонкий (не шире 24px), с закруглением 4px только сверху — низ квадратный,
 *   он стоит на базовой линии. Между столбиками просвет 2px фоном карточки, а не рамка.
 * - Сетка — сплошные волосяные линии на тон от фона, никакого пунктира.
 */

type Align = 'start' | 'center' | 'end';

interface Tip {
  x: number;
  align: Align;
  title: string;
  value: string;
}

export interface Column {
  key: string;
  /** Значение уже в единицах отображения (минуты, карточки), не в секундах. */
  value: number;
  /** Заголовок подсказки — обычно дата. */
  title: string;
  /** Подпись под столбиком. Показывается не у всех, иначе ось слипается. */
  xLabel?: string;
  /** Выделить столбик как «сегодня». */
  marked?: boolean;
}

/**
 * Ближайшее «круглое» число сверху — верхняя линия сетки. Для штук шаги только чётные:
 * средняя линия сетки — это ровно половина верхней, и на нечётном верхе (15) она стала бы
 * «7,5 слова». Тогда её приходится прятать, и график из штук оказывается с двумя линиями
 * вместо трёх — рядом с графиком времени это читается как разная разметка, а не как
 * разные единицы. Дальше 100 запас берётся кратным mag/2, он тоже делится пополам нацело.
 */
const INT_STEPS = [2, 4, 6, 8, 10, 12, 16, 20, 24, 30, 40, 50, 60, 80, 100];

function niceCeil(v: number, integer: boolean): number {
  if (v <= 0) return 1;
  if (integer) {
    for (const s of INT_STEPS) if (v <= s) return s;
    const mag = 10 ** Math.floor(Math.log10(v));
    return Math.ceil(v / (mag / 2)) * (mag / 2);
  }
  const mag = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.5, 2, 3, 5, 7.5]) if (v <= m * mag) return m * mag;
  return 10 * mag;
}

/** Подсказка широкая — у краёв её прижимает к краю, чтобы не вылезала за карточку. */
function alignFor(i: number, n: number): Align {
  if (n <= 4) return 'center';
  if (i <= 1) return 'start';
  if (i >= n - 2) return 'end';
  return 'center';
}

/** Подпись оси узкая — прижимается только на самых краях. */
function labelAlign(i: number, n: number): Align {
  if (i === 0) return 'start';
  if (i === n - 1) return 'end';
  return 'center';
}

function ChartTip({ tip }: { tip: Tip | null }) {
  if (!tip) return null;
  return (
    <div className="chart-tip" data-align={tip.align} style={{ left: `${tip.x}px` }}>
      {/* Число ведёт, подпись идёт следом: серия читателю уже известна, ему нужно значение. */}
      <b>{tip.value}</b>
      <span>{tip.title}</span>
    </div>
  );
}

export function ColumnChart({
  cols,
  height = 96,
  integer = false,
  formatValue,
  formatTick,
}: {
  cols: Column[];
  height?: number;
  /** Целочисленная шкала (штуки) — верхняя линия сетки не станет дробной. */
  integer?: boolean;
  /** Полное значение с единицей — для подсказки и подписи пика. */
  formatValue: (v: number) => string;
  /** Короткое число для оси — единица вынесена в подпись графика. */
  formatTick: (v: number) => string;
}) {
  const [tip, setTip] = useState<Tip | null>(null);

  const max = Math.max(0, ...cols.map((c) => c.value));
  const top = niceCeil(max, integer);
  const mid = top / 2;
  const showMid = !integer || Number.isInteger(mid);
  // Единственная прямая подпись на графике — у самого высокого дня. Числа у каждого
  // столбика читатель не читает, он видит месиво.
  const peak = max > 0 ? cols.findIndex((c) => c.value === max) : -1;

  function show(el: HTMLElement, i: number, c: Column) {
    setTip({
      x: el.offsetLeft + el.offsetWidth / 2,
      align: alignFor(i, cols.length),
      title: c.title,
      value: formatValue(c.value),
    });
  }

  return (
    <div className="chart">
      <div className="chart-y" style={{ height }}>
        <span>{formatTick(top)}</span>
        <span>{showMid ? formatTick(mid) : ''}</span>
        <span>{formatTick(0)}</span>
      </div>

      <div className="chart-plot" style={{ height }} onPointerLeave={() => setTip(null)}>
        <div className="chart-grid" aria-hidden="true">
          <i style={{ top: 0 }} />
          {showMid ? <i style={{ bottom: '50%' }} /> : null}
          <i className="base" style={{ bottom: 0 }} />
        </div>

        {cols.map((c, i) => {
          const filled = c.value > 0;
          const h = filled ? Math.max(3, Math.round((c.value / top) * height)) : 2;
          return (
            <div
              key={c.key}
              className="col"
              tabIndex={0}
              role="img"
              aria-label={`${c.title}: ${formatValue(c.value)}`}
              onPointerEnter={(e) => show(e.currentTarget, i, c)}
              onFocus={(e) => show(e.currentTarget, i, c)}
              onBlur={() => setTip(null)}
            >
              <span className={filled ? 'col-bar' : 'col-bar empty'} style={{ height: `${h}px` }} />
            </div>
          );
        })}

        {peak >= 0 && !tip ? (
          <div
            className="chart-peak"
            data-align={alignFor(peak, cols.length)}
            style={{ left: `${((peak + 0.5) / cols.length) * 100}%` }}
          >
            {formatValue(max)}
          </div>
        ) : null}

        <ChartTip tip={tip} />
      </div>

      {/* Подписи оси позиционируются по центру своего столбика, а не сеткой из 30 ячеек:
          «31.08» вдвое шире столбика и в ячейке шириной 17px обрезалась бы соседями. */}
      <div className="chart-x" aria-hidden="true">
        {cols.map((c, i) =>
          c.xLabel ? (
            <span
              key={c.key}
              data-align={labelAlign(i, cols.length)}
              data-marked={c.marked ? '' : undefined}
              style={{ left: `${((i + 0.5) / cols.length) * 100}%` }}
            >
              {c.xLabel}
            </span>
          ) : null
        )}
      </div>
    </div>
  );
}

/** Таблица-двойник графика: то же самое, но читается без наведения и скринридером. */
export function ChartTable({
  head,
  rows,
}: {
  head: [string, string];
  rows: { key: string; label: string; value: string }[];
}) {
  return (
    <details className="chart-table">
      <summary>Показать таблицей</summary>
      <table>
        <thead>
          <tr>
            <th scope="col">{head[0]}</th>
            <th scope="col">{head[1]}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row">{r.label}</th>
              <td>{r.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

/** Доля к пределу. Дорожка — светлый шаг того же тона, что и заливка. */
export function Meter({ percent, label }: { percent: number; label: string }) {
  const clamped = Math.max(0, Math.min(1, percent));
  return (
    <div className="meter" role="img" aria-label={label}>
      <i style={{ width: `${clamped * 100}%` }} />
    </div>
  );
}

export interface Stage {
  key: string;
  label: string;
  value: number;
}

/**
 * Часть-к-целому для упорядоченных этапов (новое → на изучении → выучено). Порядок тут
 * значим, поэтому шкала одного тона от светлого к тёмному, а не набор разных цветов.
 * Подписи не пишутся внутрь сегментов: узкий сегмент обрезал бы текст — они в легенде,
 * она же и есть табличный двойник.
 */
export function StageBar({ stages }: { stages: Stage[] }) {
  const [tip, setTip] = useState<Tip | null>(null);
  const total = stages.reduce((s, x) => s + x.value, 0);
  if (total <= 0) return null;

  return (
    <div className="stages">
      {/* Сегменты лежат в собственной дорожке: если подсказку положить с ними рядом,
          она станет :last-child и заберёт себе скругление правого края полосы. */}
      <div className="stage-bar" onPointerLeave={() => setTip(null)}>
        <div className="stage-track">
          {stages.map((s, i) => {
            if (s.value <= 0) return null;
            const show = (el: HTMLElement) =>
              setTip({
                x: el.offsetLeft + el.offsetWidth / 2,
                align: alignFor(i, stages.length),
                title: s.label,
                value: `${s.value} · ${Math.round((s.value / total) * 100)}%`,
              });
            return (
              <div
                key={s.key}
                className="stage-seg"
                data-step={i + 1}
                style={{ flexGrow: s.value }}
                tabIndex={0}
                role="img"
                aria-label={`${s.label}: ${s.value}`}
                onPointerEnter={(e) => show(e.currentTarget)}
                onFocus={(e) => show(e.currentTarget)}
                onBlur={() => setTip(null)}
              />
            );
          })}
        </div>
        <ChartTip tip={tip} />
      </div>

      <ul className="stage-legend">
        {stages.map((s, i) => (
          <li key={s.key}>
            <i data-step={i + 1} />
            <span className="t">{s.label}</span>
            <b>{s.value}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface HeatDay {
  /** Сутки в ISO, `ГГГГ-ММ-ДД`. */
  day: string;
  /** В тех же единицах, что пороги и formatValue, — карта их только сравнивает. */
  value: number;
}

export type HeatRange = 'quarter' | 'year';

/** Периоды тепловой карты: ключ, подпись кнопки, сколько календарных месяцев показывать. */
export const HEAT_RANGES: [HeatRange, string, number][] = [
  ['quarter', 'Квартал', 3],
  ['year', 'Год', 12],
];

/**
 * Клетки календаря строятся из дат, а не из данных: день без значения должен быть пустой
 * клеткой на своём месте, иначе сетка съедет и «через день» станет неотличимо от «подряд».
 * Период — целые календарные месяцы, считая текущий, и заканчивается сегодняшним днём:
 * рисовать пустыми ещё не наступившие сутки значит показывать «не было» там, где быть и не
 * могло. Сутки по UTC — те же, что daily_stats.day и reading_events в отчётах, иначе карта
 * разъедется с цифрами рядом с ней.
 */
export function buildHeatDays(months: number, values: Map<string, number>): HeatDay[] {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - (months - 1), 1));

  const out: HeatDay[] = [];
  for (let d = start; d.getTime() <= today.getTime(); d = new Date(d.getTime() + 86_400_000)) {
    const day = d.toISOString().slice(0, 10);
    out.push({ day, value: values.get(day) ?? 0 });
  }
  return out;
}

/** Понедельник — нулевой день недели: календарь русский, а getUTCDay() считает от воскресенья. */
function weekdayIndex(day: string): number {
  return (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
}

function HeatTip({ tip }: { tip: (Tip & { y: number }) | null }) {
  if (!tip) return null;
  return (
    <div className="heat-tip" data-align={tip.align} style={{ left: `${tip.x}px`, top: `${tip.y}px` }}>
      <b>{tip.value}</b>
      <span>{tip.title}</span>
    </div>
  );
}

/**
 * Календарь-тепловая карта: клетка — сутки, насыщенность — сколько в эти сутки было.
 *
 * Раскладка одна на любой период: месяцы идут отдельными блоками, внутри блока колонка —
 * неделя, строка — день недели. Отдельными, а не сплошной лентой недель, потому что неделя
 * умеет попадать сразу в два месяца — в сплошной ленте границу месяца нечем провести, и
 * «сколько было в июле» приходится высматривать по подписи сверху. Сколько блоков — решает
 * тот, кто зовёт: три месяца или двенадцать, компонент про период ничего не знает.
 *
 * Клетка маленькая и без числа внутри: числа превращают карту в календарь, который читают
 * по одной дате, а смысл карты — плотность, которую видно целиком. Дата и значение есть
 * в подсказке, в aria-label клетки и в таблице-двойнике.
 *
 * Насыщенность идёт по шкале --heat-* — глинистый тон, пять светлот. Ноль намеренно **не**
 * первый шаг шкалы, а нейтральная клетка без цветности: «не читал» не должно читаться как
 * «читал чуть-чуть». Пороги приходят снаружи и абсолютные, а не доли от максимума: карта
 * нужна, чтобы сравнивать подписчиков между собой, а «от своего максимума» у каждого
 * значила бы своё.
 */
export function Heatmap({
  days,
  thresholds,
  formatValue,
  formatDay,
  monthLabel,
}: {
  /** Подряд, по возрастанию даты, включая нули. */
  days: HeatDay[];
  /** Нижние границы шагов 2, 3 и 4; всё, что меньше первой и больше нуля, — шаг 1. */
  thresholds: [number, number, number];
  formatValue: (v: number) => string;
  formatDay: (day: string) => string;
  monthLabel: (day: string) => string;
}) {
  const [tip, setTip] = useState<(Tip & { y: number }) | null>(null);
  if (days.length === 0) return null;

  const level = (v: number) => {
    if (v <= 0) return 0;
    if (v < thresholds[0]) return 1;
    if (v < thresholds[1]) return 2;
    if (v < thresholds[2]) return 3;
    return 4;
  };

  const months: { key: string; days: HeatDay[] }[] = [];
  for (const d of days) {
    const key = d.day.slice(0, 7);
    const last = months.at(-1);
    if (last?.key === key) last.days.push(d);
    else months.push({ key, days: [d] });
  }

  function show(el: HTMLElement, d: HeatDay) {
    // offsetParent — .heat-plot: блоки месяцев не позиционированы, поэтому координаты
    // клетки сразу в системе всей карты. Подсказка встаёт над своей клеткой, а не над
    // картой целиком: блоки переносятся на вторую строку, и «над картой» было бы далеко.
    const width = (el.offsetParent as HTMLElement | null)?.offsetWidth ?? 0;
    const x = el.offsetLeft + el.offsetWidth / 2;
    setTip({
      x,
      y: el.offsetTop,
      align: x < width * 0.15 ? 'start' : x > width * 0.85 ? 'end' : 'center',
      title: formatDay(d.day),
      value: formatValue(d.value),
    });
  }

  return (
    <div className="heat-plot" onPointerLeave={() => setTip(null)}>
      {months.map((m) => {
        const offset = weekdayIndex(m.days[0].day);
        const weeks = Math.ceil((offset + m.days.length) / 7);
        return (
          <div className="heat-month" key={m.key}>
            <span className="heat-month-label" aria-hidden="true">
              {monthLabel(m.days[0].day)}
            </span>
            <div className="heat-grid" style={{ '--weeks': weeks } as CSSProperties}>
              {m.days.map((d, i) => {
                const lvl = level(d.value);
                const at = offset + i;
                return (
                  <div
                    key={d.day}
                    className="heat-cell"
                    data-level={lvl}
                    style={{ gridColumn: Math.floor(at / 7) + 1, gridRow: (at % 7) + 1 }}
                    // Фокус с клавиатуры получает только день, в который что-то было:
                    // за год клеток 371, и делать из пустых суток остановки табуляции
                    // хуже, чем не делать. Полный список даёт таблица-двойник под картой.
                    tabIndex={lvl > 0 ? 0 : undefined}
                    role={lvl > 0 ? 'img' : undefined}
                    aria-hidden={lvl > 0 ? undefined : true}
                    aria-label={lvl > 0 ? `${formatDay(d.day)}: ${formatValue(d.value)}` : undefined}
                    onPointerEnter={(e) => show(e.currentTarget, d)}
                    onFocus={(e) => show(e.currentTarget, d)}
                    onBlur={() => setTip(null)}
                  />
                );
              })}
            </div>
          </div>
        );
      })}
      <HeatTip tip={tip} />
    </div>
  );
}

/**
 * Легенда: полоска образцов между «меньше» и «больше» — она объясняет направление шкалы,
 * а не заменяет числа (их дают подсказка, aria-label клетки и таблица-двойник). Границы
 * шагов подписаны на самих образцах: шкала абсолютная, и знать, где проходит порог,
 * иногда нужно — но выносить четыре подписи в строку значит превратить легенду в таблицу.
 */
export function HeatLegend({ labels }: { labels: [string, string, string, string] }) {
  return (
    <ul className="heat-legend">
      <li className="edge">меньше</li>
      <li>
        <i title="не читал" />
      </li>
      {labels.map((label, i) => (
        <li key={label}>
          <i data-level={i + 1} title={label} />
        </li>
      ))}
      <li className="edge">больше</li>
    </ul>
  );
}
