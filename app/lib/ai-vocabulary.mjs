import { openWikdict } from './dict-build.mjs';

export const AI_VOCABULARY_ONLY = 'ИИ доступен для слов и выражений из общего словаря';

const WORD = /^[a-z]+(?:[' -][a-z]+){0,2}$/;
const COMMON_PARTS_OF_SPEECH = new Set([
  'Noun', 'Verb', 'Adjective', 'Adverb', 'Pronoun', 'Preposition',
  'Conjunction', 'Interjection', 'Determiner', 'Particle', 'Postposition',
]);

/**
 * @param {string[]} candidates
 * @param {() => import('node:sqlite').DatabaseSync} [open]
 * @returns {(string | null)[]}
 */
export function publicAiWords(candidates, open = openWikdict) {
  let db;
  try {
    db = open();
    const lookup = db.prepare('SELECT written_rep, lexentry FROM translation WHERE written_rep = ? AND is_good = 1');
    return candidates.map((word) => {
      if (word.length > 48 || !WORD.test(word)) return null;
      const entry = lookup.all(word).find((row) =>
        typeof row.written_rep === 'string' &&
        COMMON_PARTS_OF_SPEECH.has(String(row.lexentry).split('__').at(-2) ?? '')
      );
      return typeof entry?.written_rep === 'string' ? entry.written_rep : null;
    });
  } catch {
    return candidates.map(() => null);
  } finally {
    db?.close();
  }
}
