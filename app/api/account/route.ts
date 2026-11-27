import { NextResponse } from 'next/server';
import { withUser } from '../../lib/api';
import { studentTutor } from '../../lib/auth';
import { run } from '../../lib/db';

export function GET(request: Request) {
  return withUser(request, (user) => {
    const tutor = studentTutor(user.id);
    return NextResponse.json({ user, tutor: tutor ? { name: tutor.name } : null }, { headers: { 'Cache-Control': 'no-store' } });
  });
}

export function PATCH(request: Request) {
  return withUser(request, (user) => {
    run('UPDATE users SET tutor_id = NULL WHERE id = ? AND tutor_id IS NOT NULL', user.id);
    run("DELETE FROM invites WHERE user_id = ? AND purpose = 'reset'", user.id);
    return NextResponse.json({ ok: true });
  });
}
