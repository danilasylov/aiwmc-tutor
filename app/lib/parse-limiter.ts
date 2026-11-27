/**
 * Разбор epub — CPU/память тяжёлая синхронная работа в теле запроса (нет очереди задач,
 * см. CLAUDE.md — «измеренная стоимость» разбора). На 2 vCPU / 2 ГБ больше двух параллельных
 * разборов рискуют утащить контейнер в своп или под OOM — ограничиваем на уровне процесса.
 */
const MAX_CONCURRENT = 2;
let active = 0;

export function tryAcquireParseSlot(): boolean {
  if (active >= MAX_CONCURRENT) return false;
  active += 1;
  return true;
}

export function releaseParseSlot(): void {
  active = Math.max(0, active - 1);
}
