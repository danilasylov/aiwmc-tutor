import { DatabaseSync } from 'node:sqlite';
import { createIndexes } from '../../app/lib/dict-build.mjs';

export const practiceWords = [
  ['wind', 'ветер'],
  ['clock', 'часы'],
  ['boat', 'лодка'],
  ['water', 'вода'],
];

export function createDictionary(path) {
  const db = new DatabaseSync(path);
  try {
    db.exec(`
      CREATE TABLE simple_translation (
        written_rep TEXT, trans_list TEXT, max_score INTEGER, rel_importance INTEGER
      );
      CREATE TABLE translation (
        written_rep TEXT, lexentry TEXT, trans_list TEXT, score INTEGER, is_good INTEGER
      );
    `);
    createIndexes(db);
    db.prepare('INSERT INTO simple_translation VALUES (?, ?, 100, 100)').run('morning', 'утро');
    db.prepare('INSERT INTO translation VALUES (?, ?, ?, 100, 1)').run('morning', 'morning__Noun__1', 'утро');
  } finally {
    db.close();
  }
}

/** Заполняет кэш упражнений во временной базе. Сохранённые слова создаёт обычный API. */
export function cacheExercises(path, studentId) {
  const db = new DatabaseSync(path);
  try {
    const update = db.prepare(
      'UPDATE saved_words SET example = ?, example_hint = ? WHERE user_id = ? AND word = ?',
    );
    for (const word of ['morning', ...practiceWords.map(([word]) => word)]) {
      update.run(`They remembered the ${word} very clearly.`, 'Контекст упражнения', studentId, word);
    }
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO word_mnemonics (word, mnemonic, none, version, created_at, updated_at)
      VALUES ('wind', 'Ассоциация для wind', 0, 1, ?, ?)
    `).run(now, now);
  } finally {
    db.close();
  }
}
