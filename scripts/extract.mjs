#!/usr/bin/env node
// EPUB(ы) из book/ → библиотека: public/data/library.json + public/data/books/<id>/{book.json,src/*.json}
//
//   npm run extract                    — пересканировать всю папку book/: добавит новые книги,
//                                         обновит изменившиеся, уберёт из библиотеки те, чей
//                                         epub больше не лежит в book/
//   npm run extract -- --file X.epub   — разобрать только этот файл, остальные книги не трогать
//   npm run extract -- --min-chars 200 — порог отсечения служебных страниц
//
// Тонкая обёртка вокруг app/lib/epub-parse.mjs: сам разбор epub — в parseEpub, здесь только
// файловая бухгалтерия локального режима (id по slug, что изменилось, куда писать).

import { readFileSync, readdirSync, mkdirSync, rmSync, existsSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { parseEpub } from '../app/lib/epub-parse.mjs';
import { ROOT, LIBRARY, bookDir, bookSrcDir, writeJson, readJson } from './lib/paths.mjs';
import { slugify } from './lib/slug.mjs';

const args = process.argv.slice(2);
const argVal = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? def : args[i + 1];
};
const MIN_CHARS = Number(argVal('min-chars', 200));
const ONLY_FILE = argVal('file', null);

const bookDirRoot = join(ROOT, 'book');
const allEpubs = existsSync(bookDirRoot)
  ? readdirSync(bookDirRoot).filter((f) => f.toLowerCase().endsWith('.epub')).sort()
  : [];

let toProcess;
if (ONLY_FILE) {
  if (!allEpubs.includes(ONLY_FILE)) {
    console.error(`Файл не найден в book/: ${ONLY_FILE}`);
    process.exit(1);
  }
  toProcess = [ONLY_FILE];
} else {
  // «настоящие» книги вытесняют тестовую заглушку (_test.epub) из пакета целиком
  const real = allEpubs.filter((f) => !f.startsWith('_'));
  toProcess = real.length > 0 ? real : allEpubs;
  if (toProcess.length === 0) {
    console.error(
      `Не найдено ни одного .epub в ${bookDirRoot}\nПоложите файлы книг туда и запустите снова.`
    );
    process.exit(1);
  }
}

const prevLibrary = readJson(LIBRARY, []) || [];
const byFingerprint = new Map(prevLibrary.map((b) => [b.fingerprint, b]));
const bySourceFile = new Map(prevLibrary.map((b) => [b.sourceFile, b]));
const takenIds = new Set(prevLibrary.map((b) => b.id));

const newEntries = [];
let changed = false;

for (const file of toProcess) {
  const epubPath = join(bookDirRoot, file);
  const bytes = readFileSync(epubPath);
  const fingerprint = createHash('sha1').update(bytes).digest('hex').slice(0, 16);

  const unchanged = byFingerprint.get(fingerprint);
  if (unchanged) {
    console.log(`${unchanged.title} — без изменений, пропускаю`);
    newEntries.push(unchanged);
    continue;
  }

  let parsed;
  try {
    parsed = parseEpub(bytes, { minChars: MIN_CHARS });
  } catch (err) {
    console.error(`  ${err.message}`);
    continue;
  }
  const { meta, cover, chapters } = parsed;

  const existing = bySourceFile.get(file);
  let id = existing?.id;
  if (!id) {
    const base =
      slugify(meta.title) || slugify(file.replace(/\.epub$/i, '')) || `book-${fingerprint.slice(0, 8)}`;
    id = base;
    let n = 2;
    while (takenIds.has(id)) id = `${base}-${n++}`;
  }
  takenIds.add(id);

  console.log(`\n${meta.title}${meta.author ? ' — ' + meta.author : ''} → ${id}`);

  mkdirSync(bookDir(id), { recursive: true });
  let coverName = null;
  if (cover) {
    coverName = `cover.${cover.ext}`;
    writeFileSync(join(bookDir(id), coverName), cover.bytes);
  }

  const srcDir = bookSrcDir(id);
  rmSync(srcDir, { recursive: true, force: true });
  mkdirSync(srcDir, { recursive: true });

  for (const c of chapters) writeJson(join(srcDir, `${c.id}.json`), c.body);

  const generatedAt = new Date().toISOString();
  writeJson(join(bookDir(id), 'book.json'), {
    id,
    title: meta.title,
    author: meta.author,
    language: meta.language,
    cover: coverName,
    generatedAt,
    chapters: chapters.map((c) => ({
      id: c.id,
      index: c.index,
      title: c.title,
      part: c.part,
      aux: c.aux,
      paras: c.paras,
      sents: c.sents,
      words: c.words,
      chars: c.chars,
    })),
  });

  const main = chapters.filter((c) => !c.aux);
  console.log(
    `  ${chapters.length} разделов (${main.length} к чтению), ` +
      `${main.reduce((n, c) => n + c.sents, 0)} предложений, ${main.reduce((n, c) => n + c.words, 0)} слов`
  );

  newEntries.push({
    id,
    title: meta.title,
    author: meta.author,
    chapters: main.length,
    words: main.reduce((n, c) => n + c.words, 0),
    firstChapterId: (main[0] ?? chapters[0]).id,
    cover: coverName,
    generatedAt,
    fingerprint: meta.fingerprint,
    sourceFile: file,
  });
  changed = true;
}

let library;
if (ONLY_FILE) {
  const touchedId = newEntries[0]?.id;
  library = prevLibrary.filter((b) => b.id !== touchedId);
  library.push(...newEntries);
} else {
  // авторитетное пересканирование: библиотека = ровно то, что сейчас лежит в book/
  library = newEntries;
}
writeJson(LIBRARY, library);

console.log(`\nБиблиотека: ${library.length} книг(и).`);
if (changed) {
  console.log('Слова могли измениться — запустите npm run dict.');
}
