'use client';

import { useState, type FormEvent } from 'react';
import { clearLocalCaches } from '../lib/sync';

export default function LoginForm({ next }: { next: string }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError('');
    setBusy(true);
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ login: data.get('login'), password: data.get('password') }),
      });
      if (!response.ok) {
        setError((await response.json()).error ?? 'Не удалось войти');
        return;
      }
      clearLocalCaches();
      window.location.replace(next);
    } catch {
      setError('Не удалось связаться с сервером');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="tutor-form" onSubmit={submit}>
      <label>Логин<input name="login" autoComplete="username" autoCapitalize="none" required maxLength={32} /></label>
      <label>Пароль<input name="password" type="password" autoComplete="current-password" required maxLength={128} /></label>
      {error && <p role="alert">{error}</p>}
      <button className="btn" type="submit" disabled={busy}>{busy ? 'Входим…' : 'Войти'}</button>
    </form>
  );
}
