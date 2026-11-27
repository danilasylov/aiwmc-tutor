'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

export default function AccountCredentials({ login }: { login: string }) {
  const router = useRouter();
  const [username, setUsername] = useState(login);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const newPassword = fields.get('newPassword');
    setSaved(false);
    if (newPassword !== fields.get('repeatPassword')) {
      setError('Новые пароли не совпадают');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const response = await fetch('/api/account/credentials', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ login: username, currentPassword: fields.get('currentPassword'), newPassword }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error ?? 'Не удалось сохранить изменения');
        return;
      }
      form.reset();
      setUsername(result.login);
      setSaved(true);
      router.refresh();
    } catch {
      setError('Не удалось связаться с сервером');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="account-credentials" aria-labelledby="account-credentials-title">
      <h2 id="account-credentials-title">Логин и пароль</h2>
      <form className="tutor-form" method="post" onSubmit={submit} onChange={() => setSaved(false)}>
        <label>Логин
          <input name="login" autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={(event) => setUsername(event.target.value)} required minLength={3} maxLength={32} pattern="[A-Za-z0-9][A-Za-z0-9_.\x2d]{2,31}" title="От 3 до 32 латинских букв, цифр, точек, дефисов или подчёркиваний" disabled={busy} />
        </label>
        <label>Текущий пароль
          <input name="currentPassword" type="password" autoComplete="current-password" required maxLength={128} disabled={busy} />
        </label>
        <label>Новый пароль
          <input name="newPassword" type="password" autoComplete="new-password" minLength={10} maxLength={128} aria-describedby="account-new-password-hint" disabled={busy} />
        </label>
        <small id="account-new-password-hint">От 10 символов. Для смены только логина оставьте поле пустым.</small>
        <label>Повторите новый пароль
          <input name="repeatPassword" type="password" autoComplete="new-password" minLength={10} maxLength={128} disabled={busy} />
        </label>
        {error && <p role="alert">{error}</p>}
        {saved && <p role="status">Изменения сохранены</p>}
        <button className="btn" type="submit" disabled={busy}>{busy ? 'Сохраняем…' : 'Сохранить изменения'}</button>
      </form>
    </section>
  );
}
