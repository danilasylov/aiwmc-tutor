// Минимальный парсер EPUB: распаковка, OPF (манифест + spine), оглавление (EPUB3 nav / EPUB2 ncx).
import { unzipSync, strFromU8 } from 'fflate';
import { parse as parseHtml } from 'node-html-parser';

/** Нормализация zip-пути: "OEBPS/text/../img/a.png" → "OEBPS/img/a.png". */
function resolvePath(base, href) {
  const clean = decodeURIComponent(String(href).split('#')[0]);
  if (!clean) return '';
  const parts = (base ? base.split('/') : []).concat(clean.split('/'));
  const out = [];
  for (const p of parts) {
    if (!p || p === '.') continue;
    if (p === '..') out.pop();
    else out.push(p);
  }
  return out.join('/');
}

function dirOf(path) {
  const i = path.lastIndexOf('/');
  return i === -1 ? '' : path.slice(0, i);
}

function attrs(tag) {
  const out = {};
  for (const m of tag.matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"|([\w:.-]+)\s*=\s*'([^']*)'/g)) {
    out[(m[1] ?? m[3]).toLowerCase()] = m[2] ?? m[4];
  }
  return out;
}

export function openEpub(buffer) {
  const zip = unzipSync(new Uint8Array(buffer));
  const read = (path) => (zip[path] ? strFromU8(zip[path]) : null);

  const container = read('META-INF/container.xml');
  if (!container) throw new Error('Это не EPUB: нет META-INF/container.xml');
  const rootfile = container.match(/<rootfile\b[^>]*>/i);
  const opfPath = rootfile && attrs(rootfile[0])['full-path'];
  if (!opfPath) throw new Error('В container.xml не найден путь до OPF');

  const opf = read(opfPath);
  if (!opf) throw new Error(`OPF не найден в архиве: ${opfPath}`);
  const opfDir = dirOf(opfPath);

  // манифест: id → { path, type, properties }
  const manifest = new Map();
  for (const m of opf.matchAll(/<item\b[^>]*\/?>/gi)) {
    const a = attrs(m[0]);
    if (!a.id || !a.href) continue;
    manifest.set(a.id, {
      path: resolvePath(opfDir, a.href),
      type: (a['media-type'] || '').toLowerCase(),
      properties: (a.properties || '').toLowerCase(),
    });
  }

  // spine: порядок чтения
  const spine = [];
  const spineBlock = opf.match(/<spine\b[^>]*>([\s\S]*?)<\/spine>/i);
  for (const m of (spineBlock?.[1] || '').matchAll(/<itemref\b[^>]*\/?>/gi)) {
    const a = attrs(m[0]);
    const item = a.idref && manifest.get(a.idref);
    if (!item) continue;
    if (a.linear === 'no') continue; // обложки, реклама и прочее вне линейного чтения
    spine.push({ id: a.idref, ...item });
  }

  const meta = {
    title: (opf.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i)?.[1] || '').trim() || 'Без названия',
    author: (opf.match(/<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i)?.[1] || '').trim(),
    language: (opf.match(/<dc:language[^>]*>([\s\S]*?)<\/dc:language>/i)?.[1] || '').trim(),
  };

  return { zip, read, opf, opfDir, opfPath, manifest, spine, meta, resolvePath };
}

