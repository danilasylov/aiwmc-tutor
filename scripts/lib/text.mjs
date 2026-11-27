// Разбиение английского текста на предложения и слова через Intl.Segmenter (Node 24, без зависимостей).

const SENT = new Intl.Segmenter('en', { granularity: 'sentence' });
const WORD = new Intl.Segmenter('en', { granularity: 'word' });

// Аббревиатуры, после которых точка не заканчивает предложение.
const ABBREV =
  /(?:^|[\s"'“‘(])(?:Mr|Mrs|Ms|Dr|St|Jr|Sr|Prof|Rev|Hon|Capt|Col|Gen|Lt|Sgt|Maj|Messrs|Mmes|Esq|No|Vol|Fig|Ch|Ed|Eds|vs|etc|approx|Inc|Ltd|Co|Corp|Ave|Blvd|Rd|Mt|Ft|Sq|Dept|Univ|al)\.$/;
const DOTTED = /(?:i\.e|e\.g|a\.m|p\.m|cf|ibid|viz)\.$/i;
const INITIAL = /(?:^|[\s"'“‘(])[A-Z]\.$/; // инициал: "J." в "J. R. R. Tolkien"

/**
 * Нужно ли приклеить следующий сегмент к текущему.
 * Intl.Segmenter режет по точке даже после "Mr." — чиним эвристикой.
 */
function shouldMerge(current, next) {
  if (!next) return false;
  const cur = current.trimEnd();
  if (!cur) return true;
  // сегмент без единого слова (осколок из кавычек/тире) — не самостоятельное предложение
  if (!/\p{L}/u.test(cur)) return true;
  if (ABBREV.test(cur) || DOTTED.test(cur) || INITIAL.test(cur)) return true;
  // после точки продолжение с маленькой буквы — почти всегда сокращение, а не новое предложение
  if (/[.]["'”’)\]]?$/.test(cur)) {
    const first = next.trimStart()[0];
    if (first && first.toLowerCase() === first && /\p{L}/u.test(first)) return true;
  }
  return false;
}

/** Текст абзаца → массив предложений (строк). */
export function splitSentences(text) {
  const raw = [...SENT.segment(text)].map((s) => s.segment);
  const out = [];
  let buf = '';
  let merges = 0;
  for (let i = 0; i < raw.length; i++) {
    buf += raw[i];
    if (shouldMerge(buf, raw[i + 1]) && merges < 6) {
      merges++;
      continue;
    }
    merges = 0;
    const trimmed = buf.trim();
    if (trimmed) out.push(trimmed);
    buf = '';
  }
  if (buf.trim()) out.push(buf.trim());
  return out;
}

/**
 * Предложение → офсеты слов [[start, end), ...].
 * Офсеты, а не строки: клиент рендерит спаны без повторной токенизации,
 * а id слова остаётся стабильным между сборками.
 */
export function tokenize(sentence) {
  const toks = [];
  for (const seg of WORD.segment(sentence)) {
    if (seg.isWordLike) toks.push([seg.index, seg.index + seg.segment.length]);
  }
  return toks;
}

/** Нормализация словоформы для словаря: нижний регистр, типографские апострофы → обычный. */
export function normWord(w) {
  return w.toLowerCase().replace(/[’‘`]/g, "'").replace(/^'+|'+$/g, '');
}

export function collapseWhitespace(s) {
  return s.replace(/\s+/g, ' ').trim();
}
