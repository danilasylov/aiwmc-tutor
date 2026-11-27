import { redirect } from 'next/navigation';
import LoginForm from '../components/LoginForm';
import { safeNext } from '../lib/safe-next';
import { getSessionUser } from '../lib/session';

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  if (await getSessionUser()) redirect('/');
  const next = safeNext((await searchParams).next);
  return (
    <main className="toc tutor-auth">
      <h1>AIWMC-Tutor</h1>
      <p>Войдите с логином и паролем. Для первого входа или сброса пароля попросите ссылку у репетитора.</p>
      <LoginForm next={next} />
    </main>
  );
}
