import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { readJson, sameOrigin } from '../../../lib/api';
import { SESSION_COOKIE, destroyAllSessions, destroySession } from '../../../lib/auth';
import { currentSessionId, getSessionUser } from '../../../lib/session';

/** `{ all: true }` — выйти на всех устройствах: пригодится, если телефон потерялся. */
export async function POST(request: Request): Promise<NextResponse> {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: 'Запрос с чужого источника' }, { status: 403 });
  }
  const body = await readJson(request);
  if (body?.all === true) {
    const user = await getSessionUser();
    if (user) destroyAllSessions(user.id);
  } else {
    const sessionId = await currentSessionId();
    if (sessionId) destroySession(sessionId);
  }
  (await cookies()).delete(SESSION_COOKIE);
  return NextResponse.json({ ok: true });
}
