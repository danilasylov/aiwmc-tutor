'use client';

import { createStore, syncAccount } from './sync';
import type { Role } from './auth';

const store = createStore('me', async () => {
  const response = await fetch('/api/account', { cache: 'no-store' });
  if (response.status === 401) {
    const { pathname, search } = window.location;
    if (pathname !== '/login' && !pathname.startsWith('/invite/')) {
      window.location.replace('/login?next=' + encodeURIComponent(pathname + search));
    }
  }
  if (!response.ok) return null;
  const { user } = await response.json() as { user: { id: string; role: Role } };
  syncAccount(user.id);
  return user;
}, { cache: false });

export function useRole(): Role | null {
  return store.use()?.role ?? null;
}
