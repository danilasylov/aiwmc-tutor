export const MIRROR_BYTES = 192 * 1024;
export const MIRROR_NODES = 1600;

export const mirrorTags = [
  'main', 'header', 'article', 'section', 'aside', 'nav', 'div', 'span', 'p', 'h1', 'h2', 'h3', 'h4',
  'ul', 'ol', 'li', 'strong', 'b', 'em', 'i', 'small', 'a', 'button', 'label', 'details', 'summary',
  'figure', 'figcaption', 'dl', 'dt', 'dd', 'table', 'caption', 'thead', 'tbody', 'tr', 'th', 'td', 'blockquote', 'code', 'mark', 'time',
] as const;
export type MirrorTag = typeof mirrorTags[number];
export const mirrorStyleKeys = ['width', 'height', 'left', 'top', 'bottom', 'fontSize', 'marginTop', 'marginBottom', 'gridTemplateColumns', 'gridColumn', 'gridRow', 'flexGrow', '--cols', '--chart-h', '--bar-h', '--match-rows', '--weeks'] as const;
export type MirrorStyle = Partial<Record<typeof mirrorStyleKeys[number], string>>;

export type MirrorNode = string | {
  tag: MirrorTag;
  classes?: string;
  label?: string;
  open?: boolean;
  pressed?: boolean;
  disabled?: boolean;
  style?: MirrorStyle;
  children: MirrorNode[];
};

export const mirrorScreens = ['library', 'book', 'reader', 'grammar', 'words', 'dashboard', 'cards', 'cloze', 'mnemonic', 'match'] as const;
export type MirrorScreen = typeof mirrorScreens[number];

export const mirrorDeviceLabels = {
  phone: 'Телефон',
  tablet: 'Планшет',
  desktop: 'Компьютер',
};
export type MirrorDevice = keyof typeof mirrorDeviceLabels;

export const mirrorTitles: Record<MirrorScreen, string> = {
  library: 'Библиотека', book: 'Оглавление', reader: 'Читалка', grammar: 'Грамматика',
  words: 'Мои слова', dashboard: 'Дашборд', cards: 'Карточки', cloze: 'Пропуск в предложении',
  mnemonic: 'Мнемоника', match: 'Сопоставление',
};

export type MirrorSolution = {
  title: string;
  lines: string[];
  gaps?: { text: string; gap: boolean }[];
  typed?: string;
};

export interface MirrorSnapshot {
  screen: MirrorScreen;
  theme: 'light' | 'dark';
  viewport?: { device: MirrorDevice; width: number; height: number };
  roots: MirrorNode[];
  solution?: MirrorSolution;
}

export type StudentMirrorState =
  | { status: 'idle' }
  | { status: 'pending' | 'active'; id: string; tutor: string };

export type TutorMirrorState =
  | { status: 'ended' }
  | { status: 'pending'; id: string }
  | { status: 'active'; id: string; snapshot: MirrorSnapshot | null };

export function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

const tagSet = new Set<string>(mirrorTags);
const screenSet = new Set<string>(mirrorScreens);
const styleSet = new Set<string>(mirrorStyleKeys);

export function safeMirrorStyle(key: string, value: unknown): value is string {
  if (!styleSet.has(key) || typeof value !== 'string') return false;
  if (key === 'gridTemplateColumns') return /^repeat\(\d{1,2},\s*(?:1fr|minmax\(0(?:px)?,\s*1fr\))\)$/.test(value);
  return /^-?\d{1,4}(?:\.\d{1,5})?(?:px|%|rem|fr)?$/.test(value);
}

export function validNodeTag(value: unknown): value is MirrorTag {
  return typeof value === 'string' && tagSet.has(value);
}

export function validClasses(value: unknown): value is string {
  return typeof value === 'string' && /^[\w -]{0,160}$/.test(value);
}

function text(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length <= max;
}

function validViewportSize(value: unknown): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 32768;
}

export function validMirrorSnapshot(value: unknown): value is MirrorSnapshot {
  const data = record(value);
  if (!data || typeof data.screen !== 'string' || !screenSet.has(data.screen)) return false;
  if (data.theme !== 'light' && data.theme !== 'dark') return false;
  if (data.viewport !== undefined) {
    const viewport = record(data.viewport);
    if (!viewport || typeof viewport.device !== 'string' || !Object.hasOwn(mirrorDeviceLabels, viewport.device) ||
        !validViewportSize(viewport.width) || !validViewportSize(viewport.height)) return false;
  }
  if (!Array.isArray(data.roots) || data.roots.length > 4) return false;
  let count = 0;
  function node(value: unknown, depth: number): boolean {
    if (++count > MIRROR_NODES || depth > 22) return false;
    if (typeof value === 'string') return text(value, 4000);
    const item = record(value);
    if (!item || !validNodeTag(item.tag) || !Array.isArray(item.children)) return false;
    if (item.classes !== undefined && !validClasses(item.classes)) return false;
    if (item.label !== undefined && !text(item.label, 240)) return false;
    if ([item.open, item.pressed, item.disabled].some((flag) => flag !== undefined && typeof flag !== 'boolean')) return false;
    if (item.style !== undefined) {
      const style = record(item.style);
      if (!style || !Object.entries(style).every(([key, val]) => safeMirrorStyle(key, val))) return false;
    }
    return item.children.every((child) => node(child, depth + 1));
  }
  if (!data.roots.every((root) => node(root, 0))) return false;
  if (data.solution === undefined) return true;
  const solution = record(data.solution);
  if (!solution || !text(solution.title, 160) || !Array.isArray(solution.lines) ||
      solution.lines.length > 16 || !solution.lines.every((line) => text(line, 1000))) return false;
  if (solution.typed !== undefined && !text(solution.typed, 256)) return false;
  return solution.gaps === undefined || (Array.isArray(solution.gaps) && solution.gaps.length <= 32 &&
    solution.gaps.every((gap) => {
      const part = record(gap);
      return part && text(part.text, 1000) && typeof part.gap === 'boolean';
    }));
}
