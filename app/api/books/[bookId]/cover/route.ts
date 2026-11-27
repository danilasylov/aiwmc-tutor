import { NextResponse } from 'next/server';
import { withUser } from '../../../../lib/api';
import { getCover } from '../../../../lib/books';

const CONTENT_TYPE: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
};

export async function GET(
  request: Request,
  ctx: RouteContext<'/api/books/[bookId]/cover'>
): Promise<NextResponse> {
  return withUser(request, async (user) => {
    const { bookId } = await ctx.params;
    const cover = getCover(user.id, bookId);
    if (!cover) return NextResponse.json({ error: 'Обложки нет' }, { status: 404 });
    return new NextResponse(new Uint8Array(cover.bytes), {
      headers: {
        'Content-Type': CONTENT_TYPE[cover.ext] ?? 'application/octet-stream',
        'Cache-Control': 'private, max-age=31536000, immutable',
      },
    });
  });
}
