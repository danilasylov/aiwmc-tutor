#!/usr/bin/env node
// Общий словарь словоформ всей библиотеки (не одной книги) из офлайн-базы WikDict.
// Тонкая обёртка вокруг app/lib/dict-build.mjs: buildDict считает словарь для одной книги,
// здесь — цикл по всем книгам локальной библиотеки и запись одного общего файла (как раньше,
// когда локальный режим ещё не знал про пользователей и приватность).
//
//   npm run dict

import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { ensureWikdict, openWikdict, createIndexes, buildDict } from '../app/lib/dict-build.mjs';
import { DATA, LIBRARY, bookDir, bookSrcDir, readJson, writeJson } from './lib/paths.mjs';

await ensureWikdict();
const db = openWikdict({ readOnly: false });
createIndexes(db);

const library = readJson(LIBRARY, []) || [];
if (library.length === 0) {
  console.error('Библиотека пуста — сначала запустите: npm run extract');
  process.exit(1);
}

const store = {};
const totals = { words: 0, direct: 0, lemma: 0, phrases: 0, phraseCandidates: 0 };

for (const { id } of library) {
  const meta = readJson(join(bookDir(id), 'book.json'));
  const auxIds = new Set((meta?.chapters ?? []).filter((c) => c.aux).map((c) => c.id));
  const srcDir = bookSrcDir(id);
  const files = existsSync(srcDir) ? readdirSync(srcDir).filter((f) => f.endsWith('.json')).sort() : [];
  const chapters = files.map((f) => {
    const ch = readJson(join(srcDir, f));
    return { ...ch, aux: auxIds.has(f.replace(/\.json$/, '')) };
  });

  const { dict, stats } = buildDict(chapters, db);
  Object.assign(store, dict);
  totals.words += stats.words;
  totals.direct += stats.direct;
  totals.lemma += stats.lemma;
  totals.phrases += stats.phrases;
  totals.phraseCandidates += stats.phraseCandidates;
}

writeJson(join(DATA, 'dict.json'), store);

const missing = totals.words - totals.direct - totals.lemma;
console.log(
  `Словарь: ${totals.words} словоформ библиотеки (${library.length} книг), найдено ` +
    `${totals.direct + totals.lemma} (точных форм: ${totals.direct}, по лемме: ${totals.lemma}), ` +
    `не найдено: ${missing}. Фразовых глаголов: ${totals.phrases} из ${totals.phraseCandidates} проверенных сочетаний.`
);
