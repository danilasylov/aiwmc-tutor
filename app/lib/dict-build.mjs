// Словарь словоформ через офлайн-базу WikDict (переводы английского Wiktionary, EN → RU):
// https://download.wikdict.com/ — CC BY-SA, как исходный Wiktionary.
//
// buildDict(chapters, db) — чистая (не считая уже открытого db) функция: раньше словарь
// строился на всю библиотеку разом (scripts/dict.mjs), теперь — на одну книгу за раз, чтобы
// загрузка одним пользователем не пересобирала словарь для всех остальных. scripts/dict.mjs
// в локальном режиме вызывает buildDict для каждой книги библиотеки и складывает результаты
// в один файл — так локальный однопользовательский поток работает как раньше.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import lemmatizer from 'wink-lemmatizer';
import { normWord } from '../../scripts/lib/text.mjs';
import { censorTranslations, isObscene, OBSCENE_NOTE } from './profanity.mjs';

export { DICT_VERSION } from './dict-version.mjs';

const WIKDICT_URL = 'https://download.wikdict.com/dictionaries/sqlite/2/en-ru.sqlite3';

// score в simple_translation резко бимодален: шумовые/редкие переводы сидят у 0-20,
// нормальные словарные — от ~100. Отсекаем шум порогом, а не как попало.
const MIN_SCORE = 50;
// сколько вариантов перевода показывать в карточке слова
const MAX_VARIANTS = 3;
// и сколько — у второго смысла другой частью речи
const MAX_ALT_VARIANTS = 2;

const POS_RU = {
  Noun: 'сущ.',
  Verb: 'гл.',
  Adjective: 'прил.',
  Adverb: 'нареч.',
  Pronoun: 'мест.',
  Preposition: 'предл.',
  Conjunction: 'союз',
  Interjection: 'межд.',
  Numeral: 'числ.',
  Number: 'числ.',
  Determiner: 'опред.',
  Proper_noun: 'собств.',
  Particle: 'част.',
  Postposition: 'послелог',
};

/** По умолчанию файл WikDict лежит в каталоге wikdict проекта. */
export function wikdictPath() {
  return resolve(/* turbopackIgnore: true */ process.env.WIKDICT_PATH ?? 'wikdict/en-ru.sqlite3');
}

/** Скачивает базу, если её ещё нет на диске. */
export async function ensureWikdict() {
  const dbPath = wikdictPath();
  if (existsSync(dbPath)) return;
  console.log(`Скачиваю словарь WikDict (en→ru, ~20 МБ): ${WIKDICT_URL}`);
  mkdirSync(dirname(dbPath), { recursive: true });
  const res = await fetch(WIKDICT_URL);
  if (!res.ok) throw new Error(`Не удалось скачать словарь WikDict: HTTP ${res.status}`);
  writeFileSync(dbPath, Buffer.from(await res.arrayBuffer()));
}

/** В файле WikDict индексов нет — без них поиск стал бы полным перебором таблицы на 100k+
 * строк. Создаются один раз (локально или на этапе сборки образа), в саму книгу не попадают. */
export function createIndexes(db) {
  db.exec('CREATE INDEX IF NOT EXISTS idx_simple_written_rep ON simple_translation(written_rep)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_translation_written_rep ON translation(written_rep)');
}

export function openWikdict({ readOnly = true } = {}) {
  return new DatabaseSync(wikdictPath(), { readOnly });
}

/**
 * Убираем остатки викиразметки ([[голос|голоса]] → голоса, [[идти́]] → идти́) до того,
 * как делим строку по "|" — иначе пайп внутри самой ссылки ломает разбор на варианты.
 */
function cleanWikiLinks(s) {
  return s.replace(/\[\[([^\]|]*)(?:\|([^\]]*))?\]\]/g, (_, target, display) => display ?? target);
}