/** Обложка: EPUB2 <meta name="cover" content="ID"/>, EPUB3 — item со properties="cover-image". */
export function findCover(book) {
  const metaCover = book.opf.match(/<meta\b[^>]*name=["']cover["'][^>]*>/i);
  const coverId = metaCover && attrs(metaCover[0]).content;
  if (coverId) {
    const item = book.manifest.get(coverId);
    if (item && item.type.startsWith('image/')) return item;
  }
  for (const item of book.manifest.values()) {
    if (item.properties.includes('cover-image') && item.type.startsWith('image/')) return item;
  }
  return null;
}

const stripTags = (s) => s.replace(/<[^>]+>/g, '');

/**
 * Оглавление: zip-путь документа → заголовок. EPUB3 nav, иначе EPUB2 ncx.
 * Возвращает ещё и путь самого документа-оглавления — его не нужно переводить.
 */
export function readToc(book) {
  const titles = new Map();
  let tocPath = null;

  const navItem = [...book.manifest.values()].find((i) => i.properties.includes('nav'));
  if (navItem) {
    const html = book.read(navItem.path);
    if (html) {
      tocPath = navItem.path;
      const root = parseHtml(html);
      const nav =
        root.querySelector('nav[epub\\:type="toc"]') ||
        root.querySelector('nav[*|type="toc"]') ||
        root.querySelector('nav');
      for (const a of (nav || root).querySelectorAll('a[href]')) {
        const path = resolvePath(dirOf(navItem.path), a.getAttribute('href'));
        const text = a.text.replace(/\s+/g, ' ').trim();
        if (path && text && !titles.has(path)) titles.set(path, text);
      }
    }
  }

  const ncx = [...book.manifest.values()].find((i) => i.type === 'application/x-dtbncx+xml');
  const xml = ncx && book.read(ncx.path);
  if (xml) {
    // navPoint бывают вложенными (BOOK ONE → главы), поэтому идём от каждого
    // открывающего тега к ближайшим <text> и <content>, а не матчим блок целиком.
    for (const open of xml.matchAll(/<navPoint\b[^>]*>/gi)) {
      const rest = xml.slice(open.index + open[0].length);
      const label = rest.match(/<text[^>]*>([\s\S]*?)<\/text>/i);
      const content = rest.match(/<content\b[^>]*>/i);
      if (!label || !content) continue;
      // <content> должен относиться к этому же navPoint, а не к следующему
      if (rest.slice(0, content.index).match(/<navPoint\b/i)) continue;
      const href = attrs(content[0]).src;
      const title = stripTags(label[1]).replace(/\s+/g, ' ').trim();
      if (!href || !title) continue;
      const path = resolvePath(dirOf(ncx.path), href);
      if (path && !titles.has(path)) titles.set(path, title);
    }
  }

  // документ оглавления внутри книги: <guide><reference type="toc">
  if (!tocPath) {
    const ref = book.opf.match(/<reference\b[^>]*type=["']toc["'][^>]*>/i);
    const href = ref && attrs(ref[0]).href;
    if (href) tocPath = resolvePath(book.opfDir, href);
  }

  return { titles, tocPath };
}

const BLOCK = new Set([
  'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'li', 'div',
  'td', 'th', 'pre', 'figcaption', 'dd', 'dt', 'section', 'article', 'body',
]);
const DROP = new Set(['script', 'style', 'nav', 'header', 'footer', 'svg', 'figure', 'aside', 'table']);

/**
 * XHTML главы → массив абзацев { kind: 'h'|'p', text }.
 * Берём самые глубокие блочные элементы: так вложенные div'ы не дублируют текст.
 */
export function extractParagraphs(html) {
  const root = parseHtml(html, { blockTextElements: {} });
  for (const el of root.querySelectorAll([...DROP].join(','))) el.remove();
  for (const br of root.querySelectorAll('br')) br.replaceWith(' ');

  const body = root.querySelector('body') || root;
  const paras = [];

  const walk = (node) => {
    const tag = node.rawTagName?.toLowerCase();
    const childBlocks = node.childNodes.filter(
      (c) => c.nodeType === 1 && BLOCK.has(c.rawTagName?.toLowerCase()) && c.text.trim()
    );
    if (childBlocks.length > 0) {
      // текст, лежащий прямо в контейнере рядом с блоками, иначе потерялся бы
      const own = node.childNodes
        .filter((c) => c.nodeType === 3)
        .map((c) => c.text)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (own) paras.push({ kind: 'p', text: own });
      for (const c of childBlocks) walk(c);
      return;
    }
    const text = node.text.replace(/\s+/g, ' ').trim();
    if (!text) return;
    paras.push({ kind: /^h[1-6]$/.test(tag || '') ? 'h' : 'p', text });
  };

  walk(body);
  return paras;
}

export { resolvePath, dirOf };
