import { NextResponse } from 'next/server';
import { withUser } from '../../lib/api';
import { createBook, listBooks, UploadError } from '../../lib/books';
import { releaseParseSlot, tryAcquireParseSlot } from '../../lib/parse-limiter';

export async function GET(request: Request): Promise<NextResponse> {
  return withUser(request, (user) => NextResponse.json(listBooks(user.id)));
}

export async function POST(request: Request): Promise<NextResponse> {
  return withUser(request, async (user) => {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return NextResponse.json({ error: 'Ожидался multipart/form-data с файлом epub' }, { status: 400 });
    }
    const file = form.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Файл не найден' }, { status: 400 });
    }

    if (!tryAcquireParseSlot()) {
      return NextResponse.json(
        { error: 'Сервер сейчас разбирает другие книги — попробуйте через несколько секунд' },
        { status: 429 }
      );
    }
    try {
      const bytes = Buffer.from(await file.arrayBuffer());
      const isPublic = form.get('public') === '1';
      const { id } = createBook(user.id, user.role, bytes, { isPublic });
      return NextResponse.json({ id });
    } catch (error) {
      if (error instanceof UploadError) {
        return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
      }
      console.error('[books] загрузка не удалась:', error);
      return NextResponse.json({ error: 'Не удалось разобрать epub' }, { status: 500 });
    } finally {
      releaseParseSlot();
    }
  });
}
