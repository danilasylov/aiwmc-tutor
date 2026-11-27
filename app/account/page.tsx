import Link from 'next/link';
import { redirect } from 'next/navigation';
import AccountCredentials from '../components/AccountCredentials';
import AccountPanel from '../components/AccountPanel';
import { studentTutor } from '../lib/auth';
import { getSessionUser } from '../lib/session';

export default async function AccountPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  return (
    <main className="toc">
      <h1>Аккаунт</h1>
      <p>{user.name} · {user.login}</p>
      {user.role === 'admin' && user.hasPassword && <AccountCredentials login={user.login ?? ''} />}
      <AccountPanel tutor={studentTutor(user.id)?.name ?? null} />
      <h2>Документы и права</h2>
      <p><Link href="/legal">Условия, обработка данных и лицензии словаря и произношения</Link></p>
    </main>
  );
}
