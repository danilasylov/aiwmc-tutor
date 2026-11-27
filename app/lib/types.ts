export type TokenRange = [number, number];

export interface Sentence {
  i: number;
  text: string;
  toks: TokenRange[];
}

export interface Paragraph {
  i: number;
  kind: 'h' | 'p';
  sents: Sentence[];
}

export interface ChapterSource {
  id: string;
  title: string;
  source: string;
  paras: Paragraph[];
}

export interface ChapterMeta {
  id: string;
  index: number;
  title: string;
  /** «BOOK ONE» / «BOOK TWO» — часть книги, к которой относится глава */
  part?: string;
  /** служебный раздел (копирайт, оглавление) — без слов в словаре не нуждается */
  aux?: boolean;
  paras: number;
  sents: number;
  words: number;
  chars: number;
}

export interface BookMeta {
  id: string;
  title: string;
  author: string;
  language: string;
  /** Имя файла обложки в public/data/books/<id>/, например "cover.jpg" — или null, если не нашлась. */
  cover: string | null;
  generatedAt: string;
  chapters: ChapterMeta[];
  /** Книга владельца сервиса, доступна всем читателям — не только загрузившему. */
  isPublic: boolean;
  /** Жанр из GENRES в app/lib/books.ts, или null — жанр ещё не проставлен. */
  genre: string | null;
  /** Сложность английского текста из LEVELS, или null — не проставлена. */
  level: string | null;
}

export interface DictEntry {
  /** Часть речи, сокращённо ('сущ.', 'гл.', ...) — может быть пустой строкой. */
  p: string;
  /** Варианты перевода на русский. */
  r: string[];
  /** Начальная форма слова (walked → walk) — только когда сама словоформа изменена. */
  base?: string;
  /**
   * Второй смысл другой частью речи (even: прил. «чётный» — и нареч. «ещё, аж»), когда WikDict
   * ставит его в первую тройку переводов. Только для полосы чтения: в сохранённое слово не
   * попадает, там переводы одной части речи.
   */
  alt?: { p: string; r: string[] };
}

export type Dict = Record<string, DictEntry | undefined>;

/** Что выбрано кликом: абзац, предложение, слово. */
export interface Selection {
  pi: number;
  si: number;
  ti: number;
}

/** Запись библиотеки (public/data/library.json) — сводка по одной книге. */
export interface LibraryBook {
  id: string;
  title: string;
  author: string;
  /** Число глав без служебных разделов (копирайт, оглавление и т.п.). */
  chapters: number;
  /** Число слов без служебных разделов. */
  words: number;
  /** Первая глава для чтения — используется, когда для книги ещё нет сохранённой позиции. */
  firstChapterId: string;
  cover: string | null;
  generatedAt: string;
  isPublic: boolean;
  /** Жанр из GENRES в app/lib/books.ts, или null — жанр ещё не проставлен. */
  genre: string | null;
  /** Сложность английского текста из LEVELS, или null — не проставлена. */
  level: string | null;
}

export type Library = LibraryBook[];

/**
 * Жанр — свободная строка, не колонка-перечисление в базе (см. миграцию 011_book_genre),
 * но список фиксирован здесь (не в app/lib/books.ts — тот тянет node:sqlite и не годится
 * для клиентского бандла), чтобы сортировка библиотеки по жанру (app/page.tsx) знала
 * порядок секций, а не раскладывала их по алфавиту вперемешку с опечатками.
 */
export const GENRES = [
  'Классика',
  'Приключения',
  'Детектив',
  'Фантастика',
  'Ужасы и мистика',
  'Любовный роман',
  'Драма',
  'Юмор',
  'Поэзия и пьесы',
  'Биография и мемуары',
  'История',
  'Философия и эссе',
  'Детская литература',
] as const;
export type Genre = (typeof GENRES)[number];

