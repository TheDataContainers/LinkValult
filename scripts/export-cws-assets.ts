import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { zipSync } from 'fflate';
import { EXTENSION_FONT_ASSETS } from '../src/extension/bundledAssets';
import { getAllExtensionFiles } from '../src/extension/generator';
import { DEFAULT_EXTENSION_CONFIG } from '../src/extension/types';

const OUT_DIR = path.resolve(process.cwd(), 'cws-assets');
const EXT_DIR = path.resolve(process.cwd(), 'extension-dist');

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

function encodePng(width: number, height: number, raw: Buffer, colorType: 2 | 6): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = colorType; // 2 = RGB 24-bit opaque, 6 = RGBA 32-bit
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const compressed = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// Chrome Web Store 128x128 store icon: 96x96 artwork centered with 16px transparent margin
function renderCwsStoreIcon128(): Buffer {
  const size = 128;
  const pad = 16;
  const art = 96;
  const radius = art * 0.22;
  const rowStride = 1 + size * 4;
  const raw = Buffer.alloc(rowStride * size);

  for (let y = 0; y < size; y += 1) {
    const rowOffset = y * rowStride;
    raw[rowOffset] = 0;
    for (let x = 0; x < size; x += 1) {
      const idx = rowOffset + 1 + x * 4;
      const ax = x + 0.5 - pad;
      const ay = y + 0.5 - pad;
      if (ax < 0 || ax > art || ay < 0 || ay > art) {
        continue;
      }
      const dx = Math.max(radius - ax, 0, ax - (art - radius));
      const dy = Math.max(radius - ay, 0, ay - (art - radius));
      if (dx * dx + dy * dy > radius * radius) {
        continue;
      }

      const nx = ax / art;
      const ny = ay / art;
      const inRibbonBox = nx >= 0.28 && nx <= 0.72 && ny >= 0.22 && ny <= 0.78;
      const notchThreshold = 0.78 - (0.15 * (0.22 - Math.abs(nx - 0.5))) / 0.22;
      const isBookmark = inRibbonBox && ny <= notchThreshold;

      if (isBookmark) {
        raw[idx] = 255;
        raw[idx + 1] = 255;
        raw[idx + 2] = 255;
        raw[idx + 3] = 255;
      } else {
        raw[idx] = 37;
        raw[idx + 1] = 99;
        raw[idx + 2] = 235;
        raw[idx + 3] = 255;
      }
    }
  }
  return encodePng(size, size, raw, 6);
}

type RGB = [number, number, number];

class Canvas24 {
  width: number;
  height: number;
  rowStride: number;
  raw: Buffer;

  constructor(width: number, height: number, bg: RGB) {
    this.width = width;
    this.height = height;
    this.rowStride = 1 + width * 3;
    this.raw = Buffer.alloc(this.rowStride * height);
    for (let y = 0; y < height; y += 1) {
      const rowOffset = y * this.rowStride;
      this.raw[rowOffset] = 0;
      for (let x = 0; x < width; x += 1) {
        const idx = rowOffset + 1 + x * 3;
        this.raw[idx] = bg[0];
        this.raw[idx + 1] = bg[1];
        this.raw[idx + 2] = bg[2];
      }
    }
  }

