import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { EXTENSION_FONT_ASSETS } from '../src/extension/bundledAssets';
import { getAllExtensionFiles } from '../src/extension/generator';
import { DEFAULT_EXTENSION_CONFIG } from '../src/extension/types';

const OUT_DIR = path.resolve(process.cwd(), 'extension-dist');

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function renderIconPng(size: number): Buffer {
  const rowStride = 1 + size * 4;
  const raw = Buffer.alloc(rowStride * size);
  const radius = size * 0.22;

  for (let y = 0; y < size; y += 1) {
    const rowOffset = y * rowStride;
    raw[rowOffset] = 0;
    for (let x = 0; x < size; x += 1) {
      const px = x + 0.5;
      const py = y + 0.5;
      const dx = Math.max(radius - px, 0, px - (size - radius));
      const dy = Math.max(radius - py, 0, py - (size - radius));
      const insideRoundedRect = dx * dx + dy * dy <= radius * radius;

      const idx = rowOffset + 1 + x * 4;
      if (!insideRoundedRect) {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
        continue;
      }

      const nx = px / size;
      const ny = py / size;
      const inRibbonBox = nx >= 0.28 && nx <= 0.72 && ny >= 0.22 && ny <= 0.78;
      const notchThreshold = 0.78 - (0.15 * (0.22 - Math.abs(nx - 0.5))) / 0.22;
      const isBookmark = inRibbonBox && ny <= notchThreshold;

      if (isBookmark) {
        raw[idx] = 255;
        raw[idx + 1] = 255;
        raw[idx + 2] = 255;
        raw[idx + 3] = 255;
      } else {
        // Cobalt accent #2563EB
        raw[idx] = 37;
        raw[idx + 1] = 99;
        raw[idx + 2] = 235;
        raw[idx + 3] = 255;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const compressed = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT_DIR, 'icons'), { recursive: true });
fs.mkdirSync(path.join(OUT_DIR, 'fonts'), { recursive: true });
fs.copyFileSync(path.resolve('LICENSE'), path.join(OUT_DIR, 'LICENSE'));

const files = getAllExtensionFiles(DEFAULT_EXTENSION_CONFIG);
for (const file of files) {
  const destPath = path.join(OUT_DIR, file.path);
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, file.content, 'utf8');
}

for (const font of EXTENSION_FONT_ASSETS) {
  const destPath = path.join(OUT_DIR, font.path);
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, Buffer.from(font.base64, 'base64'));
}

for (const size of [16, 48, 128]) {
  fs.writeFileSync(path.join(OUT_DIR, 'icons', `icon${size}.png`), renderIconPng(size));
}

console.log(
  `Built unpacked Chrome extension in ${OUT_DIR} (${files.length} source files + ${EXTENSION_FONT_ASSETS.length} fonts + 3 icons)`,
);
