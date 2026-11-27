export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { migrate } = await import('./app/lib/db');
  migrate();
  const { installStarterLibrary } = await import('./app/lib/starter-library');
  installStarterLibrary();
  const { ensureFirstAdmin } = await import('./app/lib/bootstrap');
  ensureFirstAdmin();
}
