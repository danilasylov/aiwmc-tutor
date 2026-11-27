import { one, run } from './db';
import { getRaw, putRaw, removeDir } from './storage';
import { audioKey, audioStorageKey } from './word-key';

/**
 * Произношение отдельного слова записью живого голоса — с Викисклада.
 *
 * Зачем вообще: встроенный в браузер синтез (app/lib/speech.ts) на Windows говорит голосом
 * Microsoft David, и слушать его тяжело. Для *отдельного слова* синтез не нужен в принципе —
 * ровно так же поступают словари Cambridge и Oxford: там лежит запись человека. На Викискладе
 * такие записи есть в двух видах, и брать надо оба:
 *
 *   1. «En-us-<слово>.ogg» — старое соглашение Викисловаря, американское произношение;
 *   2. «LL-Q1860 (eng)-<диктор>-<слово>.wav» — проект Lingua Libre, имя диктора угадать нельзя,
 *      поэтому только через поиск.
 *
 * **Голос всюду женский — это требование владельца, и порядок источников держится на нём.**
 * Набор «En-us-*» идёт первым не только потому, что это одно попадание в один запрос: он
 * измерен женским целиком (16 файлов из 16, 188–267 Гц). У Lingua Libre дикторы разного пола,
 * поэтому оттуда берутся только женские голоса — список и замеры у FEMALE_SPEAKERS ниже.
 * На выборке из 40 слов: 33 из набора En-us, ещё 2 женским голосом Lingua Libre, 5 остаются
 * синтезу (женскому — см. PREFERRED_VOICES в speech.ts). Итого 88% живым женским голосом.
 *
 * Замер на выборке из двадцати слов: по первому соглашению нашлось 15, все пять промахов
 * (evening, look, pavement, stared, anxiously) нашлись во втором — то есть покрытие
 * словоформ, которые реально кликают в книге, близко к сплошному. Имён собственных это не
 * касается: «raskolnikov» не записывал никто, и такие слова остаются на синтезе.
 *
 * Отдавать наружу оригинал не нужно и не стоит: Викисклад сам делает из каждой звуковой
 * записи производный mp3 (замер: wav 91 КБ → mp3 21 КБ), и берём мы именно его. Это снимает
 * сразу две проблемы — размер и Safari, который к Ogg Vorbis относится ненадёжно, а mp3
 * играет везде.
 *
 * Файл проксируется через себя, а не отдаётся ссылкой на upload.wikimedia.org: так IP
 * читателя не уходит третьей стороне и политику обработки данных трогать не приходится.
 * Наружу ходит только сервер и только со словом — ни идентификатора, ни книги, ничего, по
 * чему запрос можно связать с человеком (та же граница, что у ai-engine).
 *
 * Лицензия записей — CC BY-SA, поэтому упоминание Викисловаря стоит там же, где упоминание
 * WikDict (обзор, /legal, «Документы и права» в /account).
 */

const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';

/**
 * Wikimedia просит представляться, и по её правилам запрос без внятного User-Agent могут
 * отвергнуть. Заголовок обязан быть чистым ASCII: значение заголовка — ByteString, кириллица
 * в нём роняет ответ (та же грабля, что была с Content-Disposition в выгрузке учеников — сама
 * выгрузка убрана 2026-09-14, но правило про ByteString в заголовках осталось).
 */
const USER_AGENT = 'AIWMC-Tutor/1.0 parallel-reader';

/** Отрицательный ответ перепроверяем через два месяца: записи добавляют постоянно. */
const RECHECK_MS = 60 * 24 * 60 * 60 * 1000;

const API_TIMEOUT_MS = 5000;
const FILE_TIMEOUT_MS = 8000;
/** Слово длиной в секунду весит десятки килобайт; мегабайт — это уже не слово. */
const MAX_FILE_BYTES = 1024 * 1024;

/** Викидата-код английского языка: из него собрано имя файлов Lingua Libre. */
const LINGUA_LIBRE_PREFIX = 'LL-Q1860 (eng)-';

type Resolved =
  | { status: 'found'; title: string; mp3: string }
  /** Викисклад ответил и записи нет — это знание, его стоит запомнить. */
  | { status: 'missing' }
  /** Спросить не вышло: сеть, таймаут, кончился минутный лимит. Не запоминаем. */
  | { status: 'unavailable' };

