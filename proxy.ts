import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, verifyToken } from './app/lib/session-token';

const publicPages = ['/login', '/invite', '/legal', '/robots.txt', '/manifest.webmanifest', '/apple-icon.png'];
const publicApi = new Set(['/api/auth/login', '/api/auth/invite']);

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (publicApi.has(pathname) || publicPages.some((p) => pathname === p || pathname.startsWith(p + '/'))) {
    return NextResponse.next();
  }
  if (verifyToken(request.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();
  if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Нужен вход в аккаунт' }, { status: 401 });
  const target = new URL('/login', request.url);
  if (pathname !== '/') target.searchParams.set('next', pathname + search);
  return NextResponse.redirect(target);
}

export const config = {
  matcher: ['/((?!_next/|fonts/|icons/|favicon.ico|icon.svg).*)'],
};
