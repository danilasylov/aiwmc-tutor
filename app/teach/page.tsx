import { notFound, redirect } from 'next/navigation';
import TeachStudents from '../components/TeachStudents';
import { getSessionUser } from '../lib/session';

export const dynamic = 'force-dynamic';

export default async function TeachPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login?next=/teach');
  if (user.role !== 'admin') notFound();

  return <TeachStudents />;
}
