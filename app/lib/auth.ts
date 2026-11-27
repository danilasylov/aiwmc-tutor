import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { all, one, run, tx } from './db';
import { SESSION_COOKIE, signToken } from './session-token';
import { recordConsent } from './consent';

export type Role = 'reader' | 'admin';

export interface User {
  id: string;
  login: string | null;
  name: string;
  role: Role;
  createdAt: string;
  /** false — приглашение ещё не активировано, пароля у аккаунта нет. */
  hasPassword: boolean;
}

const SESSION_DAYS = 90;
const INVITE_DAYS = 7;

// --- пароли ---------------------------------------------------------------------------

/**
 * scrypt из node:crypto, а не bcrypt/argon2: те — нативные модули, которые пришлось бы
 * собирать под архитектуру образа. N=32768 это ~33 МБ и ~100 мс на хэш; при десятках
 * учеников, которые входят раз в месяц, цена незаметна, а перебор дорожает на порядки.
 */
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 96 * 1024 * 1024 };
const KEY_LENGTH = 64;
const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: typeof SCRYPT
) => Promise<Buffer>;

export const MIN_PASSWORD_LENGTH = 10;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password.normalize('NFKC'), salt, KEY_LENGTH, SCRYPT);
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), hash.toString('base64')].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, n, r, p, saltRaw, hashRaw] = parts;
  const salt = Buffer.from(saltRaw, 'base64');
  const expected = Buffer.from(hashRaw, 'base64');
  const actual = await scryptAsync(password.normalize('NFKC'), salt, expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: SCRYPT.maxmem,
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Требования к паролю намеренно скромные: длина ловит перебор лучше, чем спецсимволы. */
export function passwordProblem(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Пароль должен быть не короче ${MIN_PASSWORD_LENGTH} символов`;
  }
  if (password.length > 128) return 'Пароль должен быть не длиннее 128 символов';
  return null;
}

// --- служебное ------------------------------------------------------------------------

function newId(): string {
  return randomBytes(16).toString('hex');
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function normalizeLogin(login: string): string {
  return login.trim().toLowerCase();
}

export function validLogin(login: string): boolean {
  return /^[a-z0-9][a-z0-9_.-]{2,31}$/.test(login);
}

function toUser(row: Record<string, unknown>): User {
  return {
    id: String(row.id),
    login: row.login === null ? null : String(row.login),
    name: String(row.name),
    role: String(row.role) as Role,
    createdAt: String(row.created_at),
    hasPassword: row.password_hash !== null,
  };
}

export function findUserById(id: string): User | null {
  const row = one('SELECT * FROM users WHERE id = ?', id);
  return row ? toUser(row) : null;
}

export function findAdmin(): User | null {
  const row = one("SELECT * FROM users WHERE role = 'admin'");
  return row ? toUser(row) : null;
}

export function isStudent(tutorId: string, studentId: string, active = true): boolean {
  const row = one(
    "SELECT password_hash FROM users WHERE id = ? AND tutor_id = ? AND role = 'reader'",
    studentId, tutorId,
  );
  return row !== null && (!active || row.password_hash !== null);
}

export function studentTutor(studentId: string): User | null {
  const row = one(
    "SELECT tutor.* FROM users JOIN users AS tutor ON tutor.id = users.tutor_id WHERE users.id = ? AND tutor.role = 'admin'",
    studentId,
  );
  return row ? toUser(row) : null;
}

export function listStudents(tutorId: string) {
  return all(
    `SELECT users.*, invites.expires_at AS invite_expires_at
       FROM users LEFT JOIN invites ON invites.user_id = users.id AND invites.purpose = 'activate'
       WHERE users.tutor_id = ? AND users.role = 'reader'
       ORDER BY users.created_at DESC, users.id DESC`,
    tutorId,
  ).map((row) => ({
    ...toUser(row),
    inviteExpiresAt: row.invite_expires_at === null ? null : String(row.invite_expires_at),
  }));
}

export type InvitePurpose = 'activate' | 'reset';

export function createInvite(userId: string, purpose: InvitePurpose = 'activate') {
  const id = newId();
  const secret = randomBytes(32).toString('base64url');
  const days = purpose === 'reset' ? 1 : INVITE_DAYS;
  const expiresAt = new Date(Date.now() + days * 86_400_000).toISOString();
  run(
    `INSERT INTO invites (id, user_id, purpose, token_hash, expires_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id, purpose) DO UPDATE SET id = excluded.id,
         token_hash = excluded.token_hash, expires_at = excluded.expires_at`,
    id, userId, purpose, sha256(secret), expiresAt,
  );
  return { token: `${id}.${secret}`, expiresAt };
}

export function provisionAccount(name: string, role: Role, tutorId: string | null, login: string | null = null) {
  return tx(() => {
    const id = newId();
    run(
      'INSERT INTO users (id, name, role, tutor_id, login, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      id, name, role, tutorId, login, new Date().toISOString(),
    );
    return { userId: id, ...createInvite(id) };
  });
}

export function inviteUrl(token: string, origin = process.env.APP_URL || 'http://localhost:3000'): string {
  return new URL(`/invite/${token}`, origin).href;
}

export function checkInvite(token: string) {
  if (!/^[a-f0-9]{32}\.[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const [id, secret] = token.split('.');
  const row = one('SELECT * FROM invites WHERE id = ?', id);
  if (!row || Date.parse(String(row.expires_at)) <= Date.now()) return null;
  if (!timingSafeEqual(Buffer.from(String(row.token_hash), 'hex'), Buffer.from(sha256(secret), 'hex'))) return null;
  const user = findUserById(String(row.user_id));
  const purpose = String(row.purpose) as InvitePurpose;
  if (!user || user.hasPassword !== (purpose === 'reset')) return null;
  return { user, inviteId: id, purpose };
}

export async function consumeInvite(
  token: string, requestedLogin: string, password: string, consent: boolean,
): Promise<{ kind: 'ok'; user: User } | { kind: 'expired' | 'login' | 'taken' | 'consent' }> {
  if (!checkInvite(token)) return { kind: 'expired' };
  const hash = await hashPassword(password);
  return tx(() => {
    const checked = checkInvite(token);
    if (!checked) return { kind: 'expired' };
    const { user, inviteId, purpose } = checked;
    const login = user.login ?? requestedLogin;
    if (purpose === 'activate' && !consent) return { kind: 'consent' };
    if (!validLogin(login)) return { kind: 'login' };
    if (one('SELECT 1 FROM users WHERE login = ? AND id <> ?', login, user.id)) return { kind: 'taken' };
    run('UPDATE users SET login = ?, password_hash = ? WHERE id = ?', login, hash, user.id);
    run('DELETE FROM invites WHERE id = ?', inviteId);
    run('DELETE FROM sessions WHERE user_id = ?', user.id);
    if (purpose === 'activate') {
      recordConsent(user.id, 'terms');
      recordConsent(user.id, 'pdn');
    }
    return { kind: 'ok', user: { ...user, login, hasPassword: true } };
  });
}

const DUMMY_HASH = `scrypt$32768$8$1$${Buffer.alloc(16).toString('base64')}$${Buffer.alloc(64).toString('base64')}`;

export async function signIn(login: string, password: string, userAgent: string | null) {
  const row = one('SELECT * FROM users WHERE login = ?', normalizeLogin(login));
  const stored = row && row.password_hash !== null ? String(row.password_hash) : DUMMY_HASH;
  const ok = await verifyPassword(password, stored);
  if (!ok || !row || row.password_hash === null) return null;
  return tx(() => {
    const current = one('SELECT * FROM users WHERE id = ? AND login = ? AND password_hash = ?', String(row.id), String(row.login), stored);
    if (!current) return null;
    const user = toUser(current);
    return { user, token: createSession(user.id, userAgent) };
  });
}

export async function changeTutorCredentials(
  userId: string, sessionId: string, login: string, currentPassword: string, newPassword: string, userAgent: string | null,
) {
  const current = one("SELECT login, password_hash FROM users WHERE id = ? AND role = 'admin'", userId);
  if (typeof current?.password_hash !== 'string') return { kind: 'stale' } as const;

  const attemptsKey = `credentials:${userId}`;
  const seconds = lockedForSeconds(attemptsKey);
  if (seconds > 0) return { kind: 'locked', seconds } as const;
  if (!await verifyPassword(currentPassword, current.password_hash)) {
    registerFailure(attemptsKey);
    return { kind: 'password' } as const;
  }
  clearFailures(attemptsKey);

  const hash = newPassword ? await hashPassword(newPassword) : current.password_hash;
  return tx(() => {
    const latest = one("SELECT login, password_hash FROM users WHERE id = ? AND role = 'admin'", userId);
    const session = one('SELECT 1 FROM sessions WHERE id = ? AND user_id = ? AND expires_at > ?', sessionId, userId, new Date().toISOString());
    if (!session || latest?.login !== current.login || latest?.password_hash !== current.password_hash) {
      return { kind: 'stale' } as const;
    }
    if (login === current.login && !newPassword) return { kind: 'unchanged' } as const;
    if (one('SELECT 1 FROM users WHERE login = ? AND id <> ?', login, userId)) return { kind: 'taken' } as const;

    run('UPDATE users SET login = ?, password_hash = ? WHERE id = ?', login, hash, userId);
    if (!newPassword) return { kind: 'ok', login, token: null } as const;

    run("DELETE FROM invites WHERE user_id = ? AND purpose = 'reset'", userId);
    destroyAllSessions(userId);
    return { kind: 'ok', login, token: createSession(userId, userAgent) } as const;
  });
}

// --- ограничитель подбора --------------------------------------------------------------

const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;
const LOCK_MS = 15 * 60 * 1000;
/**
 * Сколько живёт строка со счётчиком неудач, если успешного входа так и не случилось.
 * Ключ строки — 'login:<логин>' или 'ip:<адрес>', то есть персональные данные, а политика
 * обработки (/legal/privacy, раздел 12) обещает срок их хранения. Без уборки строка лежала
 * бы вечно: логика окна её просто игнорирует, а не удаляет, — и обещание было бы неправдой.
 */
const ATTEMPT_TTL_MS = 24 * 60 * 60 * 1000;

/** Сколько секунд осталось до конца блокировки; 0 — не заблокировано. */
export function lockedForSeconds(key: string): number {
  const row = one('SELECT until FROM login_attempts WHERE key = ?', key);
  if (!row || row.until === null) return 0;
  const left = new Date(String(row.until)).getTime() - Date.now();
  return left > 0 ? Math.ceil(left / 1000) : 0;
}

export function registerFailure(key: string): void {
  const now = new Date();
  // Уборка попутно, а не по расписанию: планировщика в проекте нет (та же причина, по которой
  // daily_stats обновляется инкрементально, см. CLAUDE.md), а таблица маленькая и пишется
  // только на неудачном входе — цена одного DELETE по индексу здесь незаметна.
  run(
    'DELETE FROM login_attempts WHERE first_at < ?',
    new Date(now.getTime() - ATTEMPT_TTL_MS).toISOString()
  );
  const row = one('SELECT count, first_at FROM login_attempts WHERE key = ?', key);
  const windowStart = row ? new Date(String(row.first_at)).getTime() : 0;
  const inWindow = row !== null && now.getTime() - windowStart < WINDOW_MS;
  const count = inWindow ? Number(row.count) + 1 : 1;
  const until = count >= MAX_ATTEMPTS ? new Date(now.getTime() + LOCK_MS).toISOString() : null;
  run(
    `INSERT INTO login_attempts (key, count, first_at, until) VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET count = excluded.count, first_at = excluded.first_at, until = excluded.until`,
    key,
    count,
    inWindow ? String(row.first_at) : now.toISOString(),
    until
  );
}

export function clearFailures(key: string): void {
  run('DELETE FROM login_attempts WHERE key = ?', key);
}

// --- сессии ---------------------------------------------------------------------------

/** Создаёт сессию и возвращает значение куки. Записать её должен вызывающий роут. */
export function createSession(userId: string, userAgent: string | null): string {
  const sessionId = newId();
  const secret = randomBytes(32).toString('base64url');
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  run(
    `INSERT INTO sessions (id, user_id, token_hash, created_at, expires_at, last_seen, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    sessionId,
    userId,
    sha256(secret),
    now.toISOString(),
    expires.toISOString(),
    now.toISOString(),
    userAgent ? userAgent.slice(0, 200) : null
  );
  return signToken({ sessionId, secret, expiresAt: expires.getTime() });
}

export function destroySession(sessionId: string): void {
  run('DELETE FROM sessions WHERE id = ?', sessionId);
}

export function destroyAllSessions(userId: string): void {
  run('DELETE FROM sessions WHERE user_id = ?', userId);
}

export function countSessions(userId: string): number {
  const row = one('SELECT count(*) AS n FROM sessions WHERE user_id = ?', userId);
  return Number(row?.n ?? 0);
}

export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax' as const,
  path: '/',
  maxAge: SESSION_DAYS * 24 * 60 * 60,
  secure: process.env.NODE_ENV === 'production',
};

export { SESSION_COOKIE };
