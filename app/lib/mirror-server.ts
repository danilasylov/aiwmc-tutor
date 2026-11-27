import { randomUUID } from 'node:crypto';
import { isStudent } from './auth';
import { one } from './db';
import type { MirrorSnapshot } from './mirror-protocol';

const REQUEST_TTL = 75_000;
const CONNECTION_TTL = 15_000;

interface Mirror {
  id: string;
  tutorId: string;
  tutorName: string;
  tutorSession: string;
  studentId: string;
  requestExpiresAt: number;
  viewerAt: number;
  student?: { session: string; tab: string; publishedAt: number; snapshot: MirrorSnapshot | null };
}

declare global {
  var aiwmcMirrors: Map<string, Mirror> | undefined;
  var aiwmcMirrorCleanup: ReturnType<typeof setInterval> | undefined;
}

const mirrors = globalThis.aiwmcMirrors ??= new Map();

function fresh(mirror: Mirror, now: number) {
  if (!mirror.student) return mirror.requestExpiresAt > now;
  return now - mirror.viewerAt < CONNECTION_TTL && now - mirror.student.publishedAt < CONNECTION_TTL;
}

function sessionActive(id: string, userId: string) {
  return !!one('SELECT 1 FROM sessions WHERE id = ? AND user_id = ? AND expires_at > ?', id, userId, new Date().toISOString());
}

function available(mirror: Mirror) {
  return fresh(mirror, Date.now())
    && isStudent(mirror.tutorId, mirror.studentId)
    && sessionActive(mirror.tutorSession, mirror.tutorId)
    && (!mirror.student || sessionActive(mirror.student.session, mirror.studentId));
}

function cleanup() {
  for (const [id, mirror] of mirrors) {
    if (!available(mirror)) mirrors.delete(id);
  }
}

globalThis.aiwmcMirrorCleanup ??= setInterval(cleanup, 3000).unref();

export function mirrorById(id: string) {
  const mirror = mirrors.get(id);
  if (mirror && available(mirror)) return mirror;
  mirrors.delete(id);
  return undefined;
}

export function mirrorForStudent(studentId: string) {
  for (const entry of mirrors.values()) {
    if (entry.studentId === studentId) return mirrorById(entry.id);
  }
  return undefined;
}

export function requestMirror(tutorId: string, tutorName: string, tutorSession: string, studentId: string) {
  const existing = mirrorForStudent(studentId);
  if (existing) return existing.tutorSession === tutorSession ? existing : null;
  const now = Date.now();
  const mirror: Mirror = {
    id: randomUUID(), tutorId, tutorName, tutorSession, studentId,
    requestExpiresAt: now + REQUEST_TTL, viewerAt: now,
  };
  mirrors.set(mirror.id, mirror);
  return mirror;
}

export function stopMirror(id: string) {
  mirrors.delete(id);
}
