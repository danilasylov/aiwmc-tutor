#!/usr/bin/env node
// Синтетический мини-EPUB для отладки пайплайна без настоящей книги.
// Кладётся в book/_test.epub — extract.mjs берёт первый .epub по алфавиту,
// поэтому настоящую книгу называйте так, чтобы она шла раньше, либо удалите тестовый файл.

import { zipSync, strToU8 } from 'fflate';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { ROOT } from './lib/paths.mjs';

const chapters = [
  {
    file: 'ch1.xhtml',
    title: 'Chapter One: The Harbour',
    body: `
      <h1>Chapter One: The Harbour</h1>
      <p>The morning was cold and the wind cut through his thin coat as he walked down the empty
      street toward the harbour. Mr. Alden had promised to meet him at six, but the clock on the
      customs house already showed half past.</p>
      <p>He had not eaten since morning. A gull screamed somewhere above the warehouses, and the
      smell of tar and salt hung over everything. "You are late," said a voice behind him. He did
      not turn around at once; he had learned that trick from his father.</p>
      <p>The boat was smaller than he had imagined, hardly more than a fishing smack, and it sat
      low in the black water. Somebody had painted a name on the bow, but the letters had flaked
      away until only an <em>A</em> and a <em>K</em> remained.</p>`,
  },
  {
    file: 'ch2.xhtml',
    title: 'Chapter Two: A Letter',
    body: `
      <h1>Chapter Two: A Letter</h1>
      <p>The letter arrived on a Tuesday, folded twice and sealed with a blob of green wax that
      had cracked in transit. It was addressed in a hand she did not recognise.</p>
      <p>She read it standing up, by the window, where the light was better. Halfway through she
      sat down. When she had finished she read it again, more slowly, and then she put it in the
      drawer with the others and did not think about it for eleven years.</p>`,
  },
];

const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bid">urn:uuid:test-book</dc:identifier>
    <dc:title>Тестовая книга (Test Book)</dc:title>
    <dc:creator>A. Test</dc:creator>
    <dc:language>en</dc:language>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
${chapters.map((c, i) => `    <item id="c${i + 1}" href="${c.file}" media-type="application/xhtml+xml"/>`).join('\n')}
  </manifest>
  <spine>
${chapters.map((_, i) => `    <itemref idref="c${i + 1}"/>`).join('\n')}
  </spine>
</package>`;

const nav = `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>Contents</title></head>
<body><nav epub:type="toc"><ol>
${chapters.map((c) => `<li><a href="${c.file}">${c.title}</a></li>`).join('\n')}
</ol></nav></body></html>`;

const page = (c) => `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>${c.title}</title></head>
<body>${c.body}</body></html>`;

const files = {
  'mimetype': strToU8('application/epub+zip'),
  'META-INF/container.xml': strToU8(`<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`),
  'OEBPS/content.opf': strToU8(opf),
  'OEBPS/nav.xhtml': strToU8(nav),
};
for (const c of chapters) files[`OEBPS/${c.file}`] = strToU8(page(c));

const out = process.argv[2] ? resolve(process.argv[2]) : join(ROOT, 'book', '_test.epub');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, zipSync(files));
console.log(`Записан тестовый epub: ${out}`);
