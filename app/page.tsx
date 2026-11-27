'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { fetchLibrary } from './lib/data';
import { LEVELS, type Library } from './lib/types';
import { useRole } from './lib/me';
import { positionFor, usePositions } from './lib/positions';
import ThemeButton from './components/ThemeButton';

type LevelFilter = 'all' | (typeof LEVELS)[number];

/**
 * Фильтр по уровню — овальные кнопки-переключатели (.seg, как на /admin: тот же паттерн
 * «выбранных вариантов мало и они короткие»), а не секции: одна книга — один явный уровень
 * либо «Все», без деления списка на блоки.
 */
function LevelFilterBar({ value, onChange }: { value: LevelFilter; onChange: (v: LevelFilter) => void }) {
  const options: LevelFilter[] = ['all', ...LEVELS];
  return (
    <div className="range-switch">
      {options.map((opt) => (
        <button
          key={opt}
          type="button"
          className={opt === value ? 'seg on' : 'seg'}
          onClick={() => onChange(opt)}
        >
          {opt === 'all' ? 'Все' : opt}
        </button>
      ))}
    </div>
  );
}

function useUpload(onUploaded: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function upload(file: File, isPublic: boolean) {
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('file', file);
      if (isPublic) form.append('public', '1');
      const res = await fetch('/api/books', { method: 'POST', body: form });
      const body = (await res.json()) as { id?: string; error?: string; code?: string };
      if (!res.ok || !body.id) {
        setError(body.error ?? 'Не удалось загрузить книгу');
        setBusy(false);
        return;
      }
      // Остаёмся на библиотеке — просто перечитываем список, без перехода в саму книгу.
      onUploaded();
      setBusy(false);
    } catch {
      setError('Не удалось загрузить книгу — проверьте соединение и попробуйте ещё раз');
      setBusy(false);
    }
  }

  function onFileChosen(e: React.ChangeEvent<HTMLInputElement>, isPublic: boolean) {
    const file = e.target.files?.[0];
    if (file) void upload(file, isPublic);
    // Сбрасываем значение — иначе повторный выбор того же файла не вызовет onChange.
    e.target.value = '';
  }

  return { busy, error, inputRef, onFileChosen };
}

function AddBookButton({
  onUploaded,
  children,
}: {
  onUploaded: () => void;
  children?: React.ReactNode;
}) {
  const { busy, error, inputRef, onFileChosen } = useUpload(onUploaded);
  const [showNotice, setShowNotice] = useState(false);
  const [isPublic, setIsPublic] = useState(false);
  const role = useRole();

  function handleClick() {
    if (showNotice) inputRef.current?.click();
    else setShowNotice(true);
  }

  return (
    <div className="library-actions">
      <input
        ref={inputRef}
        type="file"
        accept=".epub,application/epub+zip"
        onChange={(e) => {
          onFileChosen(e, isPublic);
          setShowNotice(false);
        }}
        disabled={busy}
        hidden
      />
      <button type="button" className="btn add-book-btn" onClick={handleClick} disabled={busy}>
        {busy ? 'Загрузка…' : showNotice ? 'Загрузить' : 'Добавить книгу'}
      </button>
      {children}
      {showNotice && (
        <div className="upload-notice">
          <p className="author">
            Поддерживается только формат .epub, размер файла — не более 30 МБ.
          </p>
          {role === 'admin' && (
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', margin: '0.5rem 0' }}>
              <input
                type="checkbox"
                checked={isPublic}
                onChange={(e) => setIsPublic(e.target.checked)}
              />
              Сделать доступной всем читателям по умолчанию
            </label>
          )}
        </div>
      )}
      {error && (
        <p style={{ marginTop: '0.75rem', color: 'var(--danger)', flexBasis: '100%' }}>{error}</p>
      )}
    </div>
  );
}

export default function LibraryPage() {
  const [library, setLibrary] = useState<Library | null>(null);
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('all');
  const positions = usePositions();

  const reload = () => {
    fetchLibrary().then((l) => setLibrary(l ?? []));
  };

  useEffect(reload, []);

  if (library === null) return <main className="toc"><p className="author">Загрузка…</p></main>;

  if (library.length === 0) {
    return (
      <main className="toc">
        <h1>Ни одной книги пока нет</h1>
        <div style={{ marginTop: '1rem' }}>
          <AddBookButton onUploaded={reload}>
            <ThemeButton />
          </AddBookButton>
        </div>
      </main>
    );
  }

  // Сортировка одна на все вкладки: сначала книги, которые читали, — последняя прочитанная
  // первой; непрочитанные идут следом в прежнем порядке (sort устойчивый). Фильтр по уровню
  // применяется уже к отсортированному списку, поэтому порядок совпадает на каждой вкладке.
  const lastRead = (id: string) => positionFor(positions, id)?.updatedAt ?? '';
  const sorted = [...library].sort((a, b) => lastRead(b.id).localeCompare(lastRead(a.id)));
  const shown = levelFilter === 'all' ? sorted : sorted.filter((b) => b.level === levelFilter);

  return (
    <main className="toc library-page">
      <h1>Библиотека</h1>

      <div style={{ marginTop: '1rem' }}>
        <LevelFilterBar value={levelFilter} onChange={setLevelFilter} />
      </div>

      <div style={{ marginTop: '1rem' }}>
        <AddBookButton onUploaded={reload}>
          <ThemeButton />
        </AddBookButton>
      </div>

      <ol className="library">
        {shown.map((b) => (
          <li key={b.id}>
            <Link href={`/books/${b.id}`}>
              {b.cover ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="cover" src={`/api/books/${b.id}/cover`} alt="" />
              ) : (
                <span className="cover placeholder">{b.title}</span>
              )}
              <span className="name">{b.title}</span>
              {b.author && <span className="author">{b.author}</span>}
              <span className="state">
                {b.words} слов, {b.chapters} глав
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </main>
  );
}
