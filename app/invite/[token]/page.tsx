import Link from 'next/link';
import InviteForm from '../../components/InviteForm';
import { checkInvite } from '../../lib/auth';

export const metadata = { referrer: 'no-referrer', robots: { index: false, follow: false } };

export default async function InvitePage({ params }: PageProps<'/invite/[token]'>) {
  const { token } = await params;
  const invite = checkInvite(token);
  const reset = invite?.purpose === 'reset';
  return (
    <main className="toc tutor-auth">
      <h1>{reset ? 'Сброс пароля' : 'Приглашение в AIWMC-Tutor'}</h1>
      {invite ? (
        <>
          <p>{invite.user.name}</p>
          {!reset && invite.user.role === 'reader' && <p>Репетитор сможет видеть ваш дашборд и сохранённые слова. Показ текущего урока подтверждается отдельно.</p>}
          <InviteForm token={token} login={invite.user.login} reset={reset} />
        </>
      ) : <p>Ссылка использована или истекла. Попросите новую у репетитора.</p>}
      <p><Link href="/login">На страницу входа</Link></p>
    </main>
  );
}
