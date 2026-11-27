import { NextResponse } from 'next/server';
import { getSessionUser } from './session';
import type { User } from './auth';

/**
 * Общая обвязка роутов: проверка сессии и защита от запросов с чужого сайта.
 * Кука выставлена с SameSite=Lax, поэтому браузер и так не пошлёт её в межсайтовом POST;
 * сверка Origin — второй рубеж на случай, если политика куки где-то не сработает.
 */

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function sameOrigin(request: Request): boolean {
  if (!UNSAFE.has(request.method)) return true;
  const origin = request.headers.get('origin');
  // Запрос не из браузера (curl, серверный вызов) заголовка Origin не шлёт — и куки у него нет,
  // так что до этой проверки он всё равно не дойдёт без валидной сессии.
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.get('host');
  } catch {
    return false;
  }
}

/** Оборачивает обработчик: внутрь попадает уже проверенный пользователь. */
export async function withUser(
  request: Request,
  handler: (user: User) => Promise<NextResponse> | NextResponse
): Promise<NextResponse> {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: 'Запрос с чужого источника' }, { status: 403 });
  }
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Нужен вход в аккаунт' }, { status: 401 });
  return handler(user);
}

/** Адрес клиента: за Caddy настоящий IP приходит в X-Forwarded-For. */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return request.headers.get('x-real-ip') ?? 'unknown';
}

/** Публичный адрес приложения или адрес текущего локального запроса. */
export function requestOrigin(request: Request): string {
  if (process.env.APP_URL) return process.env.APP_URL;
  const url = new URL(request.url);
  const host = request.headers.get('host');
  if (host) url.host = host;
  return url.origin;
}

/** То же, но пускает только владельца сервиса. */
export async function withAdmin(
  request: Request,
  handler: (user: User) => Promise<NextResponse> | NextResponse
): Promise<NextResponse> {
  return withUser(request, (user) => {
    if (user.role !== 'admin') {
      return NextResponse.json({ error: 'Недостаточно прав' }, { status: 403 });
    }
    return handler(user);
  });
}

export function badRequest(message: string): NextResponse {
  return NextResponse.json({ error: message }, { status: 400 });
}

/** Разбирает тело запроса как JSON-объект; null — если это не объект. */
export async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    return body !== null && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}
