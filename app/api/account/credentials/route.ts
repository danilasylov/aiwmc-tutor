import { NextResponse } from 'next/server';
import { badRequest, readJson, withAdmin } from '../../../lib/api';
import {
  changeTutorCredentials,
  normalizeLogin,
  passwordProblem,
  SESSION_COOKIE,
  SESSION_COOKIE_OPTIONS,
  validLogin,
} from '../../../lib/auth';
import { currentSessionId } from '../../../lib/session';

export function PATCH(request: Request) {
  return withAdmin(request, async (user) => {
    const body = await readJson(request);
    if (typeof body?.login !== 'string' || typeof body.currentPassword !== 'string' || typeof body.newPassword !== 'string') {
      return badRequest('Введите логин и текущий пароль');
    }
    const login = normalizeLogin(body.login);
    if (!validLogin(login)) return badRequest('Логин должен содержать от 3 до 32 символов и начинаться с латинской буквы или цифры. Допустимы точки, дефисы и подчёркивания');
    if (!body.currentPassword || body.currentPassword.length > 128) return badRequest('Введите текущий пароль');
    const problem = body.newPassword ? passwordProblem(body.newPassword) : null;
    if (problem) return badRequest(problem);

    const sessionId = await currentSessionId();
    if (!sessionId) return NextResponse.json({ error: 'Нужен вход в аккаунт' }, { status: 401 });
    const result = await changeTutorCredentials(user.id, sessionId, login, body.currentPassword, body.newPassword, request.headers.get('user-agent'));
    switch (result.kind) {
      case 'ok': {
        const response = NextResponse.json({ login: result.login });
        if (result.token) response.cookies.set(SESSION_COOKIE, result.token, SESSION_COOKIE_OPTIONS);
        return response;
      }
      case 'password':
        return NextResponse.json({ error: 'Текущий пароль неверен' }, { status: 403 });
      case 'locked':
        return NextResponse.json(
          { error: `Слишком много попыток. Попробуйте через ${Math.ceil(result.seconds / 60)} мин` },
          { status: 429, headers: { 'Retry-After': String(result.seconds) } },
        );
      case 'taken':
        return NextResponse.json({ error: 'Этот логин уже занят' }, { status: 409 });
      case 'stale':
        return NextResponse.json({ error: 'Обновите страницу и попробуйте снова' }, { status: 409 });
      case 'unchanged':
        return badRequest('Укажите новый логин или пароль');
    }
  });
}
