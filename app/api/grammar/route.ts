import { NextResponse } from 'next/server';
import { badRequest, readJson, withUser } from '../../lib/api';
import { getLearnedRules, setLearnedRule } from '../../lib/progress';

export async function GET(request: Request): Promise<NextResponse> {
  return withUser(request, (user) => NextResponse.json({ learned: getLearnedRules(user.id) }));
}

/** Явное «отметить/снять» вместо переключателя — запрос можно безопасно повторить. */
export async function POST(request: Request): Promise<NextResponse> {
  return withUser(request, async (user) => {
    const body = await readJson(request);
    const ruleId = String(body?.ruleId ?? '');
    if (!ruleId) return badRequest('Не указано правило');
    setLearnedRule(user.id, ruleId, body?.learned === true);
    return NextResponse.json({ ok: true });
  });
}
