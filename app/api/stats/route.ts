import { NextResponse } from 'next/server';
import { withUser } from '../../lib/api';
import { getDashboard } from '../../lib/stats';

export function GET(request: Request) {
  return withUser(request, (user) => NextResponse.json(getDashboard(user.id)));
}
