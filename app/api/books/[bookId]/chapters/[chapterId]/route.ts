import { NextResponse } from 'next/server';
import { withUser } from '../../../../../lib/api';
import { getChapterGzip } from '../../../../../lib/books';

/**
 * Глава уже лежит на диске сжатой (app/lib/storage.ts) — отдаём gzip-байты как есть,
 * с Content-Encoding: gzip. Разжимать на сервере и жать заново на каждый запрос незачем:
 * fetch() в браузере распаковывает такой ответ сам, прозрачно для кода читалки.
 */
export async function GET(
  request: Request,
  ctx: RouteContext<'/api/books/[bookId]/chapters/[chapterId]'>
): Promise<NextResponse> {
  return withUser(request, async (user) => {
    const { bookId, chapterId } = await ctx.params;
    const gz = getChapterGzip(user.id, bookId, chapterId);
    if (!gz) return NextResponse.json({ error: 'Глава не найдена' }, { status: 404 });
    return new NextResponse(new Uint8Array(gz), {
      headers: {
        'Content-Type': 'application/json',
        'Content-Encoding': 'gzip',
        // приватно и неизменяемо: содержимое главы не меняется задним числом
        'Cache-Control': 'private, max-age=31536000, immutable',
      },
    });
  });
}
