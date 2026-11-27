// Проверка размеров ZIP по центральному каталогу — до полной распаковки fflate'ом.
// Читает только заголовки записей (без разжатия), поэтому zip-бомба отсекается
// прежде, чем на неё будет потрачена память.
//
// ZIP64 не поддержан: при файлах/архивах, требующих ZIP64-полей, размеры в заголовке
// читаются как 0xffffffff (~4 ГБ) — это само по себе валит проверку maxUncompressed,
// так что случай безопасно отклоняется, просто не с точным числом.

const EOCD_SIG = 0x06054b50;
const CD_SIG = 0x02014b50;

export function checkZipBounds(buffer, { maxEntries = 5000, maxUncompressed = 300 * 1024 * 1024 } = {}) {
  const buf = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);

  const minPos = Math.max(0, buf.length - 65557); // 22 байта EOCD + до 65535 байт комментария
  let eocd = -1;
  for (let i = buf.length - 22; i >= minPos; i--) {
    if (dv.getUint32(i, true) === EOCD_SIG) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new Error('Повреждённый .epub: не найден конец центрального каталога ZIP');

  const total = dv.getUint16(eocd + 10, true);
  const cdOffset = dv.getUint32(eocd + 16, true);
  if (total > maxEntries) throw new Error(`Слишком много файлов в архиве: ${total}`);

  let pos = cdOffset;
  let uncompressedTotal = 0;
  for (let i = 0; i < total; i++) {
    if (pos + 46 > buf.length || dv.getUint32(pos, true) !== CD_SIG) {
      throw new Error('Повреждённый .epub: неверный центральный каталог ZIP');
    }
    const uncompSize = dv.getUint32(pos + 24, true);
    const nameLen = dv.getUint16(pos + 28, true);
    const extraLen = dv.getUint16(pos + 30, true);
    const commentLen = dv.getUint16(pos + 32, true);

    uncompressedTotal += uncompSize;
    if (uncompressedTotal > maxUncompressed) {
      throw new Error('Архив разворачивается в слишком большой объём данных');
    }
    pos += 46 + nameLen + extraLen + commentLen;
  }
}
