import {
  MIRROR_NODES, mirrorStyleKeys, safeMirrorStyle, validClasses, validNodeTag,
  type MirrorDevice, type MirrorNode, type MirrorScreen, type MirrorSnapshot, type MirrorSolution, type MirrorStyle,
} from './mirror-protocol';

const studyRoutes: Record<string, MirrorScreen> = {
  '/': 'library', '/grammar': 'grammar', '/words': 'words', '/dashboard': 'dashboard',
  '/words/train/cards': 'cards', '/words/train/cloze': 'cloze',
  '/words/train/mnemonic': 'mnemonic', '/words/train/match': 'match',
};

export function mirrorScreen(path: string): MirrorScreen | null {
  if (/^\/books\/[^/]+$/.test(path)) return 'book';
  if (/^\/read\/[^/]+\/[^/]+$/.test(path)) return 'reader';
  return studyRoutes[path] ?? null;
}

interface Viewport {
  top: number;
  bottom: number;
  right: number;
}

function overlaps(rect: DOMRect, view: Viewport) {
  return rect.bottom > view.top && rect.top < view.bottom && rect.right > 0 && rect.left < view.right;
}

/** У отрывка личной книги берём только строки, попавшие в видимую часть окна. */
function visibleReaderText(node: Text, view: Viewport): string {
  if (!node.length) return '';
  const range = document.createRange();
  range.selectNodeContents(node);
  const rects = Array.from(range.getClientRects());
  if (!rects.some((rect) => overlaps(rect, view))) return '';
  if (rects.every((rect) => rect.top >= view.top && rect.bottom <= view.bottom)) return node.data;
  function boundary(edge: number, bottom: boolean) {
    let first = 0;
    let last = node.length;
    while (first < last) {
      const middle = Math.floor((first + last) / 2);
      range.setStart(node, middle);
      range.setEnd(node, middle + 1);
      const rect = range.getBoundingClientRect();
      if ((bottom ? rect.top : rect.bottom) <= edge) first = middle + 1;
      else last = middle;
    }
    return first;
  }
  return node.data.slice(boundary(view.top, false), boundary(view.bottom - 0.01, true));
}

const excluded = 'script, style, noscript, template, form.tutor-form, input, textarea, select, [hidden], svg, .chapter-foot';

function detectMirrorDevice(): MirrorDevice {
  const { userAgent, maxTouchPoints } = navigator;
  if (/iPad|Tablet/i.test(userAgent)) return 'tablet';
  if (/iPhone|iPod|Mobi/i.test(userAgent)) return 'phone';
  if (/Android/i.test(userAgent)) return 'tablet';
  // Safari может представляться компьютером, в том числе на iPad.
  if ((/Macintosh/i.test(userAgent) && maxTouchPoints > 1) || matchMedia('(pointer: coarse)').matches) {
    return Math.min(window.screen.width, window.screen.height) < 600 ? 'phone' : 'tablet';
  }
  return 'desktop';
}

