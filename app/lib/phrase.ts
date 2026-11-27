import { normWord } from './data';
import type { Dict, DictEntry, Sentence } from './types';

export interface PhraseMatch {
  /** Индексы токенов предложения, входящих в фразу, по возрастанию. */
  tokenIndices: number[];
  /** Ключ, по которому фраза найдена в словаре (совпадает с ключом в dict.json). */
  phrase: string;
  entry: DictEntry;
}

/** Между токенами — только пробел (не запятая/тире): "give, up" фразой не считается. */
function tokensAdjacent(sentence: Sentence, i: number, j: number): boolean {
  const [, aEnd] = sentence.toks[i];
  const [bStart] = sentence.toks[j];
  return sentence.text.slice(aEnd, bStart).trim() === '';
}

function wordAt(sentence: Sentence, i: number): string {
  const [a, b] = sentence.toks[i];
  return sentence.text.slice(a, b);
}

/** Голову фразы (первое слово) сводим к базовой форме — так же, как это уже сделано в dict.json. */
function headKey(dict: Dict, sentence: Sentence, i: number): string {
  const word = normWord(wordAt(sentence, i));
  return dict[word]?.base ?? word;
}

/**
 * Ищет, входит ли кликнутый токен ti в известный фразовый глагол (look up, put up with...) —
 * пробует все позиции токена внутри фразы длиной 2 и 3 слова, предпочитая более длинное
 * совпадение. Возвращает null, если словарь не знает такой фразы вокруг этого слова.
 */
export function findPhrase(dict: Dict, sentence: Sentence, ti: number): PhraseMatch | null {
  const n = sentence.toks.length;
  const candidates = [
    [ti, ti + 1, ti + 2],
    [ti - 1, ti, ti + 1],
    [ti - 2, ti - 1, ti],
    [ti, ti + 1],
    [ti - 1, ti],
  ].filter((idx) => idx[0] >= 0 && idx[idx.length - 1] < n);

  for (const idx of candidates) {
    let adjacent = true;
    for (let k = 1; k < idx.length && adjacent; k++) {
      adjacent = tokensAdjacent(sentence, idx[k - 1], idx[k]);
    }
    if (!adjacent) continue;

    const [head, ...rest] = idx;
    const key = [headKey(dict, sentence, head), ...rest.map((i) => normWord(wordAt(sentence, i)))].join(
      ' '
    );
    const entry = dict[key];
    if (entry) return { tokenIndices: idx, phrase: key, entry };
  }

  return null;
}
