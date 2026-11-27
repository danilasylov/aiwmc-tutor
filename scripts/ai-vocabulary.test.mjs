import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { publicAiWords } from '../app/lib/ai-vocabulary.mjs';

test('outbound vocabulary must match a common WikDict entry', () => {
  const open = () => {
    const db = new DatabaseSync(':memory:');
    db.exec(`CREATE TABLE translation (written_rep TEXT, lexentry TEXT, is_good INTEGER);
      INSERT INTO translation VALUES ('apple', 'eng/apple__Noun__1', 1),
        ('look up', 'eng/look_up__Verb__1', 1),
        ('alice', 'eng/alice__Proper_noun__1', 1),
        ('noise', 'eng/noise__Noun__1', 0);`);
    return db;
  };
  assert.deepEqual(publicAiWords([
    'apple', 'look up', 'alice', 'Alice', 'noise', 'unlisted', 'name@example.test', '123-45',
    'john smith', 'apple\n', 'Ａpple',
  ], open), ['apple', 'look up', null, null, null, null, null, null, null, null, null]);
});

test('unavailable dictionary blocks outbound vocabulary', () => {
  assert.deepEqual(publicAiWords(['apple'], () => { throw new Error('Dictionary unavailable'); }), [null]);
});