/**
 * Викисклад — чужой бесплатный сервис, и ходить в него надо вежливо. Пачка из двадцати
 * быстрых запросов подряд без заголовка выше действительно получила девять отказов 429
 * (что из двух сработало — темп или User-Agent — не проверялось; исправлено и то и другое).
 * Поэтому всё, что уходит наружу, идёт одной очередью с паузой и общим потолком в минуту.
 *
 * **Загрузка самого mp3 — тоже.** Сначала она шла мимо очереди «это же CDN с готовым файлом»,
 * и это неверно: пятнадцать быстрых загрузок подряд с upload.wikimedia.org дали 429 на
 * четырёх последних — замерено при отборе дикторов. Отказ приходит страницей HTML вместо
 * звука, то есть без этой очереди слово молча уходило бы в синтез.
 */
const MIN_GAP_MS = 200;
const MAX_API_CALLS_PER_MINUTE = 90;

let queue: Promise<unknown> = Promise.resolve();
let windowStart = 0;
let usedInWindow = 0;

function hasBudget(): boolean {
  const now = Date.now();
  if (now - windowStart > 60_000) {
    windowStart = now;
    usedInWindow = 0;
  }
  return usedInWindow < MAX_API_CALLS_PER_MINUTE;
}

function schedule<T>(task: () => Promise<T>): Promise<T> {
  usedInWindow += 1;
  const next = queue.then(async () => {
    await new Promise((resolve) => setTimeout(resolve, MIN_GAP_MS));
    return task();
  });
  // Очередь не должна обрываться на первой же ошибке — гасим её здесь, вызывающий получит свою.
  queue = next.catch(() => undefined);
  return next;
}

async function commonsApi(params: Record<string, string>): Promise<Record<string, unknown> | null> {
  const query = new URLSearchParams({ format: 'json', formatversion: '2', ...params });
  return schedule(async () => {
    try {
      const response = await fetch(`${COMMONS_API}?${query}`, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(API_TIMEOUT_MS),
        cache: 'no-store',
      });
      if (!response.ok) {
        console.warn(`[word-audio] Викисклад ответил ${response.status}`);
        return null;
      }
      return (await response.json()) as Record<string, unknown>;
    } catch (error) {
      console.warn('[word-audio] не удалось спросить Викисклад:', error);
      return null;
    }
  });
}

interface Derivative {
  src?: unknown;
  type?: unknown;
}

interface VideoInfo {
  url?: unknown;
  derivatives?: unknown;
}

interface CommonsPage {
  title?: unknown;
  missing?: unknown;
  videoinfo?: unknown;
}

function pages(data: Record<string, unknown> | null): CommonsPage[] {
  const query = data?.query as Record<string, unknown> | undefined;
  const list = query?.pages;
  return Array.isArray(list) ? (list as CommonsPage[]) : [];
}

/**
 * Готовый mp3 для файла Викисклада. Производные (derivatives) отдаёт модуль TimedMediaHandler
 * — тот же, что показывает плеер на странице файла, — и для звука там всегда есть audio/mpeg.
 * Собирать адрес производного файла руками по шаблону нельзя: он зависит от внутреннего
 * хэш-пути, и ошибка в нём выглядит как «записи нет» (проверено — 404 на самодельном адресе
 * при живом файле).
 *
 * null здесь значит «файла нет или у него нет mp3»; отличить это от сетевого сбоя вызывающий
 * не может, поэтому сбои отсекаются выше — commonsApi() возвращает null и на них тоже, а
 * resolveAudio() смотрит, был ли вообще ответ.
 */
function mp3From(page: CommonsPage): string | null {
  if (page.missing === true) return null;
  const info = (Array.isArray(page.videoinfo) ? page.videoinfo[0] : null) as VideoInfo | null;
  if (!info) return null;
  const derivatives = Array.isArray(info.derivatives) ? (info.derivatives as Derivative[]) : [];
  for (const derivative of derivatives) {
    if (typeof derivative?.src === 'string' && String(derivative.type ?? '').startsWith('audio/mpeg')) {
      return derivative.src;
    }
  }
  // Исходник и так mp3 — производных для него не делают.
  if (typeof info.url === 'string' && /\.mp3(\?|$)/i.test(info.url)) return info.url;
  return null;
}

async function fileInfo(title: string): Promise<CommonsPage | null> {
  const data = await commonsApi({
    action: 'query',
    prop: 'videoinfo',
    viprop: 'url|derivatives',
    titles: title,
  });
  if (!data) return null;
  return pages(data)[0] ?? null;
}

