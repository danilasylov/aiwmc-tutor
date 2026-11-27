import { notFound, redirect } from 'next/navigation';
import StudentDashboard from '../../components/StudentDashboard';
import { isStudent } from '../../lib/auth';
import { getSessionUser } from '../../lib/session';

export const dynamic = 'force-dynamic';

export default async function TeachStudentPage({ params }: PageProps<'/teach/[userId]'>) {
  const { userId } = await params;
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=/teach/${userId}`);
  if (user.role !== 'admin') notFound();

  // Без спецрежима для admin: чужих учеников не видит никто, включая владельца.
  if (!isStudent(user.id, userId)) notFound();

  return <StudentDashboard userId={userId} />;
}
