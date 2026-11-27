#!/usr/bin/env node
// Подготавливает локальный файл словаря для чтения приложением.
import { ensureWikdict, openWikdict, createIndexes } from '../app/lib/dict-build.mjs';

await ensureWikdict();
const db = openWikdict({ readOnly: false });
try {
  createIndexes(db);
} finally {
  db.close();
}
console.log('WikDict готов (скачан, индексы построены).');
