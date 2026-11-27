// Разовый скрипт: растеризует app/icon.svg через sharp в PNG нескольких размеров и
// вручную собирает их в app/favicon.ico (формат ICO поддерживает PNG-сжатые кадры
// начиная с Vista — sharp сам .ico не пишет, готового пакета в зависимостях нет).
// Не часть сборки — favicon.ico меняется редко, коммитится готовым файлом.
import { readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const svg = readFileSync(new URL('../app/icon.svg', import.meta.url));
const sizes = [16, 32, 48];

const pngs = await Promise.all(
  sizes.map((size) => sharp(svg, { density: 384 }).resize(size, size).png().toBuffer())
);

const dirHeader = Buffer.alloc(6);
dirHeader.writeUInt16LE(0, 0); // reserved
dirHeader.writeUInt16LE(1, 2); // type: icon
dirHeader.writeUInt16LE(sizes.length, 4);

let offset = 6 + 16 * sizes.length;
const entries = [];
const dataChunks = [];
sizes.forEach((size, i) => {
  const png = pngs[i];
  const entry = Buffer.alloc(16);
  entry.writeUInt8(size === 256 ? 0 : size, 0); // width
  entry.writeUInt8(size === 256 ? 0 : size, 1); // height
  entry.writeUInt8(0, 2); // palette
  entry.writeUInt8(0, 3); // reserved
  entry.writeUInt16LE(1, 4); // planes
  entry.writeUInt16LE(32, 6); // bit depth
  entry.writeUInt32LE(png.length, 8); // size in bytes
  entry.writeUInt32LE(offset, 12); // offset
  offset += png.length;
  entries.push(entry);
  dataChunks.push(png);
});

writeFileSync(
  new URL('../app/favicon.ico', import.meta.url),
  Buffer.concat([dirHeader, ...entries, ...dataChunks])
);

console.log(`favicon.ico: ${sizes.join('/')} px`);