  setPx(x: number, y: number, color: RGB) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const idx = y * this.rowStride + 1 + x * 3;
    this.raw[idx] = color[0];
    this.raw[idx + 1] = color[1];
    this.raw[idx + 2] = color[2];
  }

  fillRect(x: number, y: number, w: number, h: number, color: RGB) {
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(this.width, Math.round(x + w));
    const y1 = Math.min(this.height, Math.round(y + h));
    for (let py = y0; py < y1; py += 1) {
      for (let px = x0; px < x1; px += 1) {
        this.setPx(px, py, color);
      }
    }
  }

  fillRoundedRect(x: number, y: number, w: number, h: number, r: number, color: RGB, border?: RGB) {
    const x0 = Math.round(x);
    const y0 = Math.round(y);
    const x1 = Math.round(x + w);
    const y1 = Math.round(y + h);
    for (let py = y0; py < y1; py += 1) {
      for (let px = x0; px < x1; px += 1) {
        const lx = px + 0.5 - x0;
        const ly = py + 0.5 - y0;
        const dx = Math.max(r - lx, 0, lx - (w - r));
        const dy = Math.max(r - ly, 0, ly - (h - r));
        const distSq = dx * dx + dy * dy;
        if (distSq <= r * r) {
          const isEdge =
            border &&
            (lx <= 1 || ly <= 1 || lx >= w - 1 || ly >= h - 1 || distSq >= Math.max(0, r - 1.1) ** 2);
          this.setPx(px, py, isEdge ? border : color);
        }
      }
    }
  }

  drawBookmarkLogo(x: number, y: number, size: number) {
    const r = Math.round(size * 0.22);
    this.fillRoundedRect(x, y, size, size, r, [37, 99, 235]);
    for (let py = 0; py < size; py += 1) {
      for (let px = 0; px < size; px += 1) {
        const nx = (px + 0.5) / size;
        const ny = (py + 0.5) / size;
        const inRibbonBox = nx >= 0.28 && nx <= 0.72 && ny >= 0.22 && ny <= 0.78;
        const notchThreshold = 0.78 - (0.15 * (0.22 - Math.abs(nx - 0.5))) / 0.22;
        if (inRibbonBox && ny <= notchThreshold) {
          this.setPx(x + px, y + py, [255, 255, 255]);
        }
      }
    }
  }

  drawText(x: number, y: number, text: string, scale: number, color: RGB) {
    const upper = text.toUpperCase();
    let cx = Math.round(x);
    for (const ch of upper) {
      const glyph = FONT_3X5[ch] || FONT_3X5[' '];
      for (let row = 0; row < 5; row += 1) {
        const bits = glyph[row];
        for (let col = 0; col < 3; col += 1) {
          if (bits[col] === '1') {
            this.fillRect(cx + col * scale, y + row * scale, scale, scale, color);
          }
        }
      }
      cx += 4 * scale;
    }
  }

  toPng(): Buffer {
    return encodePng(this.width, this.height, this.raw, 2);
  }
}

const FONT_3X5: Record<string, string[]> = {
  A: ['010', '101', '111', '101', '101'],
  B: ['110', '101', '110', '101', '110'],
  C: ['011', '100', '100', '100', '011'],
  D: ['110', '101', '101', '101', '110'],
  E: ['111', '100', '110', '100', '111'],
  F: ['111', '100', '110', '100', '100'],
  G: ['011', '100', '101', '101', '011'],
  H: ['101', '101', '111', '101', '101'],
  I: ['111', '010', '010', '010', '111'],
  J: ['001', '001', '001', '101', '010'],
  K: ['101', '101', '110', '101', '101'],
  L: ['100', '100', '100', '100', '111'],
  M: ['101', '111', '101', '101', '101'],
  N: ['101', '111', '111', '101', '101'],
  O: ['010', '101', '101', '101', '010'],
  P: ['110', '101', '110', '100', '100'],
  Q: ['010', '101', '101', '111', '011'],
  R: ['110', '101', '110', '101', '101'],
  S: ['011', '100', '010', '001', '110'],
  T: ['111', '010', '010', '010', '010'],
  U: ['101', '101', '101', '101', '111'],
  V: ['101', '101', '101', '101', '010'],
  W: ['101', '101', '101', '111', '101'],
  X: ['101', '101', '010', '101', '101'],
  Y: ['101', '101', '010', '010', '010'],
  Z: ['111', '001', '010', '100', '111'],
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['110', '001', '010', '100', '111'],
  '3': ['110', '001', '010', '001', '110'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '110', '001', '110'],
  '6': ['011', '100', '111', '101', '111'],
  '7': ['111', '001', '010', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '110'],
  '-': ['000', '000', '111', '000', '000'],
  '.': ['000', '000', '000', '000', '010'],
  '/': ['001', '001', '010', '100', '100'],
  ' ': ['000', '000', '000', '000', '000'],
};

