import { NextResponse } from 'next/server';
import { badRequest, readJson, withUser } from '../../../lib/api';
import { recordHeartbeat } from '../../../lib/stats';

export async function POST(request: Request): Promise<NextResponse> {
  return withUser(request, async (user) => {
    const body = await readJson(request);
    const bookId = String(body?.bookId ?? '');
    const chapterId = String(body?.chapterId ?? '');
    if (!bookId || !chapterId) return badRequest('Нужны книга и глава');
    const seconds = Number(body?.seconds);
    if (!Number.isFinite(seconds) || seconds <= 0) return badRequest('Некорректная длительность');
    const deltaPercent = Number(body?.deltaPercent);
    recordHeartbeat(user.id, bookId, chapterId, seconds, Number.isFinite(deltaPercent) ? deltaPercent : 0);
    return NextResponse.json({ ok: true });
  });
}
