import { NextResponse } from 'next/server';
import { badRequest, readJson, requestOrigin, withAdmin } from '../../../lib/api';
import { inviteUrl, listStudents, provisionAccount } from '../../../lib/auth';

export function GET(request: Request) {
  return withAdmin(request, (user) => NextResponse.json({ students: listStudents(user.id) }, { headers: { 'Cache-Control': 'no-store' } }));
}

export function POST(request: Request) {
  return withAdmin(request, async (user) => {
    const body = await readJson(request);
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    if (name.length < 1 || name.length > 100) return badRequest('Введите имя ученика, до 100 символов');
    const { token, userId, expiresAt } = provisionAccount(name, 'reader', user.id);
    return NextResponse.json({ userId, expiresAt, url: inviteUrl(token, requestOrigin(request)) }, { status: 201 });
  });
}
