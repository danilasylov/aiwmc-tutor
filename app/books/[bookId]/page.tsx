import BookToc from '../../components/BookToc';

export default async function BookPage({ params }: PageProps<'/books/[bookId]'>) {
  const { bookId } = await params;
  return <BookToc bookId={bookId} />;
}
