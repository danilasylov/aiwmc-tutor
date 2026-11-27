import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('../app/lib/training.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const isDue = (card, now) => new Date(card.due).getTime() <= now.getTime();
const exports = {};
vm.runInNewContext(outputText, {
  exports,
  require: (name) => {
    if (name === './srs') return { isDue };
    if (name === './vocab') return {
      dueFrom: (words, now) => Object.values(words).filter((word) => isDue(word.srs, now)),
    };
    if (name === './cloze') return {};
    throw new Error(`Unexpected import: ${name}`);
  },
});
const { queueFor } = exports;
const start = new Date('2026-10-20T10:00:00Z');
const after = (minutes) => new Date(start.getTime() + minutes * 60_000);
const words = Object.fromEntries(['apple', 'book', 'cat', 'dog', 'egg'].map((word) => [
  word, { word, r: ['перевод'], srs: { due: start.toISOString() } },
]));
const keys = (queue) => Array.from(queue, (word) => word.word);

for (const minutes of [1, 10]) {
  test(`card deferred for ${minutes} minutes returns after all untouched cards`, () => {
    const initial = keys(queueFor('cards', words, start, 42));
    const first = initial[0];
    const deferred = {
      ...words,
      [first]: { ...words[first], srs: { due: after(minutes).toISOString() } },
    };
    assert.deepEqual(keys(queueFor('cards', deferred, start, 42, [first])), initial.slice(1));
    assert.deepEqual(keys(queueFor('cards', deferred, after(minutes), 42, [first])), [
      ...initial.slice(1), first,
    ]);
  });
}

test('repeated cards follow the latest answer order and remain available after the first pass', () => {
  const initial = keys(queueFor('cards', words, start, 42));
  const reviewed = [...initial.slice(1), initial[0]];
  assert.deepEqual(keys(queueFor('cards', words, after(10), 42, reviewed)), reviewed);
  const answeredAgain = [...reviewed.slice(1), reviewed[0]];
  assert.deepEqual(keys(queueFor('cards', words, after(11), 42, answeredAgain)), answeredAgain);
});

test('review history does not affect practice modes or a fresh card session', () => {
  const initial = keys(queueFor('cloze', words, start, 42));
  assert.deepEqual(keys(queueFor('cloze', words, start, 42, initial)), initial);
  assert.deepEqual(keys(queueFor('cards', words, start, 42)), initial);
});
