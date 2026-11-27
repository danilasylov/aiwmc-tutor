import { NextResponse } from 'next/server';
import { badRequest, readJson, withUser } from '../../lib/api';
import { getPositions, setPosition } from '../../lib/progress';

export async function GET(request: Request): Promise<NextResponse> {
  return withUser(request, (user) => NextResponse.json({ positions: getPositions(user.id) }));
}

export async function PUT(request: Request): Promise<NextResponse> {
  return withUser(request, async (user) => {
    const body = await readJson(request);
    const bookId = String(body?.bookId ?? '');
    const chapterId = String(body?.chapterId ?? '');
    if (!bookId || !chapterId) return badRequest('Нужны книга и глава');
    const y = Number(body?.y);
    const percent = Number(body?.percent);
    setPosition(
      user.id,
      bookId,
      chapterId,
      Number.isFinite(y) ? y : 0,
      Number.isFinite(percent) ? percent : 0
    );
    return NextResponse.json({ ok: true });
  });
}
