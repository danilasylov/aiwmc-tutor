'use client';

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import WordCard from './WordCard';
import SentencePanel from './SentencePanel';
import ReadingSettings from './ReadingSettings';
import { fetchBook, fetchChapterSource, fetchDict, normWord } from '../lib/data';
import { attachSentence, saveWord, removeWord, useSavedWords } from '../lib/vocab';
import { flushPosition, savePosition, usePositions } from '../lib/positions';
import { useReadingHeartbeat } from '../lib/heartbeat';
import { useReadingSize } from '../lib/reading-prefs';
import { findPhrase } from '../lib/phrase';
import { ArrowBackIcon, ArrowNextIcon } from './icons';
import type { BookMeta, ChapterSource, Dict, Paragraph, Selection } from '../lib/types';

/** Текст главы. Не зависит от выбора — подсветку вешаем классами напрямую, без перерисовки. */
const Body = memo(function Body({ paras }: { paras: Paragraph[] }) {
  return (
    <>
      {paras.map((p) => {
        const inner = p.sents.map((s, k) => {
          const nodes: React.ReactNode[] = [];
          let cursor = 0;
          s.toks.forEach(([a, b], ti) => {
            if (a > cursor) nodes.push(s.text.slice(cursor, a));
            nodes.push(
              <span key={ti} className="w" data-p={p.i} data-s={s.i} data-t={ti}>
                {s.text.slice(a, b)}
              </span>
            );
            cursor = b;
          });
          if (cursor < s.text.length) nodes.push(s.text.slice(cursor));
          return (
            <span key={s.i} className="s" data-p={p.i} data-s={s.i}>
              {nodes}
              {k < p.sents.length - 1 ? ' ' : ''}
            </span>
          );
        });
        return p.kind === 'h' ? <h2 key={p.i}>{inner}</h2> : <p key={p.i}>{inner}</p>;
      })}
    </>
  );
});

