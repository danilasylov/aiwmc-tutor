import { createInvite, findAdmin, inviteUrl, normalizeLogin, provisionAccount, validLogin } from './auth';
import { one } from './db';

export function ensureFirstAdmin(): void {
  const login = normalizeLogin(process.env.ADMIN_LOGIN ?? '');
  if (!login) return;
  if (!validLogin(login)) throw new Error('ADMIN_LOGIN: от 3 до 32 латинских букв, цифр, точек, дефисов или подчёркиваний');
  const admin = findAdmin();
  if (admin?.hasPassword) return;
  if (admin && one("SELECT 1 FROM invites WHERE user_id = ? AND purpose = 'activate' AND expires_at > ?", admin.id, new Date().toISOString())) return;
  const invite = admin ? createInvite(admin.id) : provisionAccount('Репетитор', 'admin', null, login);
  console.log('[AIWMC-Tutor] Одноразовая ссылка первого входа:', inviteUrl(invite.token));
}
