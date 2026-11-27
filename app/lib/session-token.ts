import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Разбор и подпись куки сессии — без обращений к базе, чтобы этот модуль можно было
 * импортировать в proxy.ts. Кука выглядит так:
 *
 *     <идентификатор сессии>.<секрет>.<срок в мс>.<подпись>
 *
 * Секрет проверяется по базе на сервере, а подпись — сразу, без запроса. Это разделение
 * нужно из-за статики: главы книг лежат в public/data и отдаются файловым сервером Next,
 * мимо любого кода роутов. Единственное место, где их можно закрыть, — proxy, а туда,
 * по документации Next, лезть в базу нельзя. Подпись даёт proxy достаточную проверку:
 * кука точно выдана этим сервером и ещё не просрочена.
 */

const DEV_SECRET = 'разработка-без-AUTH_SECRET-в-продакшне-так-нельзя';

export interface SessionToken {
  sessionId: string;
  secret: string;
  /** Unix-время окончания, мс. */
  expiresAt: number;
}

/**
 * Общий ключ подписи. Экспортируется, потому что подписывать приходится не только куку
 * сессии: app/lib/signed.ts тем же ключом закрывает короткоживущие куки OAuth-входа (state,
 * PKCE-verifier, проверенный профиль до согласия). Одно место, где решается, что делать без
 * AUTH_SECRET, лучше двух одинаковых.
 */
export function authKey(): string {
  const secret = process.env.AUTH_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('AUTH_SECRET не задан — сессии подписывать нечем');
  }
  return DEV_SECRET;
}

function sign(payload: string): string {
  return createHmac('sha256', authKey()).update(payload).digest('base64url');
}

export function signToken(token: SessionToken): string {
  const payload = `${token.sessionId}.${token.secret}.${token.expiresAt}`;
  return `${payload}.${sign(payload)}`;
}

/** Возвращает разобранную куку или null, если подпись не сходится либо срок вышел. */
export function verifyToken(raw: string | undefined | null): SessionToken | null {
  if (!raw) return null;
  const parts = raw.split('.');
  if (parts.length !== 4) return null;
  const [sessionId, secret, expiresRaw, signature] = parts;

  const expected = Buffer.from(sign(`${sessionId}.${secret}.${expiresRaw}`));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;

  const expiresAt = Number(expiresRaw);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return null;

  return { sessionId, secret, expiresAt };
}

export const SESSION_COOKIE = 'aiwmc_session';
