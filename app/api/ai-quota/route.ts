import { NextResponse } from 'next/server';
import { withUser } from '../../lib/api';
import { getAiQuota } from '../../lib/ai-usage';

export async function GET(request: Request): Promise<NextResponse> {
  return withUser(request, (user) => {
    return NextResponse.json({ ...getAiQuota(user.id), unlimited: false });
  });
}
