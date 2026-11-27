'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { clearLocalCaches } from '../lib/sync';

export default function InviteForm({ token, login, reset }: { token: string; login: string | null; reset: boolean }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (form.get('password') !== form.get('repeat')) {
      setError('Пароли не совпадают');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const response = await fetch('/api/auth/invite', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          token, login: form.get('login'), password: form.get('password'),
          acceptTerms: form.has('terms'), acceptPdn: form.has('pdn'),
        }),
      });
      if (!response.ok) {
        setError((await response.json()).error ?? 'Не удалось продолжить');
        return;
      }
      clearLocalCaches();
      window.location.replace('/');
    } catch {
      setError('Не удалось связаться с сервером');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="tutor-form" onSubmit={submit}>
      <label>Логин
        <input name="login" autoComplete="username" autoCapitalize="none" defaultValue={login ?? ''} readOnly={login !== null} required minLength={3} maxLength={32} pattern="[A-Za-z0-9][A-Za-z0-9_.\x2d]{2,31}" />
      </label>
      <label>Новый пароль<input name="password" type="password" autoComplete="new-password" minLength={10} maxLength={128} required /></label>
      <label>Повторите пароль<input name="repeat" type="password" autoComplete="new-password" minLength={10} maxLength={128} required /></label>
      {!reset && (
        <>
          <label className="tutor-check"><input type="checkbox" name="terms" required /><span>Принимаю <Link href="/legal/terms" target="_blank">условия использования</Link></span></label>
          <label className="tutor-check"><input type="checkbox" name="pdn" required /><span>Даю <Link href="/legal/consent" target="_blank">согласие на обработку данных</Link></span></label>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <button className="btn" type="submit" disabled={busy}>{busy ? 'Подождите…' : reset ? 'Сменить пароль' : 'Активировать аккаунт'}</button>
    </form>
  );
}
