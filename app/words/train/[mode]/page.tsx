import { notFound } from 'next/navigation';
import Trainer from '../../../components/Trainer';
import { isTrainingMode } from '../../../lib/training';

/**
 * Режимы повторения живут под /words, а не отдельной вкладкой: тренировка — это действие над
 * списком слов, и раньше («Повторение» в шапке, убрано 2026-09-10) она выглядела отдельным
 * разделом, в котором нет ничего своего.
 */
export default async function TrainPage({ params }: PageProps<'/words/train/[mode]'>) {
  const { mode } = await params;
  if (!isTrainingMode(mode)) notFound();
  return <Trainer mode={mode} />;
}
