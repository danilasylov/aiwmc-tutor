'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';

interface Student {
  id: string;
  name: string;
  login: string | null;
  hasPassword: boolean;
  inviteExpiresAt: string | null;
}

interface IssuedLink {
  name: string;
  url: string;
  expiresAt: string;
}

const date = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });

function invitationState(expiresAt: string | null) {
  return expiresAt && Date.parse(expiresAt) > Date.now() ? 'Ждёт активации' : 'Приглашение истекло';
}

export default function TeachStudents() {
  const [students, setStudents] = useState<Student[] | null>(null);
  const [name, setName] = useState('');
  const [invite, setInvite] = useState<IssuedLink | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch('/api/teach/students', { signal, cache: 'no-store' });
      if (!response.ok) throw new Error();
      setStudents((await response.json()).students);
    } catch {
      if (!signal?.aborted) setError('Не удалось загрузить учеников');
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const initial = setTimeout(() => void load(controller.signal), 0);
    const timer = setInterval(() => { if (!document.hidden) void load(controller.signal); }, 8000);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
      controller.abort();
    };
  }, [load]);

  async function issue(student?: Student) {
    const reset = student?.hasPassword ?? false;
    if (reset && !window.confirm('Выдать ссылку на сброс пароля? Её предъявитель сможет задать новый пароль и войти в аккаунт ученика.')) return;
    setBusy(true);
    setError('');
    setCopied(false);
    try {
      const response = await fetch(student ? '/api/teach/students/' + student.id : '/api/teach/students', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(student ? { purpose: reset ? 'reset' : 'activate' } : { name }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setInvite({ name: student?.name ?? name.trim(), url: data.url, expiresAt: data.expiresAt });
      if (!student) setName('');
      await load();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Не удалось выпустить ссылку');
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void issue();
  }

  return (
    <main className="toc tutor-students">
      <h1>Мои ученики</h1>
      <form className="tutor-form" onSubmit={submit}>
        <label>Имя ученика<input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required /></label>
        <button className="btn" type="submit" disabled={busy || !name.trim()}>Создать приглашение</button>
      </form>
      {invite && (
        <div className="tutor-invite">
          <label>Ссылка для {invite.name}<input readOnly value={invite.url} onFocus={(e) => e.target.select()} /></label>
          <button className="btn" type="button" onClick={async () => {
            try {
              await navigator.clipboard.writeText(invite.url);
              setCopied(true);
            } catch {
              setError('Выделите и скопируйте ссылку из поля вручную');
            }
          }}>{copied ? 'Скопировано' : 'Копировать'}</button>
          <span className="author">Действует до {date.format(new Date(invite.expiresAt))}</span>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {students === null && !error && <p>Загрузка…</p>}
      {students?.length === 0 && <p className="author">Учеников пока нет.</p>}
      <ul className="tutor-student-list">
        {students?.map((student) => (
          <li key={student.id}>
            <div>
              {student.hasPassword ? <Link href={'/teach/' + student.id}>{student.name}</Link> : <strong>{student.name}</strong>}
              <span className="author">{student.hasPassword ? student.login : invitationState(student.inviteExpiresAt)}</span>
            </div>
            <button type="button" className="btn" disabled={busy} onClick={() => void issue(student)}>
              {student.hasPassword ? 'Ссылка для сброса' : 'Новая ссылка'}
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}
