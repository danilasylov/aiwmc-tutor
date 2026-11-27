import { createHash, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { one, run } from './db';
import { destroySession, findUserById } from './auth';
import { SESSION_COOKIE, verifyToken } from './session-token';
import type { User } from './auth';

/**
 * Чтение сессии из куки текущего запроса. Отдельно от auth.ts, потому что next/headers
 * работает только внутри обработки запроса, а auth.ts нужен ещё и при старте сервера
 * (создание первого аккаунта владельца).
 */

/** Продлеваем срок сессии не чаще раза в сутки — иначе запись в базу на каждый запрос. */
const SLIDE_AFTER_MS = 24 * 60 * 60 * 1000;

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/**
 * Настоящая проверка сессии: подпись куки, затем строка в базе. Подпись без базы
 * (как в proxy) не знает про выход из аккаунта и смену пароля, поэтому весь код,
 * который отдаёт или меняет данные, ходит именно сюда.
 */
export async function getSessionUser(): Promise<User | null> {
  const jar = await cookies();
  const token = verifyToken(jar.get(SESSION_COOKIE)?.value);
  if (!token) return null;

  const session = one('SELECT * FROM sessions WHERE id = ?', token.sessionId);
  if (!session) return null;

  const expected = Buffer.from(String(session.token_hash));
  const actual = Buffer.from(sha256(token.secret));
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;

  const expiresAt = new Date(String(session.expires_at)).getTime();
  if (expiresAt <= Date.now()) {
    destroySession(token.sessionId);
    return null;
  }

  const lastSeen = new Date(String(session.last_seen)).getTime();
  if (Date.now() - lastSeen > SLIDE_AFTER_MS) {
    run('UPDATE sessions SET last_seen = ? WHERE id = ?', new Date().toISOString(), token.sessionId);
  }

  return findUserById(String(session.user_id));
}

/** Идентификатор текущей сессии — нужен, чтобы «выйти» гасило именно её. */
export async function currentSessionId(): Promise<string | null> {
  const jar = await cookies();
  return verifyToken(jar.get(SESSION_COOKIE)?.value)?.sessionId ?? null;
}
