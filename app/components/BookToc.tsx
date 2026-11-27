'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { fetchBook } from '../lib/data';
import { useRole } from '../lib/me';
import { positionFor, usePositions } from '../lib/positions';
import type { BookMeta } from '../lib/types';
import { ArrowBackIcon, ArrowNextIcon, TrashIcon } from './icons';

export default function BookToc({ bookId }: { bookId: string }) {
  const [book, setBook] = useState<BookMeta | null>(null);
  const [error, setError] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const position = positionFor(usePositions(), bookId);
  const last = position?.chapterId ?? null;
  const role = useRole();
  const router = useRouter();

  useEffect(() => {
    fetchBook(bookId).then((b) => (b ? setBook(b) : setError(true)));
  }, [bookId]);

  async function handleDelete() {
    // Публичная книга исчезает не у одного человека, а у всех сразу — предупреждение
    // должно говорить именно это, иначе владелец нажмёт её так же не глядя, как обычную.
    const question = book?.isPublic
      ? `Удалить «${book.title}» из общей библиотеки? Она пропадёт у всех читателей, восстановить будет нечем.`
      : `Удалить «${book?.title}» без возможности восстановить?`;
    if (!confirm(question)) return;
    setDeleting(true);
    const res = await fetch(`/api/books/${bookId}`, { method: 'DELETE' });
    if (res.ok) router.push('/');
    else setDeleting(false);
  }

  if (error) {
    return (
      <main className="toc">
        <h1>Книга не найдена</h1>
        <p style={{ marginTop: '1.5rem' }}>
          <Link href="/">
            <ArrowBackIcon />к библиотеке
          </Link>
        </p>
      </main>
    );
  }

  if (!book) return <main className="toc"><p className="author">Загрузка…</p></main>;

  const label = book.isPublic ? 'Удалить из общей библиотеки' : 'Удалить книгу';

  return (
    <main className="toc">
      <div className="book-head">
        {/*
          Свою книгу удаляет её владелец; книгу из общей библиотеки — только владелец
          сервиса, и только этим щелчком: удаление аккаунта её больше не забирает
          (см. deleteUser в app/lib/auth.ts). Подписчику кнопку не показываем — DELETE
          для него всё равно вернёт 404, а кнопка, которая молча не срабатывает, хуже,
          чем её отсутствие.
        */}
        {(!book.isPublic || role === 'admin') && (
          <button
            type="button"
            className="book-delete"
            onClick={handleDelete}
            disabled={deleting}
            aria-label={deleting ? 'Удаляю…' : label}
            title={deleting ? 'Удаляю…' : label}
          >
            <TrashIcon />
          </button>
        )}
        {book.cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="cover" src={`/api/books/${bookId}/cover`} alt="" />
        ) : (
          <span className="cover placeholder">{book.title}</span>
        )}
        <div>
          <h1>{book.title}</h1>
          {book.author && <div className="author">{book.author}</div>}
          {position && (
            <div className="book-progress">{(position.percent * 100).toFixed(1)}% прочитано</div>
          )}
        </div>
      </div>

      {last && (
        <div style={{ marginTop: '1.5rem', display: 'flex', gap: '1.5rem' }}>
          <Link href={`/read/${bookId}/${last}`} scroll={false} style={{ color: 'var(--accent)' }}>
            продолжить чтение
            <ArrowNextIcon />
          </Link>
          <Link href="/" style={{ color: 'var(--accent)' }}>
            <ArrowBackIcon />в библиотеку
          </Link>
        </div>
      )}

      <ol>
        {book.chapters.map((c, i) => {
          const newPart = c.part && c.part !== book.chapters[i - 1]?.part;
          return (
            <li key={c.id}>
              {newPart && <div className="part">{c.part}</div>}
              <Link href={`/read/${bookId}/${c.id}`} scroll={false}>
                <span className="num">{c.index + 1}</span>
                <span className="name">{c.title}</span>
                <span className="state">{c.aux ? '—' : `${c.words} слов`}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </main>
  );
}