function renderSmallPromo440x280(): Buffer {
  const c = new Canvas24(440, 280, [9, 9, 11]);
  c.fillRect(0, 0, 440, 6, [37, 99, 235]);
  c.fillRoundedRect(24, 24, 392, 232, 12, [17, 18, 22], [39, 39, 42]);
  c.drawBookmarkLogo(48, 52, 52);
  c.drawText(118, 60, 'LINKVAULT', 5, [250, 250, 250]);
  c.drawText(118, 94, 'LOCAL SAVED VAULT', 2, [161, 161, 170]);
  c.fillRect(48, 128, 344, 1, [39, 39, 42]);
  c.fillRoundedRect(48, 148, 106, 80, 8, [24, 26, 32], [39, 39, 42]);
  c.drawText(62, 166, 'POST URL', 2, [96, 165, 250]);
  c.drawText(62, 190, 'DEDUP', 2, [212, 212, 216]);

  c.fillRoundedRect(167, 148, 106, 80, 8, [24, 26, 32], [39, 39, 42]);
  c.drawText(181, 166, 'OBSIDIAN', 2, [96, 165, 250]);
  c.drawText(181, 190, 'AI PACK', 2, [212, 212, 216]);

  c.fillRoundedRect(286, 148, 106, 80, 8, [16, 33, 24], [34, 197, 94]);
  c.drawText(300, 166, 'ZERO', 2, [74, 222, 128]);
  c.drawText(300, 190, 'SERVERS', 2, [134, 239, 172]);
  return c.toPng();
}

function renderMarquee1400x560(): Buffer {
  const c = new Canvas24(1400, 560, [9, 9, 11]);
  c.fillRect(0, 0, 1400, 8, [37, 99, 235]);
  c.drawBookmarkLogo(88, 112, 88);
  c.drawText(204, 124, 'LINKVAULT', 9, [255, 255, 255]);
  c.drawText(204, 190, 'EXPORT SAVED POSTS LOCALLY', 4, [161, 161, 170]);
  c.drawText(88, 276, 'CSV - JSON - OBSIDIAN - NOTION - RAG JSONL', 3, [212, 212, 216]);
  c.fillRoundedRect(88, 352, 420, 92, 10, [17, 18, 22], [39, 39, 42]);
  c.drawText(116, 382, '100 PERCENT ON-DEVICE', 3, [74, 222, 128]);
  c.fillRoundedRect(780, 88, 532, 384, 12, [17, 18, 22], [39, 39, 42]);
  c.fillRect(780, 88, 532, 56, [24, 26, 32]);
  c.drawText(812, 108, 'SAVED VAULT', 3, [250, 250, 250]);
  for (let i = 0; i < 4; i += 1) {
    const ry = 172 + i * 70;
    c.fillRoundedRect(808, ry, 476, 54, 6, [24, 26, 32], [39, 39, 42]);
    c.fillRect(828, ry + 18, 120, 10, [250, 250, 250]);
    c.fillRect(968, ry + 18, 210, 10, [113, 113, 122]);
    c.fillRect(1208, ry + 18, 52, 10, [37, 99, 235]);
  }
  return c.toPng();
}

