'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import DashboardView from './DashboardView';
import TutorMirror from './TutorMirror';
import type { DashboardStats } from '../lib/stats';
import type { SavedWords } from '../lib/types';
import { State } from '../lib/srs';

interface StudentData {
  name: string;
  login: string;
  stats: DashboardStats;
  words: SavedWords;
}

const stages: Record<number, string> = {
  [State.New]: 'Новое',
  [State.Learning]: 'Изучает',
  [State.Review]: 'На повторении',
  [State.Relearning]: 'Переучивает',
};

export default function StudentDashboard({ userId }: { userId: string }) {
  const [data, setData] = useState<StudentData | null>(null);
  const [error, setError] = useState('');
  const [section, setSection] = useState<'dashboard' | 'words'>('dashboard');
  const [mirror, setMirror] = useState(false);

  useEffect(() => {
    if (mirror) return;
    const controller = new AbortController();
    void fetch('/api/teach/students/' + userId, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Данные ученика недоступны');
        setData(await response.json() as StudentData);
        setError('');
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setData(null);
          setError('Не удалось открыть данные ученика');
        }
      });
    return () => controller.abort();
  }, [userId, mirror, section]);

  if (!data) return <main className="toc"><p role={error ? 'alert' : 'status'}>{error || 'Загрузка…'}</p></main>;
  if (mirror) return <TutorMirror userId={userId} name={data.name} onClose={() => setMirror(false)} />;

  const words = Object.values(data.words).filter((word) => word !== undefined).sort((a, b) => a.word.localeCompare(b.word, 'en'));

  return (
    <main className="toc">
      <p><Link href="/teach">← Мои ученики</Link></p>
      <h1>{data.name}</h1>
      <p className="author">{data.login}</p>
      <button type="button" className="btn tutor-observe" onClick={() => setMirror(true)}>Наблюдать урок</button>
      <div className="range-switch" aria-label="Данные ученика">
        <button className={section === 'dashboard' ? 'seg on' : 'seg'} type="button" aria-pressed={section === 'dashboard'} onClick={() => setSection('dashboard')}>Дашборд</button>
        <button className={section === 'words' ? 'seg on' : 'seg'} type="button" aria-pressed={section === 'words'} onClick={() => setSection('words')}>Слова ({words.length})</button>
      </div>
      {section === 'dashboard' ? <DashboardView stats={data.stats} linkBooks={false} /> : (
        <section>
          <h2>Слова ученика</h2>
          {words.length === 0 && <p>Сохранённых слов пока нет.</p>}
          <ul className="tutor-student-words">
            {words.map((word) => (
              <li key={word.word}>
                <strong>{word.word}{word.starredAt ? ' ★' : ''}</strong>
                <span>{word.r.join(', ') || 'Перевод отсутствует'}</span>
                <span className="author">{stages[word.srs.state]} · повторений: {word.srs.reps}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
