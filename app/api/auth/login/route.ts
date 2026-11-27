import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { badRequest, clientIp, readJson, sameOrigin } from '../../../lib/api';
import {
  SESSION_COOKIE,
  SESSION_COOKIE_OPTIONS,
  clearFailures,
  lockedForSeconds,
  normalizeLogin,
  validLogin,
  registerFailure,
  signIn,
} from '../../../lib/auth';

export async function POST(request: Request): Promise<NextResponse> {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: 'Запрос с чужого источника' }, { status: 403 });
  }

  const body = await readJson(request);
  const login = normalizeLogin(String(body?.login ?? ''));
  const password = String(body?.password ?? '');
  if (!validLogin(login) || !password || password.length > 128) return badRequest('Введите логин и пароль');

  // Два ключа: по почте — чтобы не подбирали пароль к конкретному аккаунту, по адресу —
  // чтобы не перебирали почты с одной машины. Если адрес определить не удалось (за Caddy
  // такого быть не должно, но полагаться на это нельзя), общей корзины «unknown» не заводим:
  // иначе один перебирающий заблокировал бы вход сразу всем.
  const ip = clientIp(request);
  const keys = [`login:${login}`];
  if (ip !== 'unknown') keys.push(`ip:${ip}`);
  for (const key of keys) {
    const seconds = lockedForSeconds(key);
    if (seconds > 0) {
      return NextResponse.json(
        { error: `Слишком много попыток. Попробуйте через ${Math.ceil(seconds / 60)} мин` },
        { status: 429 }
      );
    }
  }

  const session = await signIn(login, password, request.headers.get('user-agent'));
  if (!session) {
    for (const key of keys) registerFailure(key);
    // Одна и та же формулировка на «нет такого аккаунта» и «неверный пароль»: иначе форма
    // входа превращается в проверялку, у кого из знакомых есть подписка.
    return NextResponse.json({ error: 'Неверный логин или пароль' }, { status: 401 });
  }

  for (const key of keys) clearFailures(key);
  (await cookies()).set(SESSION_COOKIE, session.token, SESSION_COOKIE_OPTIONS);
  return NextResponse.json({ user: session.user });
}