function renderScreenshotWorkbench1280x800(): Buffer {
  const c = new Canvas24(1280, 800, [9, 9, 11]);
  c.fillRect(0, 0, 256, 800, [17, 18, 22]);
  c.fillRect(256, 0, 1, 800, [39, 39, 42]);
  c.drawBookmarkLogo(24, 20, 30);
  c.drawText(66, 26, 'LINKVAULT', 3, [250, 250, 250]);
  const nav = ['SAVED VAULT', 'SETTINGS', 'SYNC SCHEMA', 'PRIVACY', 'INSTALL'];
  nav.forEach((item, idx) => {
    const y = 92 + idx * 48;
    if (idx === 0) c.fillRoundedRect(14, y, 228, 38, 6, [24, 26, 32]);
    c.drawText(28, y + 12, item, 2, idx === 0 ? [96, 165, 250] : [161, 161, 170]);
  });

  c.fillRect(257, 0, 1023, 72, [17, 18, 22]);
  c.fillRect(257, 72, 1023, 1, [39, 39, 42]);
  c.drawText(292, 24, 'SAVED VAULT', 4, [250, 250, 250]);
  c.fillRoundedRect(1040, 18, 206, 36, 6, [37, 99, 235]);
  c.drawText(1062, 30, 'SCAN LINKEDIN', 2, [255, 255, 255]);

  c.fillRoundedRect(292, 100, 954, 118, 8, [17, 18, 22], [39, 39, 42]);
  c.drawText(316, 120, 'DEDUPLICATED POSTS AND CANONICAL URLS', 3, [250, 250, 250]);
  const formats = [
    { label: 'CSV', primary: true },
    { label: 'NOTION', primary: false },
    { label: 'OBSIDIAN', primary: false },
    { label: 'AI PACK', primary: false },
  ];
  formats.forEach((f, idx) => {
    const bx = 770 + idx * 114;
    c.fillRoundedRect(bx, 166, 104, 34, 6, f.primary ? [37, 99, 235] : [24, 26, 32], f.primary ? undefined : [63, 63, 70]);
    c.drawText(bx + 14, 178, f.label, 2, [250, 250, 250]);
  });

  c.fillRoundedRect(292, 240, 560, 520, 8, [17, 18, 22], [39, 39, 42]);
  c.fillRect(293, 241, 558, 42, [24, 26, 32]);
  c.drawText(316, 256, 'AUTHOR', 2, [161, 161, 170]);
  c.drawText(480, 256, 'POST URL', 2, [161, 161, 170]);
  c.drawText(760, 256, 'TYPE', 2, [161, 161, 170]);
  for (let r = 0; r < 6; r += 1) {
    const ry = 294 + r * 74;
    if (r === 0) c.fillRect(293, ry - 8, 558, 68, [24, 26, 32]);
    c.fillRect(316, ry + 10, 130, 12, [250, 250, 250]);
    c.fillRect(480, ry + 10, 240, 10, [96, 165, 250]);
    c.fillRect(480, ry + 30, 180, 8, [113, 113, 122]);
    c.fillRect(760, ry + 10, 56, 10, [37, 99, 235]);
    c.fillRect(310, ry + 56, 524, 1, [39, 39, 42]);
  }

  c.fillRoundedRect(872, 240, 374, 520, 8, [17, 18, 22], [39, 39, 42]);
  c.drawText(898, 266, 'POST INSPECTOR', 3, [250, 250, 250]);
  c.fillRect(898, 300, 322, 1, [39, 39, 42]);
  for (let l = 0; l < 8; l += 1) {
    c.fillRect(898, 324 + l * 28, l === 7 ? 210 : 322, 11, [161, 161, 170]);
  }
  c.fillRoundedRect(898, 588, 322, 132, 6, [24, 26, 32], [39, 39, 42]);
  c.drawText(914, 608, 'CANONICAL POST URL', 2, [250, 250, 250]);
  c.drawText(914, 636, 'PRIMARY KEY DEDUP', 2, [96, 165, 250]);
  c.drawText(914, 668, 'URN ACTIVITY SYNCED', 2, [74, 222, 128]);
  return c.toPng();
}

