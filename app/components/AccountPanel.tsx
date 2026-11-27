'use client';

import { useState } from 'react';
import { clearLocalCaches, drain } from '../lib/sync';

export default function AccountPanel({ tutor }: { tutor: string | null }) {
  const [teacher, setTeacher] = useState(tutor);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function action(kind: 'logout' | 'leave') {
    if (kind === 'leave' && !window.confirm('Прекратить доступ репетитора к вашим словам, прогрессу и показу урока?')) return;
    setBusy(true);
    setError('');
    try {
      if (kind === 'logout') await drain();
      const response = await fetch(kind === 'logout' ? '/api/auth/logout' : '/api/account', { method: kind === 'logout' ? 'POST' : 'PATCH' });
      if (!response.ok) throw new Error();
      if (kind === 'leave') setTeacher(null);
      else {
        clearLocalCaches();
        window.location.replace('/login');
      }
    } catch {
      setError('Не удалось выполнить действие');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="tutor-form">
      {teacher && <p>Ваш репетитор · {teacher} <button type="button" className="btn" disabled={busy} onClick={() => void action('leave')}>Прекратить доступ</button></p>}
      <button type="button" className="btn" disabled={busy} onClick={() => void action('logout')}>Выйти</button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
