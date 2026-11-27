'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { usePathname } from 'next/navigation';
import { useRole } from '../lib/me';
import { captureMirror, mirrorBeacon, mirrorPost, mirrorScreen } from '../lib/mirror-view';
import { MIRROR_BYTES, type MirrorSolution, type StudentMirrorState } from '../lib/mirror-protocol';

type SolutionRef = RefObject<{ path: string; solution: MirrorSolution } | null>;
type PublishSolution = (entry: NonNullable<SolutionRef['current']>) => () => void;
const SolutionContext = createContext<PublishSolution | null>(null);

export function useMirrorSolution(solution: MirrorSolution | null) {
  const publish = useContext(SolutionContext);
  const path = usePathname();
  useEffect(() => {
    if (publish && solution) return publish({ path, solution });
  }, [publish, path, solution]);
}

export default function StudentMirror({ children }: { children: ReactNode }) {
  const solution = useRef<SolutionRef['current']>(null);
  const path = usePathname();
  const [publish] = useState<PublishSolution>(() => (entry: NonNullable<SolutionRef['current']>) => {
    solution.current = entry;
    return () => { if (solution.current === entry) solution.current = null; };
  });
  return (
    <SolutionContext.Provider value={publish}>
      {children}
      {(mirrorScreen(path) || path === '/account') && <MirrorControl solution={solution} path={path} />}
    </SolutionContext.Provider>
  );
}

function MirrorControl({ solution, path }: { solution: SolutionRef; path: string }) {
  const role = useRole();
  const pathRef = useRef(path);
  const identifier = useRef('');
  const stateRef = useRef<StudentMirrorState>({ status: 'idle' });
  const actionPending = useRef(false);
  const [state, setState] = useState<StudentMirrorState>({ status: 'idle' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function update(next: StudentMirrorState) {
    const prev = stateRef.current;
    if (prev.status === next.status && (prev.status === 'idle' || (next.status !== 'idle' && prev.id === next.id))) return;
    stateRef.current = next;
    setState(next);
  }

  useEffect(() => {
    pathRef.current = path;
  }, [path]);

  useEffect(() => {
    if (role !== 'reader') return;
    // Новый идентификатор на каждую вкладку, даже если браузер клонировал sessionStorage.
    const tab = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
    identifier.current = tab;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;

    async function poll() {
      try {
        if (actionPending.current) return;
        const current = stateRef.current;
        if (current.status === 'active') {
          const path = pathRef.current;
          const answer = solution.current?.path === path ? solution.current.solution : undefined;
          let snapshot = captureMirror(path, answer);
          if (snapshot && new TextEncoder().encode(JSON.stringify(snapshot)).length > MIRROR_BYTES - 1024) {
            snapshot = { ...snapshot, roots: [] };
          }
          const response = await mirrorPost({ action: 'publish', id: current.id, tab, snapshot }, controller.signal);
          if ([401, 403, 404].includes(response.status) && !actionPending.current) update({ status: 'idle' });
        } else {
          const response = await fetch('/api/mirror?tab=' + tab, { cache: 'no-store', signal: controller.signal });
          if (response.ok && !actionPending.current) update(await response.json() as StudentMirrorState);
        }
      } catch {
        // Следующее обновление перепроверит сеанс после восстановления связи.
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(poll, stateRef.current.status === 'active' ? 400 : 1800);
      }
    }

    function leaving() {
      const current = stateRef.current;
      if (current.status === 'active') mirrorBeacon({ action: 'stop', id: current.id, tab });
    }
    window.addEventListener('pagehide', leaving);
    timer = setTimeout(poll, 0);
    return () => {
      leaving();
      window.removeEventListener('pagehide', leaving);
      controller.abort();
      clearTimeout(timer);
    };
  }, [role, solution]);

  async function action(kind: 'accept' | 'decline' | 'stop') {
    if (state.status === 'idle' || actionPending.current) return;
    const tab = identifier.current;
    setError('');
    actionPending.current = true;
    setBusy(true);
    try {
      const response = await mirrorPost({ action: kind, id: state.id, tab });
      if (response.status === 404 || response.status === 403) {
        update({ status: 'idle' });
        return;
      }
      if (!response.ok) throw new Error();
      update(kind === 'accept' ? await response.json() as StudentMirrorState : { status: 'idle' });
    } catch {
      setError('Не удалось обновить показ. Проверьте соединение и повторите.');
    } finally {
      actionPending.current = false;
      setBusy(false);
    }
  }

  if (role !== 'reader' || state.status === 'idle') return null;
  return (
    <aside className={state.status === 'active' ? 'student-mirror-notice is-active' : 'student-mirror-notice'} aria-label="Показ урока">
      {state.status === 'pending' ? (
        <>
          <p>{state.tutor} запрашивает показ урока в этой вкладке.</p>
          <div>
            <button className="btn" type="button" disabled={busy} onClick={() => void action('accept')}>Показать урок</button>
            <button className="btn" type="button" disabled={busy} onClick={() => void action('decline')}>Отклонить</button>
          </div>
        </>
      ) : (
        <>
          <p role="status">{mirrorScreen(path) ? 'Урок виден' : 'Показ приостановлен'} · {state.tutor}</p>
          <button className="btn" type="button" disabled={busy} onClick={() => void action('stop')}>Остановить показ</button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </aside>
  );
}
