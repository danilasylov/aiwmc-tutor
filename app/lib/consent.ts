import { one, run } from './db';
import { LEGAL_VERSION } from './legal';

/**
 * Учёт согласий. Единственное, что здесь происходит, — фиксация факта: кто, на что и с какой
 * редакцией документа согласился и когда. Это и есть то «подтверждение факта получения
 * согласия», которого требует часть 1 статьи 9 № 152-ФЗ от согласия, данного не письменно.
 *
 * Ценность записи — в поле version. Без него через год не ответить на единственный вопрос,
 * который вообще задают: «а с каким текстом человек согласился?» — потому что текст на сайте
 * к тому времени уже другой. Отсюда правило: правя политику или текст согласия по существу,
 * поднимайте LEGAL_VERSION в app/lib/legal.ts.
 */

export type ConsentKind = 'pdn' | 'terms';

/** Записывает согласие. Повторный вызов с той же редакцией ничего не меняет. */
export function recordConsent(userId: string, kind: ConsentKind, version = LEGAL_VERSION): void {
  run(
    `INSERT INTO consents (user_id, kind, version, at) VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, kind, version) DO NOTHING`,
    userId,
    kind,
    version,
    new Date().toISOString()
  );
}

/** Согласился ли человек с ДЕЙСТВУЮЩЕЙ редакцией обоих документов. */
export function hasCurrentConsent(userId: string): boolean {
  const row = one(
    'SELECT COUNT(*) AS n FROM consents WHERE user_id = ? AND version = ?',
    userId,
    LEGAL_VERSION
  );
  return Number(row?.n ?? 0) >= 2;
}