function escapeRe(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Дикторы-женщины. Владелец попросил, чтобы голос всюду был женским, и список получен
 * **замером**, а не по именам: у каждого диктора скачано по три записи, посчитана медианная
 * частота основного тона (автокорреляция по озвученным кадрам), женский голос — 165–255 Гц,
 * мужской — 85–155. Результаты, чтобы их не перемеряли заново:
 *
 *   Sravani Jampana 213 · Baswameenakshi 213 · Naomi Persephone Amethyst 208 ·
 *   Rachlel 198 · Nattes à chat 188 · She animates 188   — женские;
 *   GonFreeaks 116 · Back ache 113 · Persent101 112 · Grendelkhan 109 · Qwertygiy 109 ·
 *   Wodencafe 98 · Arlo Barnes 94 · Vealhurl 142 (разброс 124–176)   — мужские.
 *
 * Именно поэтому список нельзя пополнять «на глаз»: Grendelkhan и Vealhurl стояли здесь как
 * предпочтительные ровно до замера — оба оказались мужскими. Новый диктор добавляется только
 * после того, как его записи измерены тем же способом.
 *
 * Порядок — по покрытию (на выборке из 40 слов Nattes à chat нашлась у 30, Naomi у 26), чтобы
 * голос как можно реже менялся с одной женщины на другую.
 */
const FEMALE_SPEAKERS = [
  'Nattes à chat',
  'Naomi Persephone Amethyst (NaomiAmethyst)',
  'She animates',
  'Rachlel',
  'Sravani Jampana',
  'Baswameenakshi',
];

/** Имя диктора внутри имени файла Lingua Libre; слово — последний кусок перед расширением. */
const LL_SPEAKER = /^File:LL-Q1860 \(eng\)-(.+)-[^-]+\.(?:wav|ogg|oga|flac|mp3)$/i;

function isFemaleSpeaker(speaker: string): boolean {
  return FEMALE_SPEAKERS.some((name) => name.toLowerCase() === speaker.toLowerCase());
}

/**
 * Годится ли уже сохранённый файл. Нужно для строк, записанных до перехода на женские голоса:
 * они указывают на мужского диктора, и вместо миграции такая строка просто перерешается при
 * первом обращении. Набор «En-us-*» проверять не нужно — он измерен целиком женским
 * (16 файлов из 16, 188–267 Гц), см. комментарий у resolveAudio().
 */
function acceptableFile(file: string): boolean {
  if (file.startsWith('File:En-us-')) return true;
  const match = LL_SPEAKER.exec(file);
  return match !== null && isFemaleSpeaker(match[1]);
}

/**
 * Поиск записи Lingua Libre. Имя диктора в середине имени файла произвольное, поэтому
 * догадаться нельзя — только искать. Совпадение проверяем по строгому шаблону, а не по
 * вхождению: иначе на «look» приедет «look-see» и «look up to», а на «ground» — «ground
 * squirrel». Из оставшихся берём женский голос по порядку FEMALE_SPEAKERS, а при равенстве —
 * по алфавиту: выбор должен быть устойчивым, слово обязано звучать одинаково сегодня и через
 * месяц.
 */
async function linguaLibreTitle(word: string): Promise<string | null | 'unavailable'> {
  const data = await commonsApi({
    action: 'query',
    list: 'search',
    srnamespace: '6',
    srlimit: '20',
    srsearch: `intitle:"(eng)-" intitle:"${word}"`,
  });
  if (!data) return 'unavailable';
  const query = data.query as Record<string, unknown> | undefined;
  const hits = Array.isArray(query?.search) ? (query.search as { title?: unknown }[]) : [];
  // Группа — имя диктора: «.+» жадная, но хвост «-<слово>.<расширение>» заставляет её
  // отступить ровно до него, поэтому имена с дефисами и пробелами («Back ache») берутся целиком.
  const shape = new RegExp(
    `^File:${escapeRe(LINGUA_LIBRE_PREFIX)}(.+)-${escapeRe(word)}\\.(wav|ogg|oga|flac|mp3)$`,
    'i'
  );
  const found = hits
    .map((hit) => shape.exec(String(hit?.title ?? '')))
    .filter((match): match is RegExpExecArray => match !== null)
    .map((match) => ({ title: match[0], speaker: match[1] }))
    // Мужскую запись не берём вовсе — не «ставим ниже», а отбрасываем. Синтез женским голосом
    // лучше, чем чужой мужской посреди женских: на выборке из 40 слов так остаётся 5 без
    // записи (attendance, exceptionally, stared, anxiously, pavement), и они уходят в синтез.
    .filter((item) => isFemaleSpeaker(item.speaker));
  const rank = (speaker: string) =>
    FEMALE_SPEAKERS.findIndex((name) => name.toLowerCase() === speaker.toLowerCase());
  found.sort((a, b) => rank(a.speaker) - rank(b.speaker) || a.title.localeCompare(b.title));
  return found[0]?.title ?? null;
}

async function resolveAudio(word: string): Promise<Resolved> {
  if (!hasBudget()) return { status: 'unavailable' };

  // Сначала соглашение Викисловаря: это прямое попадание в один запрос и именно американское
  // произношение, которому в остальном приложении соответствует lang='en-US'.
  const direct = await fileInfo(`File:En-us-${word}.ogg`);
  if (direct) {
    const mp3 = mp3From(direct);
    if (mp3) return { status: 'found', title: `File:En-us-${word}.ogg`, mp3 };
  }

  const fallback = await linguaLibreTitle(word);
  if (fallback === 'unavailable') return { status: 'unavailable' };
  if (!fallback) {
    // Ответ получен обоими запросами, записи нет — это «missing», а не сбой, только если
    // первый запрос тоже дошёл. Иначе слово рискует получить отрицательную отметку из-за
    // одной неудачной минуты.
    return direct ? { status: 'missing' } : { status: 'unavailable' };
  }

  const page = await fileInfo(fallback);
  if (!page) return { status: 'unavailable' };
  const mp3 = mp3From(page);
  return mp3 ? { status: 'found', title: fallback, mp3 } : { status: 'missing' };
}

async function download(url: string): Promise<Buffer | null> {
  return schedule(async () => {
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(FILE_TIMEOUT_MS),
      cache: 'no-store',
    });
    if (!response.ok) {
      console.warn(`[word-audio] файл не скачался: ${response.status}`);
      return null;
    }
    const declared = Number(response.headers.get('content-length') ?? 0);
    if (declared > MAX_FILE_BYTES) {
      console.warn(`[word-audio] файл слишком большой: ${declared} байт`);
      return null;
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    return bytes.length > 0 && bytes.length <= MAX_FILE_BYTES ? bytes : null;
  } catch (error) {
    console.warn('[word-audio] файл не скачался:', error);
    return null;
  }
  });
}

