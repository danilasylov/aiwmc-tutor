import Reader from '../../../components/Reader';

export default async function ChapterPage({ params }: PageProps<'/read/[bookId]/[chapter]'>) {
  const { bookId, chapter } = await params;
  return <Reader bookId={bookId} chapterId={chapter} />;
}
