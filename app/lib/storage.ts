import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, rmSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';

/**
 * Хранилище книг пользователей: gzip-файлы на диске под STORAGE_PATH (по умолчанию
 * ./storage).
 * Главы и словарь книги хранятся уже сжатыми, чтобы отдавать их напрямую потоком
 * с Content-Encoding: gzip — без разжатия на сервере и повторного сжатия на каждый запрос.
 */
function root(): string {
  return resolve(/* turbopackIgnore: true */ process.env.STORAGE_PATH || 'storage');
}

/**
 * Ключ хранилища всегда собирается из чужого ввода хотя бы частично: id главы приезжает
 * прямо из адреса запроса. join()/resolve() нормализуют '..' молча, и путь уходит за
 * пределы каталога — так один подписчик мог прочитать книги другого (проверено: чтение
 * чужой главы и чужого словаря по ключу с '..' в процентном кодировании).
 *
 * Проверка стоит здесь, а не только у вызывающих: тот, кто через полгода добавит новый
 * вызов с ключом из URL, не должен снова открыть ту же дыру. Бросаем, а не возвращаем
 * null: сюда невозможно попасть при правильно собранном ключе, так что это ошибка в коде
 * или атака — и то и другое должно быть заметно, а не тихо превратиться в «файл не найден».
 */
function fullPath(key: string): string {
  const base = root();
  // resolve, а не join: абсолютный ключ ('/etc/passwd') join приклеил бы к корню как
  // относительный, resolve — вернёт его как есть, и проверка ниже его отвергнет.
  const path = resolve(base, key);
  if (path !== base && !path.startsWith(base + sep)) {
    throw new Error('Ключ хранилища выходит за пределы каталога');
  }
  return path;
}

function atomicWrite(path: string, data: Uint8Array): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, data);
  renameSync(tmp, path);
}

export function putGzip(key: string, data: Buffer | string): void {
  const buf = typeof data === 'string' ? Buffer.from(data) : data;
  atomicWrite(`${fullPath(key)}.gz`, gzipSync(buf));
}

/** Сырые gzip-байты — для прямой отдачи клиенту с Content-Encoding: gzip. */
export function getGzipRaw(key: string): Buffer | null {
  const p = `${fullPath(key)}.gz`;
  return existsSync(p) ? readFileSync(p) : null;
}

export function getGzip(key: string): Buffer | null {
  const raw = getGzipRaw(key);
  return raw ? gunzipSync(raw) : null;
}

export function putRaw(key: string, data: Buffer | Uint8Array): void {
  atomicWrite(fullPath(key), data);
}

export function getRaw(key: string): Buffer | null {
  const p = fullPath(key);
  return existsSync(p) ? readFileSync(p) : null;
}

/** Удаляет ключ или целый подкаталог (например, всю книгу целиком). */
export function removeDir(prefix: string): void {
  rmSync(fullPath(prefix), { recursive: true, force: true });
}

/**
 * Переносит подкаталог целиком — файлы книги из каталога пользователя в общий каталог
 * библиотеки, когда её владельца удаляют. renameSync, а не копирование: это один и тот же
 * том, так что перенос атомарен и не зависит от размера книги.
 *
 * Обе стороны проходят через fullPath, то есть за пределы STORAGE_PATH не уводят. Если
 * источника нет, молча ничего не делаем: книга без файлов на диске — это отдельная поломка,
 * и падать здесь означало бы заблокировать удаление аккаунта из-за неё.
 */
export function moveDir(from: string, to: string): void {
  const src = fullPath(from);
  if (!existsSync(src)) return;
  const dest = fullPath(to);
  mkdirSync(dirname(dest), { recursive: true });
  rmSync(dest, { recursive: true, force: true });
  renameSync(src, dest);
}

/** Суммарный размер на диске под ключом-каталогом — для квоты по месту. */
export function dirBytes(prefix: string): number {
  const base = fullPath(prefix);
  if (!existsSync(base)) return 0;
  let total = 0;
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      const st = statSync(p);
      if (st.isDirectory()) walk(p);
      else total += st.size;
    }
  };
  walk(base);
  return total;
}