function remember(word: string, file: string | null): void {
  run(
    `INSERT INTO word_audio (word, file, checked_at) VALUES (?, ?, ?)
     ON CONFLICT(word) DO UPDATE SET file = excluded.file, checked_at = excluded.checked_at`,
    word,
    file,
    new Date().toISOString()
  );
}

/**
 * Один и тот же поход на Викисклад на несколько одновременных запросов: два читателя,
 * кликнувших новое слово в одну секунду, не должны спрашивать дважды.
 */
const inFlight = new Map<string, Promise<AudioFile | null>>();

export interface AudioFile {
  bytes: Buffer;
  /** Название файла на Викискладе — для заголовка ответа и атрибуции. */
  file: string;
}

/**
 * Готовая запись слова или null, если её нет (и тогда клиент произносит слово синтезом).
 * Сеть дёргается только когда файла нет на диске и в базе нет свежего ответа.
 */
export async function getWordAudio(raw: string): Promise<AudioFile | null> {
  const word = audioKey(raw);
  if (!word) return null;

  const row = one('SELECT file, checked_at FROM word_audio WHERE word = ?', word);
  const storageKey = audioStorageKey(word);

  // Строка, записанная до перехода на женские голоса, указывает на мужского диктора. Миграции
  // для этого не нужно: acceptableFile() отсеивает такую строку здесь, слово перерешается, а
  // если женской записи для него нет — ниже ляжет отрицательный ответ и включится синтез.
  if (row?.file && acceptableFile(String(row.file))) {
    const bytes = getRaw(storageKey);
    if (bytes) return { bytes, file: String(row.file) };
    // Строка есть, файла нет: хранилище чистили руками или запись не долетела. Скачаем заново.
  } else if (row && !row.file) {
    const checked = Date.parse(String(row.checked_at));
    if (Number.isFinite(checked) && Date.now() - checked < RECHECK_MS) return null;
  }

  const running = inFlight.get(word);
  if (running) return running;

  const task = (async (): Promise<AudioFile | null> => {
    const resolved = await resolveAudio(word);
    if (resolved.status === 'unavailable') return null;
    if (resolved.status === 'missing') {
      // Файл мог остаться от прежнего ответа — например, записанный мужским голосом до
      // перехода на женские. Отрицательный ответ означает, что играть его больше не будут,
      // так что и лежать ему незачем: иначе он навсегда останется мусором в хранилище.
      removeDir(storageKey);
      remember(word, null);
      return null;
    }
    const bytes = await download(resolved.mp3);
    // Скачать не вышло — отрицательную отметку не ставим: файл-то есть.
    if (!bytes) return null;
    putRaw(storageKey, bytes);
    remember(word, resolved.title);
    return { bytes, file: resolved.title };
  })().finally(() => {
    inFlight.delete(word);
  });

  inFlight.set(word, task);
  return task;
}
