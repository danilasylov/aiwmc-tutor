// Чистая функция разбора epub: buffer → {meta, cover, chapters}, без обращений к файловой
// системе. Общая для scripts/extract.mjs (локальный режим, книги из book/) и
// app/api/books (загрузка пользователем) — поэтому лежит здесь, а не в scripts/, которые
// трассировщик standalone-сборки Next не видит.
import { createHash } from 'node:crypto';
import { openEpub, readToc, extractParagraphs, findCover } from '../../scripts/lib/epub.mjs';
import { splitSentences, tokenize, collapseWhitespace } from '../../scripts/lib/text.mjs';
import { checkZipBounds } from '../../scripts/lib/zip-guard.mjs';

const COVER_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
};

/** Служебные разделы: в словарь и в счётчики книги не идут. */
const AUX_TITLE =
  /^(table of contents|contents|cover|title page|copyright|about the publisher|about the author|works by|also by|acknowledg|index|dedication|epigraph|imprint|colophon)/i;

export const chapterId = (index) => `ch-${String(index + 1).padStart(3, '0')}`;

/**
 * @param {Buffer|Uint8Array} bytes
 * @param {{minChars?: number, maxZipEntries?: number, maxUnzippedBytes?: number}} [opts]
 * @returns {{
 *   meta: {title: string, author: string, language: string, fingerprint: string},
 *   cover: {ext: string, bytes: Uint8Array} | null,
 *   chapters: Array<{
 *     id: string, index: number, title: string, part: string, aux: boolean,
 *     paras: number, sents: number, words: number, chars: number,
 *     body: {id: string, title: string, source: string, paras: unknown[]},
 *   }>,
 * }}
 */
export function parseEpub(bytes, opts = {}) {
  const minChars = opts.minChars ?? 200;
  checkZipBounds(bytes, { maxEntries: opts.maxZipEntries, maxUncompressed: opts.maxUnzippedBytes });

  const fingerprint = createHash('sha1').update(bytes).digest('hex').slice(0, 16);
  const book = openEpub(bytes);
  const { titles: toc, tocPath } = readToc(book);

  let cover = null;
  const coverItem = findCover(book);
  const coverBytes = coverItem && book.zip[coverItem.path];
  const coverExt = coverItem && COVER_EXT[coverItem.type];
  if (coverBytes && coverExt) cover = { ext: coverExt, bytes: coverBytes };

  const chapters = [];
  let part = ''; // «BOOK ONE» / «BOOK TWO» — к какой части книги относятся следующие главы

  for (const doc of book.spine) {
    if (!/xhtml|html/.test(doc.type)) continue;
    if (doc.properties.includes('nav')) continue;
    if (tocPath && doc.path === tocPath) continue; // страница оглавления — не текст книги

    const html = book.read(doc.path);
    if (!html) continue;

    const tocTitle = toc.get(doc.path);
    const rawParas = extractParagraphs(html).filter((p) => p.text.length > 0);
    const chars = rawParas.reduce((n, p) => n + p.text.length, 0);
    if (chars < minChars) {
      // шмуцтитул части: текста нет, но он задаёт принадлежность следующих глав
      if (tocTitle && /^(book|part)\b/i.test(tocTitle)) part = collapseWhitespace(tocTitle);
      continue;
    }

    const index = chapters.length;
    const cid = chapterId(index);

    // Заголовок: оглавление → heading в документе → короткая шапка главы → начало текста
    const headingPara = rawParas.find((p) => p.kind === 'h');
    const leadIn = rawParas
      .slice(0, 2)
      .filter((p) => p.text.length < 60 && !/[.!?,;:—]$/.test(p.text))
      .map((p) => collapseWhitespace(p.text))
      .join(': ');
    const opening = collapseWhitespace(rawParas[0].text);
    const title =
      tocTitle ||
      (headingPara && collapseWhitespace(headingPara.text)) ||
      leadIn ||
      (opening.length > 52 ? opening.slice(0, 52).trimEnd() + '…' : opening);

    const paras = [];
    let sentCount = 0;
    let wordCount = 0;
    for (const p of rawParas) {
      const sents = [];
      for (const text of splitSentences(p.text)) {
        const toks = tokenize(text);
        if (toks.length === 0) continue;
        sents.push({ i: sents.length, text, toks });
        wordCount += toks.length;
      }
      if (sents.length === 0) continue;
      paras.push({ i: paras.length, kind: p.kind, sents });
      sentCount += sents.length;
    }
    if (sentCount === 0) continue;

    chapters.push({
      id: cid,
      index,
      title,
      part,
      aux: AUX_TITLE.test(title),
      paras: paras.length,
      sents: sentCount,
      words: wordCount,
      chars,
      body: { id: cid, title, source: doc.path, paras },
    });
  }

  if (chapters.length === 0) {
    throw new Error('Не удалось извлечь ни одной главы из этого epub.');
  }

  return {
    meta: {
      title: book.meta.title,
      author: book.meta.author,
      language: book.meta.language || 'en',
      fingerprint,
    },
    cover,
    chapters,
  };
}
