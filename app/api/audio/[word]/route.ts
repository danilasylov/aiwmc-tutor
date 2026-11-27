import { NextResponse } from 'next/server';
import { withUser } from '../../../lib/api';
import { getWordAudio } from '../../../lib/word-audio';

/**
 * Запись произношения слова (app/lib/word-audio.ts). 404 здесь — обычный ответ, а не поломка:
 * записи для слова просто нет, и клиент произносит его синтезом (app/lib/speech.ts).
 *
 * За withUser, как и остальной контент: само по себе произношение слова не секрет, но делать
 * из сервиса открытый всем прокси к Викискладу ни к чему.
 */
export async function GET(
  request: Request,
  ctx: RouteContext<'/api/audio/[word]'>
): Promise<NextResponse> {
  return withUser(request, async () => {
    const { word } = await ctx.params;
    // Next отдаёт параметр уже раскодированным, так что декодировать ещё раз не нужно —
    // и вредно: decodeURIComponent роняет запрос на битой последовательности вроде «%zz».
    const audio = await getWordAudio(word);
    if (!audio) return NextResponse.json({ error: 'Записи нет' }, { status: 404 });
    return new NextResponse(new Uint8Array(audio.bytes), {
      headers: {
        'Content-Type': 'audio/mpeg',
        'Content-Length': String(audio.bytes.length),
        // Запись слова не меняется никогда.
        'Cache-Control': 'private, max-age=31536000, immutable',
        // Откуда файл — чтобы происхождение записи можно было проследить. Процентное
        // кодирование обязательно: в именах дикторов Lingua Libre есть не-ASCII
        // («Nattes à chat»), а значение заголовка — ByteString.
        'X-Audio-Source': encodeURIComponent(audio.file),
      },
    });
  });
}