export default function Reader({ bookId, chapterId }: { bookId: string; chapterId: string }) {
  const [book, setBook] = useState<BookMeta | null>(null);
  const [src, setSrc] = useState<ChapterSource | null>(null);
  const [dict, setDict] = useState<Dict>({});
  const [sel, setSel] = useState<Selection | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  // Клик мимо панели разбора закрывает её (см. SentencePanel.tsx) — тем же кликом, которым
  // читатель мог целиться в слово под панелью. Взводится в dismissAnalysis, проверяется
  // и сразу гасится первой же строкой handleClick — сам этот клик слово не выбирает,
  // выбор начнётся со следующего, отдельного клика.
  const suppressWordClick = useRef(false);
  const savedWords = useSavedWords() ?? {};
  const readingPositions = usePositions();

  useReadingHeartbeat(bookId, chapterId);

  const readingSize = useReadingSize();

  // Размер текста книги нужен не только самому тексту: полоса перевода (.bar) и панель
  // разбора (.analysis-panel) читаются тем же кеглем и растут вместе с ним (просьба
  // владельца 2026-09-08). Наследованием это не решается — .bar живёт в фиксированной
  // шапке, а .analysis-panel вообще position: fixed вне колонки текста, и ни один из них
  // не потомок .reading. Поэтому число (безразмерное, чтобы CSS мог умножать его на rem)
  // едет через переменную на <html>, как data-theme в lib/theme.ts. Снимается при уходе
  // из читалки: за её пределами --reading-size ничего не значит.
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--reading-size', String(readingSize.size));
    return () => {
      root.style.removeProperty('--reading-size');
    };
  }, [readingSize.size]);

  // Шапка следует за скроллом 1:1, без анимации: смещение на каждый кадр равно самому
  // скроллу с прошлого кадра, поэтому она сдвигается ровно с той же скоростью, что и палец,
  // а не подъезжает следом по таймеру. Через прямую запись в DOM, а не через setState —
  // на кадр скролла иначе легко напороться на лишний рендер и заметное отставание.
  //
  // offset хранится в ref, а не только в замыкании эффекта: его должен уметь дёрнуть и
  // выбор слова (см. эффект ниже, «шапка спускается» при клике по слову), а не только скролл.
  //
  // Двигаем через style.top, а не style.transform: перевод слова (WordCard, .bar) теперь
  // рендерится ребёнком шапки, а не отдельным элементом (см. ниже), а на мобильных .bar
  // сам становится position:fixed, чтобы прижаться ко дну экрана. transform на предке — даже
  // «нулевой» translateY(0) — создаёт для position:fixed потомков новый containing block
  // вместо viewport, и .bar внутри такой шапки прижимался бы ко дну самой шапки высотой
  // в 3rem, а не ко дну экрана. У top такого побочного эффекта нет.
  const headerRef = useRef<HTMLElement>(null);
  const headerOffset = useRef(0);
  // true — скролл сейчас не должен трогать шапку: идёт программная прокрутка к выбранному
  // слову (см. эффект «держим слово в поле зрения» ниже), а не жест самого читателя.
  const suppressHeaderScroll = useRef(false);
  const suppressHeaderTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showHeader = useCallback(() => {
    const header = headerRef.current;
    if (!header) return;
    headerOffset.current = 0;
    header.style.top = '0px';
  }, []);

  /** На заданное время скролл перестаёт открывать/закрывать шапку — она остаётся как есть. */
  const freezeHeader = useCallback((durationMs: number) => {
    suppressHeaderScroll.current = true;
    if (suppressHeaderTimer.current) clearTimeout(suppressHeaderTimer.current);
    suppressHeaderTimer.current = setTimeout(() => {
      suppressHeaderScroll.current = false;
    }, durationMs);
  }, []);

  useEffect(() => {
    const header = headerRef.current;
    // Пока src не загружен, рендерится «Загрузка…» без шапки — ref ещё null. Без [src] в
    // зависимостях эффект успевал бы отработать (и молча выйти) до её появления в DOM
    // и больше не перезапуститься — слушатель скролла так и не подключился бы.
    if (!header) return;
    let lastY = window.scrollY;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = window.scrollY;
        const delta = y - lastY;
        lastY = y;
        // программная прокрутка к слову (freezeHeader) — просто следим за координатой,
        // шапку не трогаем: ни открытие, ни закрытие тут не должны происходить сами
        if (suppressHeaderScroll.current) {
          ticking = false;
          return;
        }
        // у самого верха страницы шапка всегда полностью видна
        headerOffset.current =
          y <= 0 ? 0 : Math.min(0, Math.max(-header.offsetHeight, headerOffset.current - delta));
        header.style.top = `${headerOffset.current}px`;
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (suppressHeaderTimer.current) clearTimeout(suppressHeaderTimer.current);
    };
  }, [src]);

  // Клик по слову «спускает» шапку, если скролл успел её спрятать, — иначе перевод в шапке
  // был бы не виден. Механика скролла при этом не меняется: следующий же скролл снова
  // управляет той же offset-переменной как обычно, никакого отдельного «режима» нет.
  useEffect(() => {
    if (sel) showHeader();
  }, [sel, showHeader]);

  /** Доля прокрутки текущей главы (0..1) — для процента прочтения всей книги в шапке. */
  const [chapterFraction, setChapterFraction] = useState(0);

  /**
   * Слова до текущей главы + слова этой главы, нужные для процента по всей книге, а не только
   * по одной главе: иначе процент обнулялся бы на каждой новой главе вместо того, чтобы расти
   * от начала книги к концу. aux-главы (копирайт, оглавление) в счёт не идут — как и в
   * book.words на дашборде (app/lib/stats.ts).
   */
  const bookProgress = useMemo(() => {
    if (!book) return null;
    const idx = book.chapters.findIndex((c) => c.id === chapterId);
    if (idx === -1) return null;
    let totalWords = 0;
    let before = 0;
    book.chapters.forEach((c, i) => {
      if (c.aux) return;
      totalWords += c.words;
      if (i < idx) before += c.words;
    });
    if (totalWords === 0) return null;
    return { totalWords, before, current: book.chapters[idx].aux ? 0 : book.chapters[idx].words };
  }, [book, chapterId]);

  const percentFor = useCallback(
    (fraction: number) =>
      bookProgress
        ? Math.min(1, (bookProgress.before + fraction * bookProgress.current) / bookProgress.totalWords)
        : fraction,
    [bookProgress]
  );

  const bookPercent = bookProgress ? percentFor(chapterFraction) : null;

  const bodyRef = useRef<HTMLElement>(null);
  /** Человек уже прокручивал эту главу сам — значит восстанавливать позицию поздно. */
  const scrolled = useRef(false);
  /** Для какой главы позиция уже восстановлена: делаем это ровно один раз. */
  const restored = useRef('');

  useEffect(() => {
    scrolled.current = false;
    restored.current = '';
  }, [bookId, chapterId]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [b, s, d] = await Promise.all([
        fetchBook(bookId),
        fetchChapterSource(bookId, chapterId),
        fetchDict(bookId),
      ]);
      if (!alive) return;
      if (!s) {
        setError('Глава не найдена');
        return;
      }
      setBook(b);
      setSrc(s);
      setDict(d ?? {});
    })();
    return () => {
      alive = false;
    };
  }, [bookId, chapterId]);

  /** Плоский список всех слов главы — для перехода стрелками. */
  const positions = useMemo(() => {
    const out: Selection[] = [];
    if (!src) return out;
    for (const p of src.paras) {
      for (const s of p.sents) {
        for (let ti = 0; ti < s.toks.length; ti++) out.push({ pi: p.i, si: s.i, ti });
      }
    }
    return out;
  }, [src]);

  const posIndex = useMemo(() => {
    const m = new Map<string, number>();
    positions.forEach((p, i) => m.set(`${p.pi}:${p.si}:${p.ti}`, i));
    return m;
  }, [positions]);

  /** Предложение, в котором сейчас что-то выбрано — источник и для фразы, и для highlight-эффекта. */
  const activeSentence = useMemo(() => {
    if (!sel || !src) return null;
    const para = src.paras.find((p) => p.i === sel.pi);
    return para?.sents.find((s) => s.i === sel.si) ?? null;
  }, [sel, src]);

  /** Входит ли кликнутое слово в известный фразовый глагол (look up, give in...) в этом предложении. */
  const phraseMatch = useMemo(() => {
    if (!sel || !activeSentence) return null;
    return findPhrase(dict, activeSentence, sel.ti);
  }, [sel, activeSentence, dict]);

  // подсветка выбранного слова (или всех слов фразы) и предложения — точечно по DOM
  useEffect(() => {
    const root = bodyRef.current;
    if (!root) return;
    root.querySelectorAll('.w.sel').forEach((el) => el.classList.remove('sel'));
    root.querySelectorAll('.s.active').forEach((el) => el.classList.remove('active'));
    if (!sel) return;
    const indices = phraseMatch?.tokenIndices ?? [sel.ti];
    const words = indices
      .map((ti) => root.querySelector(`.w[data-p="${sel.pi}"][data-s="${sel.si}"][data-t="${ti}"]`))
      .filter((el): el is Element => !!el);
    words.forEach((el) => el.classList.add('sel'));
    root.querySelector(`.s[data-p="${sel.pi}"][data-s="${sel.si}"]`)?.classList.add('active');
    return () => {
      words.forEach((el) => el.classList.remove('sel'));
    };
  }, [sel, src, phraseMatch]);

  const handleClick = useCallback((e: React.MouseEvent) => {
    if (suppressWordClick.current) {
      suppressWordClick.current = false;
      return;
    }
    const el = (e.target as HTMLElement).closest('.w') as HTMLElement | null;
    if (!el) return;
    setSel({
      pi: Number(el.dataset.p),
      si: Number(el.dataset.s),
      ti: Number(el.dataset.t),
    });
  }, []);

  // Клик, который закрыл панель разбора кликом мимо неё (а не крестиком — см. SentencePanel.tsx),
  // не должен вдобавок выбрать слово, оказавшееся под ним.
  const dismissAnalysis = useCallback(() => {
    setAnalysisOpen(false);
    suppressWordClick.current = true;
  }, []);

  const move = useCallback(
    (delta: number) => {
      setSel((cur) => {
        if (!cur) return positions[0] ?? null;
        const i = posIndex.get(`${cur.pi}:${cur.si}:${cur.ti}`);
        if (i === undefined) return cur;
        const next = positions[Math.min(positions.length - 1, Math.max(0, i + delta))];
        return next ?? cur;
      });
    },
    [positions, posIndex]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape') {
        setSel(null);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        move(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        move(-1);
      } else return;
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [move]);

  // при переходе стрелками держим слово в поле зрения
  useEffect(() => {
    if (!sel || !bodyRef.current) return;
    const el = bodyRef.current.querySelector(
      `.w[data-p="${sel.pi}"][data-s="${sel.si}"][data-t="${sel.ti}"]`
    );
    if (!el) return;
    const r = el.getBoundingClientRect();
    const barTop = window.innerHeight - 100;
    if (r.top < 70 || r.bottom > barTop) {
      // Эта прокрутка — следствие выбора слова, а не жест читателя: шапка уже показана
      // (см. showHeader выше) и должна остаться такой, даже если сама прокрутка идёт вниз —
      // без freezeHeader обработчик скролла воспринял бы её как обычный скролл и спрятал
      // бы шапку сразу после того, как она открылась.
      freezeHeader(700);
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [sel, freezeHeader]);

  // Запоминаем, где читали — сохраняем через 300мс после остановки скролла, а не на
  // размонтировании: при переходе по ссылке Next.js может сам сбросить scrollY ещё ДО того,
  // как компонент размонтируется, и сохранение «на выходе» тогда запишет уже обнулённую
  // позицию. Сохраняя во время самого чтения, эту гонку обходим целиком.
  //
  // savePosition пишет в локальный кэш сразу, а на сервер — не чаще раза в три секунды.
  // Недосланное остаётся в очереди в localStorage и уходит при следующей загрузке, поэтому
  // закрытая вкладка позицию не теряет.
  useEffect(() => {
    if (!src) return;
    const readFraction = () => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      return scrollable > 0 ? window.scrollY / scrollable : 0;
    };
    const save = () => {
      savePosition(bookId, chapterId, window.scrollY, percentFor(readFraction()));
    };
    let t: ReturnType<typeof setTimeout>;
    // доля главы — на каждый кадр скролла, отдельно от сохранения на сервер (то по таймеру
    // ниже): это чисто отображение процента в шапке, лишний setState тут не в счёт запросам.
    let ticking = false;
    const onScroll = () => {
      scrolled.current = true;
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(() => {
          setChapterFraction(readFraction());
          ticking = false;
        });
      }
      clearTimeout(t);
      t = setTimeout(save, 300);
    };
    requestAnimationFrame(() => setChapterFraction(readFraction()));
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('beforeunload', save);
    window.addEventListener('pagehide', flushPosition);
    return () => {
      clearTimeout(t);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('beforeunload', save);
      window.removeEventListener('pagehide', flushPosition);
      flushPosition();
    };
  }, [bookId, chapterId, src, percentFor]);

  // Next.js сам пытается управлять скроллом при переходе по ссылке (см. scroll={false} на
  // ссылках ниже) — чтобы не соревноваться с ним, сами всегда явно ставим скролл после загрузки
  // главы: на сохранённое место, если это та же самая глава, иначе в начало.
  //
  // Отличие от прежней версии: позиция могла ещё не приехать с сервера (на новом устройстве
  // кэша нет). Тогда ждём ответа — но если человек за это время начал читать сам, не дёргаем
  // страницу под ним.
  useEffect(() => {
    if (!src || readingPositions === null) return;
    const key = `${bookId}/${chapterId}`;
    if (restored.current === key) return;
    restored.current = key;
    if (scrolled.current) return;
    const saved = readingPositions[bookId];
    // у разных книг главы могут совпадать по id (ch-001) — сверяем оба поля
    window.scrollTo(0, saved && saved.chapterId === chapterId ? saved.y : 0);
  }, [src, readingPositions, bookId, chapterId]);

  // --- что выбрано: слово или фразовый глагол — и что для него есть в словаре ------------
  const view = useMemo(() => {
    if (!sel || !activeSentence) return { word: null, entry: null, sentence: null };
    if (phraseMatch) {
      const phraseText = phraseMatch.tokenIndices
        .map((ti) => {
          const [a, b] = activeSentence.toks[ti];
          return activeSentence.text.slice(a, b);
        })
        .join(' ');
      // если кликнутая словоформа отличается от ключа фразы (looked up → look up),
      // покажем это так же, как для обычного слова — через .base
      const entry =
        normWord(phraseText) === phraseMatch.phrase
          ? phraseMatch.entry
          : { ...phraseMatch.entry, base: phraseMatch.phrase };
      return { word: phraseText, entry, sentence: activeSentence.text };
    }
    const [a, b] = activeSentence.toks[sel.ti];
    const word = activeSentence.text.slice(a, b);
    return { word, entry: dict[normWord(word)] ?? null, sentence: activeSentence.text };
  }, [sel, activeSentence, dict, phraseMatch]);

  // В список кладётся базовая форма, если словарь её знает («running» → «run»), а не та
  // словоформа, на которой кликнули: список — про знание слова, а не его окончания. Когда
  // base нет (у самого слова уже своя статья в словаре, или слова в словаре нет вовсе),
  // saveKey совпадает с view.word — поведение как раньше.
  const saveKey = view.entry?.base ?? view.word;

  const isSaved = saveKey ? !!savedWords[normWord(saveKey)] : false;

  const handleToggleSave = useCallback(() => {
    if (!saveKey || !book) return;
    if (isSaved) {
      removeWord(saveKey);
    } else {
      saveWord({
        word: saveKey,
        p: view.entry?.p ?? '',
        r: view.entry?.r ?? [],
        bookId,
        bookTitle: book.title,
        addedAt: new Date().toISOString(),
        // Предложение уезжает вместе со словом: это весь контекст, который потом получит
        // режим с пропуском (app/lib/training.ts). Позже взять его неоткуда — здесь
        // единственный момент, когда известно, где именно человек кликнул.
        sentence: view.sentence ?? undefined,
      });
    }
  }, [saveKey, view.entry, view.sentence, isSaved, book, bookId]);

  // Слово, сохранённое до появления режима с пропуском, получает свой контекст здесь —
  // просто потому, что человек ещё раз на него нажал. Проверку «уже есть / не сохранено»
  // делает сама attachSentence, так что на обычный клик это не стоит ничего.
  useEffect(() => {
    if (!view.word || !view.sentence) return;
    attachSentence(view.word, view.sentence);
  }, [view.word, view.sentence]);

  const meta = book?.chapters.find((c) => c.id === chapterId);

  if (error) {
    return (
      <main className="toc">
        <h1>Ошибка</h1>
        <p className="author">{error}</p>
        <p style={{ marginTop: '1.5rem' }}>
          <Link href={`/books/${bookId}`}>
            <ArrowBackIcon />к оглавлению
          </Link>
        </p>
      </main>
    );
  }

  if (!src) return <main className="toc"><p className="author">Загрузка…</p></main>;

  const next = book?.chapters.find((c) => c.index === (meta?.index ?? 0) + 1);

  return (
    <>
      <header className="chapter-head" ref={headerRef}>
        {/* Только стрелка, без подписи (просьба владельца 2026-09-08). Раз слов рядом нет,
            ссылке нужно доступное имя явно — иначе для читалки с экрана это ссылка без
            текста: сама иконка aria-hidden, см. icons.tsx. */}
        <Link className="to-chapters" href={`/books/${bookId}`} aria-label="К главам" title="К главам">
          <ArrowBackIcon />
        </Link>
        <WordCard
          word={view.word}
          entry={view.entry}
          saved={isSaved}
          onToggleSave={handleToggleSave}
          analysisOpen={analysisOpen}
          onToggleAnalysis={() => setAnalysisOpen((v) => !v)}
        />
        <ReadingSettings
          canGrow={readingSize.canGrow}
          canShrink={readingSize.canShrink}
          onGrow={readingSize.grow}
          onShrink={readingSize.shrink}
        />
        {bookPercent !== null && (
          <span className="reading-progress">{(bookPercent * 100).toFixed(1)}%</span>
        )}
      </header>

      <article
        className="reading"
        ref={bodyRef}
        onClick={handleClick}
        style={{ fontSize: `${readingSize.size}rem` }}
      >
        <h1 className="chapter-title">{src.title}</h1>
        <Body paras={src.paras} />

        {next && (
          <nav className="chapter-foot">
            <Link href={`/read/${bookId}/${next.id}`} scroll={false} className="btn">
              Следующая глава
              <ArrowNextIcon />
            </Link>
          </nav>
        )}
      </article>

      {/* key по предложению: панель монтируется заново на каждое новое предложение,
          и её состояние сбрасывается само, без ручного обнуления в эффекте */}
      {analysisOpen && (
        <SentencePanel
          key={view.sentence}
          sentence={view.sentence}
          onClose={() => setAnalysisOpen(false)}
          onDismissOutside={dismissAnalysis}
        />
      )}
    </>
  );
}
