import { NextResponse } from 'next/server';
import { badRequest, readJson, requestOrigin, withAdmin } from '../../../../lib/api';
import { createInvite, findUserById, inviteUrl, isStudent } from '../../../../lib/auth';
import { getSavedWords } from '../../../../lib/progress';
import { getDashboard } from '../../../../lib/stats';

export async function GET(request: Request, { params }: RouteContext<'/api/teach/students/[userId]'>) {
  return withAdmin(request, async (tutor) => {
    const { userId } = await params;
    if (!isStudent(tutor.id, userId)) return NextResponse.json({ error: 'Ученик не найден' }, { status: 404 });
    const student = findUserById(userId);
    return NextResponse.json({
      name: student?.name,
      login: student?.login,
      stats: getDashboard(userId),
      words: getSavedWords(userId),
    }, { headers: { 'Cache-Control': 'no-store' } });
  });
}

export async function POST(request: Request, { params }: RouteContext<'/api/teach/students/[userId]'>) {
  return withAdmin(request, async (tutor) => {
    const { userId } = await params;
    const purpose = (await readJson(request))?.purpose;
    if (purpose !== 'activate' && purpose !== 'reset') return badRequest('Укажите назначение ссылки');
    if (!isStudent(tutor.id, userId, false)) return NextResponse.json({ error: 'Ученик не найден' }, { status: 404 });
    if (isStudent(tutor.id, userId) !== (purpose === 'reset')) return badRequest('Ссылка этого типа недоступна для аккаунта');
    const { token, expiresAt } = createInvite(userId, purpose);
    return NextResponse.json({ expiresAt, url: inviteUrl(token, requestOrigin(request)) });
  });
}
