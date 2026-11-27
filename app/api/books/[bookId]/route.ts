import { NextResponse } from 'next/server';
import { withUser } from '../../../lib/api';
import { deleteBook, deletePublicBook, getBook, setGenre, setLevel, UploadError } from '../../../lib/books';

export async function GET(request: Request, ctx: RouteContext<'/api/books/[bookId]'>): Promise<NextResponse> {
  return withUser(request, async (user) => {
    const { bookId } = await ctx.params;
    const book = getBook(user.id, bookId);
    if (!book) return NextResponse.json({ error: 'Книга не найдена' }, { status: 404 });
    return NextResponse.json(book);
  });
}

export async function DELETE(request: Request, ctx: RouteContext<'/api/books/[bookId]'>): Promise<NextResponse> {
  return withUser(request, async (user) => {
    const { bookId } = await ctx.params;
    let ok = deleteBook(user.id, bookId);
    // Книга из общей библиотеки, у которой больше нет владельца (его аккаунт удалён), —
    // её убирает только владелец сервиса и только этим явным запросом. Подписчику здесь
    // по-прежнему отвечаем 404: удалять чужую публичную книгу он не может.
    if (!ok && user.role === 'admin') ok = deletePublicBook(bookId);
    if (!ok) return NextResponse.json({ error: 'Книга не найдена' }, { status: 404 });
    return NextResponse.json({ ok: true });
  });
}

export async function PATCH(request: Request, ctx: RouteContext<'/api/books/[bookId]'>): Promise<NextResponse> {
  return withUser(request, async (user) => {
    const { bookId } = await ctx.params;
    let body: { genre?: string | null; level?: string | null };
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Ожидался JSON' }, { status: 400 });
    }
    try {
      let ok = true;
      if ('genre' in body) ok = setGenre(user.id, bookId, body.genre ?? null) && ok;
      if ('level' in body) ok = setLevel(user.id, bookId, body.level ?? null) && ok;
      if (!ok) return NextResponse.json({ error: 'Книга не найдена' }, { status: 404 });
      return NextResponse.json({ ok: true });
    } catch (error) {
      if (error instanceof UploadError) {
        return NextResponse.json({ error: error.message }, { status: error.status });
      }
      throw error;
    }
  });
}