/**
 * Сложность английского текста для читателя по CEFR, не жанр — отдельная колонка (см.
 * миграцию 012_book_level). Порядок здесь — порядок кнопок-фильтров в библиотеке.
 */
export const LEVELS = ['A2-B1', 'B2', 'C1'] as const;
export type Level = (typeof LEVELS)[number];

/**
 * Сериализуемое (JSON-safe) состояние карточки FSRS — поля совпадают с `CardInput` из ts-fsrs,
 * только `due`/`last_review` хранятся строкой (ISO), а не `Date`: так карточка переживает
 * JSON.stringify/parse при чтении и записи в localStorage без ручной конвертации туда-обратно.
 */
export interface SrsCard {
  due: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  /** State из ts-fsrs: New=0, Learning=1, Review=2, Relearning=3. */
  state: number;
  last_review?: string;
}

/** Слово, сохранённое пользователем «для изучения» — хранится в localStorage, не на сервере. */
export interface SavedWord {
  word: string;
  p: string;
  r: string[];
  /** Начальная форма слова (walked → walk) — только когда сама словоформа изменена. */
  base?: string;
  bookId: string;
  bookTitle: string;
  addedAt: string;
  /**
   * Предложение из книги, в котором слово встретилось при сохранении. В упражнения само не
   * попадает (с 2026-09-11): по нему ИИ понимает, в каком значении составлять предложение для
   * «пропуска» (app/lib/examples.ts). undefined у слов, сохранённых до миграции 016, — тогда
   * значение берётся из перевода по словарю.
   */
  sentence?: string;
  /**
   * Предложение для режима «пропуск в предложении», составленное ИИ под это слово, и перевод
   * слова именно в нём. Пишет только сервер; undefined — ещё не составлено, тренажёр попросит
   * его сам, когда слово дойдёт до очереди.
   */
  example?: string;
  exampleHint?: string;
  /**
   * Мнемоническая подсказка к слову, придуманная ИИ по требованию в режиме «Мнемоника»
   * (app/lib/mnemonics.ts). Пишет только сервер; undefined — ещё не просили. С 2026-09-22 одна
   * на слово для всех (word_mnemonics) и меняется только владельцем из словаря мнемоники.
   */
  mnemonic?: string;
  /**
   * Модель решила, что честного созвучия у слова нет, и подсказку выдумывать не стала
   * (2026-09-22). Тогда mnemonic пуст, но просить подсказку снова не нужно — ответ уже есть.
   */
  mnemonicNone?: true;
  /**
   * Голос этого человека за подсказку: 1 — лайк, -1 — дизлайк (2026-09-22). Только за текущую
   * версию: владелец заменил подсказку — прежний голос к новой не относится.
   */
  mnemonicVote?: 1 | -1;
  /**
   * Перевод уже обновлён ИИ («Актуализировать переводы», translation_choice = 'ai'). Повторная
   * актуализация такие слова пропускает — владелец: обновлять только новые. Пишет только сервер.
   */
  aiTranslated?: true;
  /**
   * Отмечено звёздочкой для режима «Мнемоника» (2026-09-18) — вручную, а не по числу забываний.
   * ISO-метка момента пометки, а не булев флаг: очередь режима сортируется по ней (с 2026-09-22
   * позже помечено — раньше показано). undefined — не помечено.
   */
  starredAt?: string;
  /** Расписание повторений по FSRS. */
  srs: SrsCard;
}

/**
 * Рассказ, составленный ИИ из слов, которые пора повторить (app/lib/stories.ts). Хранится на
 * сервере, а не в браузере: кэш в localStorage один на браузер, а не на аккаунт.
 */
export interface WordStory {
  id: string;
  createdAt: string;
  /** Ключи слов, которые в тексте действительно оказались, — по ним он подсвечивается. */
  words: string[];
  text: string;
  translation: string;
}

/** Ключ — normWord(word), как в Dict: дедуп при повторном добавлении того же слова. */
export type SavedWords = Record<string, SavedWord | undefined>;
