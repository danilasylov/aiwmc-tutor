import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { badRequest, readJson, sameOrigin } from '../../../lib/api';
import { SESSION_COOKIE, SESSION_COOKIE_OPTIONS, consumeInvite, createSession, normalizeLogin, passwordProblem } from '../../../lib/auth';

export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'Запрос с чужого источника' }, { status: 403 });
  if (process.env.NODE_ENV === 'production' && !process.env.AUTH_SECRET) {
    return NextResponse.json({ error: 'Попросите администратора завершить настройку входа' }, { status: 503 });
  }
  const body = await readJson(request);
  const token = typeof body?.token === 'string' ? body.token : '';
  const login = normalizeLogin(typeof body?.login === 'string' ? body.login : '');
  const password = typeof body?.password === 'string' ? body.password : '';
  const problem = passwordProblem(password);
  if (problem) return badRequest(problem);
  const result = await consumeInvite(token, login, password, body?.acceptTerms === true && body?.acceptPdn === true);
  if (result.kind === 'expired') return NextResponse.json({ error: 'Ссылка использована или истекла. Попросите новую.' }, { status: 410 });
  if (result.kind === 'taken') return NextResponse.json({ error: 'Логин уже занят' }, { status: 409 });
  if (result.kind !== 'ok') return badRequest(result.kind === 'consent' ? 'Подтвердите условия доступа и обработку данных' : 'Введите логин из 3–32 латинских букв, цифр, точек, дефисов или подчёркиваний');
  const tokenValue = createSession(result.user.id, request.headers.get('user-agent'));
  (await cookies()).set(SESSION_COOKIE, tokenValue, SESSION_COOKIE_OPTIONS);
  return NextResponse.json({ ok: true });
}
