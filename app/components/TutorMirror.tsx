'use client';

import { createElement, useEffect, useRef, useState, type CSSProperties } from 'react';
import { mirrorDeviceLabels, mirrorTitles, type MirrorNode, type TutorMirrorState } from '../lib/mirror-protocol';
import { mirrorBeacon, mirrorPost } from '../lib/mirror-view';
import { CheckIcon, PlusIcon, SpeakerIcon } from './icons';

const wordBarIcons = new Map([
  ['Сохранить слово', PlusIcon],
  ['Убрать из списка', CheckIcon],
  ['Произнести', SpeakerIcon],
]);

function render(node: MirrorNode, key: number, insideWordBar = false): React.ReactNode {
  if (typeof node === 'string') return node;
  const { tag, classes, children, style, label, open, pressed, disabled } = node;
  const labelIfEmpty = children.length === 0 && (tag === 'button' || tag === 'a') ? label : undefined;
  const inWordBar = insideWordBar || classes?.split(' ').includes('bar');
  const Icon = inWordBar && tag === 'button' && labelIfEmpty ? wordBarIcons.get(labelIfEmpty) : undefined;
  return createElement(tag, {
    key, className: classes, style: style as CSSProperties, 'aria-label': label, 'aria-pressed': pressed,
    disabled: tag === 'button' ? disabled : undefined,
    open: tag === 'details' ? open : undefined,
    type: tag === 'button' ? 'button' : undefined,
    tabIndex: tag === 'button' ? -1 : undefined,
  }, Icon ? <Icon /> : labelIfEmpty ?? children.map((child, index) => render(child, index, inWordBar)));
}

export default function TutorMirror({ userId, name, onClose }: { userId: string; name: string; onClose: () => void }) {
  const [state, setState] = useState<TutorMirrorState | null>(null);
  const [error, setError] = useState('');
  const screenRef = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState('');

  useEffect(() => {
    function syncFullscreen() {
      setFullscreen(document.fullscreenElement === screenRef.current);
    }
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);

  async function toggleFullscreen() {
    const screen = screenRef.current;
    if (!screen) return;
    setFullscreenError('');
    try {
      if (document.fullscreenElement === screen) await document.exitFullscreen();
      else await screen.requestFullscreen();
    } catch {
      setFullscreenError('Не удалось переключить полноэкранный режим.');
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let id: string | undefined;
    let timer: ReturnType<typeof setTimeout>;
    function leaving() {
      if (id) mirrorBeacon({ action: 'stop', id });
    }

    async function poll() {
      try {
        const response = await fetch('/api/mirror?id=' + id, { cache: 'no-store', signal });
        if (!response.ok) throw new Error();
        const next = await response.json() as TutorMirrorState;
        setError('');
        setState(next);
        if (next.status === 'ended') return;
      } catch {
        if (signal.aborted) return;
        setState(null);
        setError('Связь с зеркалом прервалась. Восстанавливаем соединение…');
      }
      if (!signal.aborted) timer = setTimeout(poll, 1000);
    }

    async function start() {
      try {
        const response = await mirrorPost({ action: 'request', studentId: userId });
        const data = await response.json() as { id?: string; error?: string };
        if (!response.ok || !data.id) throw new Error(data.error || 'Не удалось запросить показ');
        id = data.id;
        if (signal.aborted) {
          leaving();
          return;
        }
        void poll();
      } catch (failure) {
        if (!signal.aborted) setError(failure instanceof Error ? failure.message : 'Не удалось запросить показ');
      }
    }

    timer = setTimeout(start, 0);
    window.addEventListener('pagehide', leaving);
    return () => {
      controller.abort();
      clearTimeout(timer);
      window.removeEventListener('pagehide', leaving);
      leaving();
    };
  }, [userId]);

  const snapshot = state?.status === 'active' ? state.snapshot : null;
  const source = snapshot?.viewport;
  const frameStyle = source ? {
    '--mirror-source-width': `${source.width}px`,
    '--mirror-source-ratio': source.width / source.height,
  } as CSSProperties : undefined;
  const status = snapshot ? mirrorTitles[snapshot.screen] : state?.status === 'active'
    ? 'Ученик переключает экран или приостановил показ'
    : state?.status === 'ended' ? 'Показ завершён или запрос отклонён'
    : error ? '' : 'Ждём подтверждения ученика';
  return (
    <section className="mirror-observer">
      <header className="mirror-observer-head">
        <div>
          <h1>Урок · {name}</h1>
          <p className="author" role="status">{status}{source && ` · ${mirrorDeviceLabels[source.device]}`}</p>
          {error && <p role="alert">{error}</p>}
          {fullscreenError && <p role="alert">{fullscreenError}</p>}
        </div>
        <div className="mirror-observer-actions">
          <button type="button" className="btn ghost" onClick={toggleFullscreen} disabled={!snapshot}>На весь экран</button>
          <button type="button" className="btn" onClick={onClose}>
            {state?.status === 'ended' ? 'К ученику' : 'Закрыть просмотр'}
          </button>
        </div>
      </header>
      <div className="mirror-layout" hidden={!snapshot && !fullscreen}>
        <div className="mirror-screen" ref={screenRef} data-theme={snapshot?.theme}>
          {snapshot ? (
            <div className="mirror-frame" data-device={source?.device} style={frameStyle}
              role="region" aria-label="Экран ученика" tabIndex={source ? 0 : undefined}>
              <div className="mirror-viewport" inert>
                {snapshot.roots.map((root, index) => render(root, index))}
              </div>
            </div>
          ) : fullscreen && (
            <p className="mirror-screen-status" role={error ? 'alert' : 'status'}>{error || status}</p>
          )}
          {fullscreen && (
            <button type="button" className="btn ghost mirror-fullscreen-exit" onClick={toggleFullscreen}>
              Выйти из полноэкранного режима
            </button>
          )}
          {fullscreen && fullscreenError && <p className="mirror-screen-status" role="alert">{fullscreenError}</p>}
        </div>
        {snapshot?.solution && (
          <aside className="mirror-answer">
            <h2>{snapshot.solution.title}</h2>
            {snapshot.solution.gaps && (
              <p className="cloze">
                {snapshot.solution.gaps.map(({ text, gap }, i) => gap ? <strong key={i}>{text}</strong> : <span key={i}>{text}</span>)}
              </p>
            )}
            {snapshot.solution.lines.length > 0 && <ul>{snapshot.solution.lines.map((line, i) => <li key={i}>{line}</li>)}</ul>}
            {snapshot.solution.typed !== undefined && <p>Ввод ученика: <strong>{snapshot.solution.typed || '—'}</strong></p>}
          </aside>
        )}
      </div>
    </section>
  );
}