export function captureMirror(path: string, solution?: MirrorSolution): MirrorSnapshot | null {
  const screen = mirrorScreen(path);
  if (!screen || document.hidden) return null;
  const isReader = screen === 'reader';
  const main = document.querySelector<HTMLElement>(isReader ? 'article.reading' : 'main');
  if (!main) return null;
  const view = { top: 0, bottom: window.innerHeight, right: window.innerWidth };
  const nav = document.querySelector<HTMLElement>('.chapter-head, .nav');
  const contentView = { ...view, top: Math.max(0, nav?.getBoundingClientRect().bottom ?? 0) };
  const bottomBar = document.querySelector<HTMLElement>('.chapter-head .bar');
  if (isReader) {
    const indicator = document.querySelector<HTMLElement>('.student-mirror-notice.is-active');
    if (indicator) contentView.bottom = Math.min(contentView.bottom, indicator.getBoundingClientRect().top);
  }
  if (isReader && bottomBar) {
    const rect = bottomBar.getBoundingClientRect();
    if (rect.top > window.innerHeight / 2) contentView.bottom = Math.min(contentView.bottom, rect.top);
  }
  let nodeCount = 0;
  let characters = 0;
  function project(current: Node, viewport: Viewport, clip: boolean, depth = 0): MirrorNode | null {
    if (nodeCount >= MIRROR_NODES || characters >= 20_000 || depth >= 22) return null;
    if (current instanceof Text) {
      const value = (clip ? visibleReaderText(current, viewport) : current.data).slice(0, 4000);
      if (!value) return null;
      nodeCount++;
      characters += value.length;
      return value;
    }
    if (!(current instanceof HTMLElement) || current.matches(excluded)) return null;
    if (current instanceof HTMLImageElement) {
      if (!current.classList.contains('cover') || !overlaps(current.getBoundingClientRect(), viewport)) return null;
      const title = current.alt.trim() || current.parentElement?.querySelector('.name')?.textContent?.trim();
      nodeCount += 2;
      return { tag: 'span', classes: 'cover placeholder', children: [title?.slice(0, 240) || 'Обложка'] };
    }
    const tag = current.localName === 'form' ? 'div' : current.localName;
    if (!validNodeTag(tag) || !overlaps(current.getBoundingClientRect(), viewport)) return null;
    const visibility = getComputedStyle(current).visibility;
    if (visibility === 'hidden' || visibility === 'collapse') return null;
    const classes = validClasses(current.className) ? current.className : undefined;
    const label = current.getAttribute('aria-label')?.slice(0, 240);
    const style: MirrorStyle = {};
    for (const key of mirrorStyleKeys) {
      const value = key.startsWith('--')
        ? current.style.getPropertyValue(key)
        : current.style[key as Exclude<typeof key, `--${string}`>];
      if (safeMirrorStyle(key, value)) style[key] = value;
    }
    nodeCount++;
    const children: MirrorNode[] = [];
    for (const child of current.childNodes) {
      const value = project(child, viewport, clip, depth + 1);
      if (value !== null) children.push(value);
    }
    return {
      tag, classes, label, children,
      open: current instanceof HTMLDetailsElement ? current.open : undefined,
      pressed: current.hasAttribute('aria-pressed') ? current.getAttribute('aria-pressed') === 'true' : undefined,
      disabled: current instanceof HTMLButtonElement ? current.disabled : undefined,
      style: Object.keys(style).length ? style : undefined,
    };
  }
  const roots: MirrorNode[] = [];
  function add(node: HTMLElement | null, viewport: Viewport, clip = false) {
    if (!node) return;
    const result = project(node, viewport, clip);
    if (result !== null) roots.push(result);
  }
  if (isReader) {
    add(bottomBar, view);
    add(document.querySelector<HTMLElement>('.reading-settings-panel'), view);
    const bar = document.querySelector<HTMLElement>('.analysis-panel');
    add(bar, view);
    if (bar) {
      const panel = bar.getBoundingClientRect();
      if (panel.top > 0 && panel.bottom >= view.bottom - 32) contentView.bottom = Math.min(contentView.bottom, panel.top);
    }
    add(main, contentView, true);
  } else {
    add(main, contentView);
  }
  const theme = getComputedStyle(main).getPropertyValue('--mirror-theme').trim() === 'dark' ? 'dark' : 'light';
  const viewport = { device: detectMirrorDevice(), width: view.right, height: view.bottom };
  return { screen, theme, viewport, roots, solution };
}

export function mirrorPost(action: object, signal?: AbortSignal) {
  return fetch('/api/mirror', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify(action), signal, cache: 'no-store',
  });
}

export function mirrorBeacon(action: object) {
  const body = new Blob([JSON.stringify(action)], { type: 'application/json' });
  navigator.sendBeacon('/api/mirror', body);
}