/** Все варианты, как их отдаёт WikDict, — в том числе нецензурные. */
function splitRaw(s) {
  return cleanWikiLinks(String(s))
    .split('|')
    .map((v) => v.trim())
    .filter(Boolean);
}

/** Нецензурные варианты (у show off «выёбываться») не попадают в словарь — см. profanity.mjs. */
function splitVariants(s) {
  return splitRaw(s).filter((v) => !isObscene(v));
}

/** «ви́деть» и «видеть» — один перевод: WikDict пишет одно и то же слово то с ударением, то без. */
function variantKey(v) {
  return v.normalize('NFD').replace(/́/g, '').normalize('NFC').toLowerCase();
}

const hasStress = (v) => v.normalize('NFD').includes('́');

/**
 * Часть речи перевода по его русской форме: инфинитив — глагол, как бы ни была подписана статья.
 * Пометке в WikDict верить нельзя: смыслы-глаголы у work («работать») и lead («вести») лежат в
 * статьях __Noun__, и по пометке worked оставался без перевода, а work показывал «труд, работать».
 * Существительные и наречия на гласную + «ть» и на «чь» перечислены поимённо — их немного.
 */
const INFINITIVE = /(?:[аеиоуыэюя]ть(?:ся)?|чь(?:ся)?)$/;
const NOT_INFINITIVE = new Set([
  'мать', 'рать', 'знать', 'стать', 'печать', 'благодать', 'кровать', 'гать', 'сеть', 'плеть',
  'клеть', 'треть', 'нить', 'прыть', 'суть', 'путь', 'жуть', 'ртуть', 'муть', 'плоть', 'ломоть',
  'коготь', 'ноготь', 'локоть', 'деготь', 'копоть', 'похоть', 'память', 'опять', 'вспять', 'пять',
  'девять', 'десять', 'ночь', 'полночь', 'дочь', 'речь', 'желчь', 'дичь', 'мелочь', 'сволочь',
  'горечь',
]);

function looksLikeInfinitive(v) {
  const first = variantKey(v).split(/\s+/)[0].replace(/ё/g, 'е').replace(/[^а-я-]/g, '');
  return INFINITIVE.test(first) && !NOT_INFINITIVE.has(first) && !first.endsWith('дцать');
}

/**
 * Какие части речи допустимы для леммы, найденной данным лемматизатором. Лемматизатор глаголов
 * сводит stared к star, и прежде stared переводился «звездой»: у star нет глагольных статей,
 * но перевод брался из любой. Теперь лемма, найденная как глагол, читается только глаголом.
 * Числительные идут с существительными — thousands → thousand.
 */
const LEMMA_READINGS = [
  [new Set(['Verb']), lemmatizer.verb],
  [new Set(['Noun', 'Proper_noun', 'Numeral', 'Number']), lemmatizer.noun],
  [new Set(['Adjective']), lemmatizer.adjective],
];

/**
 * Второе слово фразы обязано быть частицей/предлогом из закрытого списка — без этого в выборку
 * попадает вообще любое устойчивое словосочетание из WikDict ("in fact", "the end", "at all"),
 * а не только фразовые глаголы. Третье слово (для "put up with", "look forward to") — из более
 * узкого списка предлогов, которыми такие тройки обычно завершаются.
 */
const PARTICLES = new Set([
  'up', 'down', 'in', 'out', 'on', 'off', 'away', 'back', 'over', 'through', 'about', 'around',
  'along', 'forward', 'aside', 'apart', 'together', 'across', 'ahead', 'behind', 'under', 'past',
  'by', 'with', 'for', 'into', 'upon',
]);
const TRIGRAM_TAILS = new Set(['with', 'to', 'for', 'of', 'into', 'upon', 'about']);

/**
 * Соседние слова считаем частью потенциального фразового глагола, только если между ними в
 * тексте нет ничего, кроме пробела — "give, up" через запятую фразой не является, даром что
 * токены идут подряд.
 */
