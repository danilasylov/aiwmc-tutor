import { NextResponse } from 'next/server';
import { withUser } from '../../../../lib/api';
import { getDictGzip } from '../../../../lib/books';

export async function GET(
  request: Request,
  ctx: RouteContext<'/api/books/[bookId]/dict'>
): Promise<NextResponse> {
  return withUser(request, async (user) => {
    const { bookId } = await ctx.params;
    const gz = getDictGzip(user.id, bookId);
    if (!gz) return NextResponse.json({ error: 'Книга не найдена' }, { status: 404 });
    return new NextResponse(new Uint8Array(gz), {
      headers: {
        'Content-Type': 'application/json',
        'Content-Encoding': 'gzip',
        'Cache-Control': 'private, max-age=31536000, immutable',
      },
    });
  });
}
