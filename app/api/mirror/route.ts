import { NextResponse } from 'next/server';
import { badRequest, withUser } from '../../lib/api';
import { isStudent } from '../../lib/auth';
import { MIRROR_BYTES, record, validMirrorSnapshot } from '../../lib/mirror-protocol';
import { mirrorById, mirrorForStudent, requestMirror, stopMirror } from '../../lib/mirror-server';
import { currentSessionId } from '../../lib/session';

const noStore = { 'Cache-Control': 'private, no-store' };
function outcome(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: noStore });
}

function identifier(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9-]{16,64}$/.test(value);
}

async function message(request: Request) {
  if (!request.body || Number(request.headers.get('content-length')) > MIRROR_BYTES) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let json = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return record(JSON.parse(json + decoder.decode()));
      size += value.byteLength;
      if (size > MIRROR_BYTES) {
        await reader.cancel();
        return null;
      }
      json += decoder.decode(value, { stream: true });
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export function GET(request: Request) {
  return withUser(request, async (user) => {
    const session = await currentSessionId();
    const query = new URL(request.url).searchParams;
    if (!session) return outcome({ error: 'Нужен вход в аккаунт' }, 401);
    if (user.role === 'admin') {
      const id = query.get('id');
      const mirror = identifier(id) ? mirrorById(id) : undefined;
      if (!mirror || mirror.tutorId !== user.id || mirror.tutorSession !== session) return outcome({ status: 'ended' });
      mirror.viewerAt = Date.now();
      return mirror.student
        ? outcome({ status: 'active', id, snapshot: mirror.student.snapshot })
        : outcome({ status: 'pending', id });
    }
    const mirror = mirrorForStudent(user.id);
    const tab = query.get('tab');
    if (!mirror || !identifier(tab)) return outcome({ status: 'idle' });
    if (!mirror.student) return outcome({ status: 'pending', id: mirror.id, tutor: mirror.tutorName });
    if (mirror.student.session !== session || mirror.student.tab !== tab) return outcome({ status: 'idle' });
    return outcome({ status: 'active', id: mirror.id, tutor: mirror.tutorName });
  });
}

export function POST(request: Request) {
  return withUser(request, async (user) => {
    const data = await message(request);
    const session = await currentSessionId();
    if (!data || !session) return badRequest('Неверный запрос');
    if (data.action === 'request') {
      const { studentId } = data;
      if (user.role !== 'admin' || !identifier(studentId) || !isStudent(user.id, studentId)) {
        return outcome({ error: 'Ученик не найден' }, 404);
      }
      const mirror = requestMirror(user.id, user.name, session, studentId);
      if (!mirror) return outcome({ error: 'Урок уже открыт в другом сеансе' }, 409);
      return outcome({ id: mirror.id });
    }
    const mirror = identifier(data.id) ? mirrorById(data.id) : undefined;
    if (!mirror) return outcome({ status: 'ended' }, 404);
    if (user.role === 'admin' && mirror.tutorId === user.id && mirror.tutorSession === session && data.action === 'stop') {
      stopMirror(mirror.id);
      return outcome({ status: 'ended' });
    }
    if (user.role !== 'reader' || mirror.studentId !== user.id || !identifier(data.tab)) {
      return outcome({ error: 'Недостаточно прав' }, 403);
    }
    if (!mirror.student && data.action === 'accept') {
      mirror.student = { session, tab: data.tab, publishedAt: Date.now(), snapshot: null };
      mirror.viewerAt = Date.now();
      return outcome({ status: 'active', id: mirror.id, tutor: mirror.tutorName });
    }
    if (!mirror.student && data.action === 'decline') {
      stopMirror(mirror.id);
      return outcome({ status: 'ended' });
    }
    const student = mirror.student;
    if (!student || student.session !== session || student.tab !== data.tab) {
      return outcome({ error: 'Показ включён в другой вкладке' }, 403);
    }
    if (data.action === 'stop') {
      stopMirror(mirror.id);
      return outcome({ status: 'ended' });
    }
    if (data.action === 'publish' && (data.snapshot === null || validMirrorSnapshot(data.snapshot))) {
      student.snapshot = data.snapshot;
      student.publishedAt = Date.now();
      return outcome({ status: 'active' });
    }
    return badRequest('Неверное состояние урока');
  });
}
