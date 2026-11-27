import { NextResponse } from 'next/server';
import { badRequest, readJson, withAdmin } from '../../../lib/api';
import { normWord } from '../../../lib/data';
import {
  acceptDraft,
  editMnemonic,
  listMnemonics,
  regenerateDraft,
  rejectDraft,
} from '../../../lib/mnemonics';
import type { AdminMnemonicResult } from '../../../lib/mnemonics';

/**
 * Словарь мнемоники владельца (2026-09-22): все подсказки с лайками и дизлайками, и действия над
 * одной — перегенерировать в черновик, принять черновик, оставить старую, написать свою.
 */
export async function GET(request: Request): Promise<NextResponse> {
  return withAdmin(request, () => NextResponse.json({ entries: listMnemonics() }));
}

export async function POST(request: Request): Promise<NextResponse> {
  return withAdmin(request, async (admin) => {
    const body = await readJson(request);
    const word: unknown = body?.word;
    if (typeof word !== 'string' || !word.trim()) return badRequest('Нет слова');
    const key = normWord(word);

    let result: AdminMnemonicResult;
    switch (body?.action) {
      case 'regenerate':
        result = await regenerateDraft(admin, key);
        break;
      case 'accept':
        result = acceptDraft(key);
        break;
      case 'reject':
        result = rejectDraft(key);
        break;
      case 'edit':
        if (typeof body?.text !== 'string') return badRequest('Нет текста');
        result = editMnemonic(key, body.text);
        break;
      default:
        return badRequest('Неизвестное действие');
    }
    if (!result.ok) {
      return NextResponse.json({ error: result.error, code: result.code }, { status: result.status });
    }
    return NextResponse.json({ entry: result.entry });
  });
}