function tokensAdjacent(text, [, aEnd], [bStart]) {
  return text.slice(aEnd, bStart).trim() === '';
}

/**
 * Голова фразового глагола почти всегда — глагол в личной форме (looked, giving), а частицы
 * после него (up, off, with...) не спрягаются — лемматизируем только первое слово, и только
 * как глагол (не как сущ./прил.).
 */
function verbLemma(word) {
  const lemma = lemmatizer.verb(word);
  return lemma && lemma !== word ? lemma : word;
}

/**
 * @typedef {{p: string, r: string[], base?: string, alt?: {p: string, r: string[]}}} DictEntry
 *
 * @param {Array<{aux?: boolean, paras: Array<{sents: Array<{text: string, toks: [number,number][]}>}>}>} chapters
 * @param {import('node:sqlite').DatabaseSync} db
 * @returns {{dict: Record<string, DictEntry>, stats: {words: number, direct: number, lemma: number, phrases: number, phraseCandidates: number}}}
 */
export function buildDict(chapters, db) {
  const simpleStmt = db.prepare(
    'SELECT trans_list, rel_importance FROM simple_translation WHERE written_rep = ? AND max_score >= ?'
  );
  const rowsStmt = db.prepare(
    'SELECT rowid AS id, lexentry, trans_list, score FROM translation WHERE written_rep = ? AND is_good = 1 AND score >= ?'
  );

  /**
   * Статья слова. ranked — переводы в порядке рейтинга WikDict, но вперемешку по всем частям
   * речи: у want это «хотеть | бедность | желание», и прежний словарь так и показывал.
   * groups — те же переводы, разложенные по частям речи из построчной таблицы translation.
   * rel — насколько заметна статья в Викисловаре; по нему лемма соревнуется с точной формой.
   */
  const heads = new Map();
  function head(word) {
    if (heads.has(word)) return heads.get(word);
    const simple = simpleStmt.get(word, MIN_SCORE);
    let info = null;
    if (simple) {
      const groups = new Map();
      for (const row of rowsStmt.all(word, MIN_SCORE)) {
        const parts = String(row.lexentry).split('__');
        const rowPos = parts.length >= 3 ? parts[parts.length - 2] : '';
        if (!POS_RU[rowPos]) continue;
        for (const v of splitRaw(row.trans_list)) {
          const pos = rowPos !== 'Verb' && looksLikeInfinitive(v) ? 'Verb' : rowPos;
          let group = groups.get(pos);
          if (!group) groups.set(pos, (group = { pos, items: [], keys: new Set(), censored: false }));
          // группа заводится и ради нецензурного варианта: если приличных в ней не окажется,
          // слово получит пометку «нецензурная брань» с правильной частью речи
          if (isObscene(v)) {
            group.censored = true;
            continue;
          }
          group.items.push({ v, score: Number(row.score), id: Number(row.id) });
          group.keys.add(variantKey(v));
        }
      }
      info = { word, ranked: splitVariants(simple.trans_list), rel: Number(simple.rel_importance) || 0, groups };
    }
    heads.set(word, info);
    return info;
  }

  /** Переводы одной части речи: сначала в порядке рейтинга, дальше — по score статьи. */
  function variantsOf(h, group) {
    const out = [];
    const at = new Map();
    const add = (v) => {
      const k = variantKey(v);
      if (!at.has(k)) {
        at.set(k, out.length);
        out.push(v);
      } else if (hasStress(v) && !hasStress(out[at.get(k)])) {
        out[at.get(k)] = v;
      }
    };
    for (const v of h.ranked) if (group.keys.has(variantKey(v))) add(v);
    for (const item of [...group.items].sort((a, b) => b.score - a.score || a.id - b.id)) add(item.v);
    return out;
  }

  /**
   * Прочтение статьи в допустимых частях речи (null — в любых). Часть речи выбирается голосами
   * переводов рейтинга с весом 1/место: первый перевод весит больше второго, но не перевешивает
   * всех остальных разом. Проверено на «Преступлении и наказании»: если первый перевод решает
   * один, go становится «го», hold — «трюм», please — «доставлять удовольствие». При линейном
   * весе таких ошибок меньше, а там, где ошибается он сам (live, like, own), нужный смысл
   * показывает alt.
   * votes = 0 — ни один перевод рейтинга не попал в допустимые части речи: так лемма even
   * пыталась прочитать evening как «выравнивать».
   */
  function reading(h, allowed) {
    const groups = [...h.groups.values()].filter((g) => allowed === null || allowed.has(g.pos));
    if (groups.length === 0) return null;
    const votes = new Map();
    let firstPos = null;
    h.ranked.forEach((v, i) => {
      const k = variantKey(v);
      const owners = groups.filter((g) => g.keys.has(k)).map((g) => g.pos);
      if (owners.length && firstPos === null) firstPos = owners;
      for (const pos of owners) votes.set(pos, (votes.get(pos) ?? 0) + 1 / (i + 1));
    });
    const ordered = [...votes.entries()].sort((a, b) => b[1] - a[1]);
    let primary;
    if (ordered.length) {
      const tied = ordered.filter(([, n]) => Math.abs(n - ordered[0][1]) < 1e-9).map(([pos]) => pos);
      primary = tied.find((pos) => firstPos.includes(pos)) ?? tied[0];
    } else {
      // группа без приличных вариантов проигрывает любой другой, у которой они есть
      const best = (g) => (g.items.length ? Math.max(...g.items.map((item) => item.score)) : -1);
      primary = groups.sort((a, b) => best(b) - best(a))[0].pos;
    }
    let r = variantsOf(h, h.groups.get(primary)).slice(0, MAX_VARIANTS);
    if (r.length === 0 && h.groups.get(primary).censored) r = [OBSCENE_NOTE];

    // Второй смысл — другая часть речи, чей перевод WikDict ставит в первую тройку (even:
    // прил. «чётный» и нареч. «ещё»). Без повтора тех же слов под другой пометкой: у you
    // «вы» записано и местоимением, и определителем, и второй раз оно ничего не объясняет.
    const top = new Set(h.ranked.slice(0, MAX_VARIANTS).map(variantKey));
    const shown = new Set(r.map(variantKey));
    let alt;
    for (const [pos] of ordered) {
      const group = h.groups.get(pos);
      if (pos === primary || ![...top].some((k) => group.keys.has(k))) continue;
      const altR = variantsOf(h, group)
        .filter((v) => !shown.has(variantKey(v)))
        .slice(0, MAX_ALT_VARIANTS);
      if (altR.length) {
        alt = { p: POS_RU[pos], r: altR };
        break;
      }
    }
    const total = [...votes.values()].reduce((a, b) => a + b, 0);
    return { votes: total, entry: alt ? { p: POS_RU[primary], r, alt } : { p: POS_RU[primary], r } };
  }

  /**
   * Лемма против точной формы. Прежде лемма бралась всегда, когда находилась, — и eyes
   * становился «глазом», но ground — «молоть» (← grind), clothes — «облачать» (← clothe),
   * feeling — «думать» (← feel), evening — «чётный» (← even). Теперь у формы и у леммы
   * сравнивается вес статьи в Викисловаре: said (0.63) уступает say (1.93), а у clothes (1.22)
   * своя статья весомее clothe (0.70). Лемма без единого голоса в допустимых частях речи
   * берётся, только если у самой формы статьи нет вовсе.
   */
  function findEntry(word) {
    const allowedByLemma = new Map();
    for (const [allowed, lemmatize] of LEMMA_READINGS) {
      const lemma = lemmatize(word);
      if (!lemma || lemma === word || !head(lemma)) continue;
      const set = allowedByLemma.get(lemma) ?? new Set();
      for (const pos of allowed) set.add(pos);
      allowedByLemma.set(lemma, set);
    }
    let best = null;
    for (const [lemma, allowed] of allowedByLemma) {
      const h = head(lemma);
      const found = reading(h, allowed);
      if (!found) continue;
      const voiced = found.votes > 0;
      const bestVoiced = best !== null && best.found.votes > 0;
      if (best === null || (voiced && !bestVoiced) || (voiced === bestVoiced && h.rel > best.h.rel)) {
        best = { h, found };
      }
    }

    const own = head(word);
    const direct = own ? reading(own, null) : null;
    if (best && (!direct || (best.found.votes > 0 && best.h.rel >= own.rel))) {
      return { entry: { ...best.found.entry, base: best.h.word }, via: 'lemma' };
    }
    if (direct) return { entry: direct.entry, via: 'direct' };
    return null;
  }

  // --- сбор уникальных словоформ по главам этой книги (служебные главы не тянем) ---------
  const words = new Set();
  /** ключ фразы в базовой форме (look up) → словоформы, которыми её голова встретилась в тексте */
  const phraseHeads = new Map();
  const addPhrase = (key, surface) => {
    const set = phraseHeads.get(key) ?? new Set();
    set.add(surface);
    phraseHeads.set(key, set);
  };
  for (const ch of chapters) {
    if (ch.aux) continue;
    for (const p of ch.paras) {
      for (const s of p.sents) {
        const toks = s.toks;
        for (let i = 0; i < toks.length; i++) {
          const [a, b] = toks[i];
          const w = normWord(s.text.slice(a, b));
          if (w && /\p{L}/u.test(w)) words.add(w);

          if (i + 1 >= toks.length || !tokensAdjacent(s.text, toks[i], toks[i + 1])) continue;
          const w2 = normWord(s.text.slice(...toks[i + 1]));
          if (!PARTICLES.has(w2)) continue;
          const phraseHead = verbLemma(w);
          addPhrase(`${phraseHead} ${w2}`, w);
          if (i + 2 < toks.length && tokensAdjacent(s.text, toks[i + 1], toks[i + 2])) {
            const w3 = normWord(s.text.slice(...toks[i + 2]));
            if (TRIGRAM_TAILS.has(w3)) addPhrase(`${phraseHead} ${w2} ${w3}`, w);
          }
        }
      }
    }
  }

  // --- поиск -----------------------------------------------------------------------------
  const dict = {};
  let direct = 0;
  let viaLemma = 0;
  for (const w of words) {
    const found = findEntry(w);
    if (!found) continue;
    dict[w] = found.entry;
    if (found.via === 'direct') direct++;
    else viaLemma++;
  }

  // фразовые глаголы (look up, give in, put up with...) — ключ уже в базовой форме головного
  // глагола, ищем точным совпадением, без лемма-фолбэка (WikDict хранит фразы только так)
  let phrases = 0;
  for (const [key, surfaces] of phraseHeads) {
    const row = simpleStmt.get(key, MIN_SCORE);
    const r = row ? censorTranslations(splitRaw(row.trans_list)).slice(0, MAX_VARIANTS) : [];
    if (r.length === 0) continue;
    const entry = { p: 'фраз. гл.', r };
    dict[key] = entry;
    phrases++;
    // Читалка (app/lib/phrase.ts) сводит голову фразы к базовой форме через dict[слово].base.
    // Раньше base у глагольной формы был всегда, теперь точная форма может выиграть у леммы
    // (building осталось «зданием», а не build) — и «building up» перестало бы находиться.
    // Такой голове кладём фразу ещё и под её собственным ключом.
    const tail = key.slice(key.indexOf(' '));
    for (const w of surfaces) {
      const alias = (dict[w]?.base ?? w) + tail;
      if (!(alias in dict)) dict[alias] = { ...entry, base: key };
    }
  }

  return {
    dict,
    stats: { words: words.size, direct, lemma: viaLemma, phrases, phraseCandidates: phraseHeads.size },
  };
}
