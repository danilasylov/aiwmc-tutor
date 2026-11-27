import { fsrs, createEmptyCard, Grades, Rating, State } from 'ts-fsrs';
import type { Card, Grade } from 'ts-fsrs';
import type { SrsCard } from './types';

export { Rating, State };
export type { Grade };

const scheduler = fsrs();

function serialize(card: Card): SrsCard {
  return {
    due: card.due.toISOString(),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsed_days: card.elapsed_days,
    scheduled_days: card.scheduled_days,
    learning_steps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    last_review: card.last_review ? card.last_review.toISOString() : undefined,
  };
}

/** Новая карточка FSRS: state=New, due=сейчас (новые слова сразу готовы к первому показу). */
export function newCard(now: Date = new Date()): SrsCard {
  return serialize(createEmptyCard(now));
}

export function isDue(card: SrsCard, now: Date = new Date()): boolean {
  return new Date(card.due).getTime() <= now.getTime();
}

/** Пересчитывает расписание карточки после оценки в тренажёре повторения. */
export function gradeCard(card: SrsCard, rating: Grade, now: Date = new Date()): SrsCard {
  const { card: next } = scheduler.next(card, now, rating);
  return serialize(next);
}

export interface GradeResult {
  card: SrsCard;
  /** Сколько дней прошло с прошлого показа — уходит в review_logs для статистики этапа 3. */
  elapsedDays: number;
}

/** То же, что gradeCard, но отдаёт ещё и данные для журнала повторений. */
export function gradeCardWithLog(card: SrsCard, rating: Grade, now: Date = new Date()): GradeResult {
  const { card: next, log } = scheduler.next(card, now, rating);
  return { card: serialize(next), elapsedDays: log.elapsed_days };
}

/** Через сколько будет следующий показ при каждой из 4 оценок — подписи на кнопках тренажёра. */
export function previewIntervals(card: SrsCard, now: Date = new Date()): Record<Grade, string> {
  const preview = scheduler.repeat(card, now);
  const out = {} as Record<Grade, string>;
  for (const grade of Grades) {
    out[grade] = formatInterval(preview[grade].card.due.getTime() - now.getTime());
  }
  return out;
}

export function pluralRu(n: number, forms: [string, string, string]): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return forms[0];
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return forms[1];
  return forms[2];
}

function formatInterval(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} ${pluralRu(minutes, ['минуту', 'минуты', 'минут'])}`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} ${pluralRu(hours, ['час', 'часа', 'часов'])}`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} ${pluralRu(days, ['день', 'дня', 'дней'])}`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months} ${pluralRu(months, ['месяц', 'месяца', 'месяцев'])}`;
  const years = Math.round(months / 12);
  return `${years} ${pluralRu(years, ['год', 'года', 'лет'])}`;
}