function renderScreenshotPrivacy1280x800(): Buffer {
  const c = new Canvas24(1280, 800, [9, 9, 11]);
  c.fillRect(0, 0, 256, 800, [17, 18, 22]);
  c.fillRect(256, 0, 1, 800, [39, 39, 42]);
  c.drawBookmarkLogo(24, 20, 30);
  c.drawText(66, 26, 'LINKVAULT', 3, [250, 250, 250]);
  const nav = ['SAVED VAULT', 'SETTINGS', 'SYNC SCHEMA', 'PRIVACY', 'INSTALL'];
  nav.forEach((item, idx) => {
    const y = 92 + idx * 48;
    if (idx === 3) c.fillRoundedRect(14, y, 228, 38, 6, [24, 26, 32]);
    c.drawText(28, y + 12, item, 2, idx === 3 ? [96, 165, 250] : [161, 161, 170]);
  });

  c.fillRect(257, 0, 1023, 72, [17, 18, 22]);
  c.fillRect(257, 72, 1023, 1, [39, 39, 42]);
  c.drawText(292, 24, 'PRIVACY AND DATA SAFETY', 4, [250, 250, 250]);

  c.fillRoundedRect(292, 104, 954, 196, 8, [17, 18, 22], [39, 39, 42]);
  c.drawText(324, 130, 'VERIFIED LOCAL STORAGE AUDIT', 3, [250, 250, 250]);
  c.drawText(920, 134, '0 REMOTE CALLS', 2, [74, 222, 128]);
  c.fillRect(324, 180, 890, 1, [39, 39, 42]);

  const metrics = [
    { val: '248', label: 'STORED POSTS' },
    { val: '248', label: 'CHECKPOINTS' },
    { val: '412 KB', label: 'DISK USAGE' },
    { val: '0', label: 'EXTERNAL APIS' },
  ];
  metrics.forEach((m, i) => {
    const mx = 324 + i * 228;
    c.drawText(mx, 206, m.label, 2, [161, 161, 170]);
    c.drawText(mx, 236, m.val, 5, [250, 250, 250]);
  });

  c.fillRoundedRect(292, 324, 954, 430, 8, [17, 18, 22], [39, 39, 42]);
  c.drawText(324, 352, 'SCOPED PERMISSIONS BOUNDARY', 3, [250, 250, 250]);
  c.fillRect(293, 396, 952, 1, [39, 39, 42]);
  const perms = ['MY-ITEMS/*', 'ACTIVETAB', 'UNLIMITED', 'DOWNLOADS'];
  perms.forEach((p, i) => {
    const py = 424 + i * 74;
    c.drawText(324, py, p, 3, [96, 165, 250]);
    c.fillRect(580, py + 4, 280, 10, [161, 161, 170]);
    c.fillRect(900, py + 4, 300, 10, [113, 113, 122]);
    c.fillRect(324, py + 42, 890, 1, [39, 39, 42]);
  });
  return c.toPng();
}

async function buildCwsUploadZip() {
  if (!fs.existsSync(EXT_DIR)) {
    throw new Error(`Expected ${EXT_DIR}. Run npm run build:extension first.`);
  }
  const files: Record<string, Uint8Array> = {};
  const walk = (dir: string, relBase = '') => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(full, rel);
      } else {
        files[rel] = new Uint8Array(fs.readFileSync(full));
      }
    }
  };
  walk(EXT_DIR);
  const zipped = zipSync(files, { level: 6 });
  fs.writeFileSync(path.join(OUT_DIR, 'linkvault-cws-upload.zip'), zipped);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  if (!fs.existsSync(path.join(EXT_DIR, 'manifest.json'))) {
    fs.mkdirSync(path.join(EXT_DIR, 'icons'), { recursive: true });
    for (const file of getAllExtensionFiles(DEFAULT_EXTENSION_CONFIG)) {
      const destPath = path.join(EXT_DIR, file.path);
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.writeFileSync(destPath, file.content, 'utf8');
    }
    for (const font of EXTENSION_FONT_ASSETS) {
      const destPath = path.join(EXT_DIR, font.path);
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.writeFileSync(destPath, Buffer.from(font.base64, 'base64'));
    }
  }

  fs.writeFileSync(path.join(OUT_DIR, 'store-icon-128.png'), renderCwsStoreIcon128());
  fs.writeFileSync(path.join(OUT_DIR, 'small-promo-440x280.png'), renderSmallPromo440x280());
  fs.writeFileSync(path.join(OUT_DIR, 'marquee-1400x560.png'), renderMarquee1400x560());
  fs.writeFileSync(path.join(OUT_DIR, 'screenshot-1-workbench-1280x800.png'), renderScreenshotWorkbench1280x800());
  fs.writeFileSync(path.join(OUT_DIR, 'screenshot-2-privacy-1280x800.png'), renderScreenshotPrivacy1280x800());
  await buildCwsUploadZip();

  console.log(`Generated Chrome Web Store assets and upload archive in ${OUT_DIR}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
