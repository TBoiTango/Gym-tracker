// Renders the app icon (public/icons/icon.svg shapes) as the 1024×1024 PNG
// iOS needs: square, opaque, no rounded corners (iOS rounds them itself).
// Usage: node scripts/make-ios-icon.mjs <out.png>
import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";

const SIZE = 1024, SCALE = SIZE / 512, SS = 4;
const PURPLE = [0x8b, 0x5c, 0xf6], WHITE = [255, 255, 255];
// [x, y, w, h, r, colour] in the SVG's 512 grid, painted in order.
const shapes = [
  [156, 236, 200, 40, 8, WHITE],
  [100, 196, 68, 120, 14, WHITE], [118, 218, 32, 76, 6, PURPLE],
  [344, 196, 68, 120, 14, WHITE], [362, 218, 32, 76, 6, PURPLE],
];
function inside(px, py, [x, y, w, h, r]) {
  if (px < x || py < y || px > x + w || py > y + h) return false;
  const cx = Math.min(Math.max(px, x + r), x + w - r), cy = Math.min(Math.max(py, y + r), y + h - r);
  return (px - cx) ** 2 + (py - cy) ** 2 <= r * r;
}
const raw = Buffer.alloc(SIZE * (SIZE * 3 + 1));
for (let y = 0; y < SIZE; y++) {
  raw[y * (SIZE * 3 + 1)] = 0;
  for (let x = 0; x < SIZE; x++) {
    const acc = [0, 0, 0];
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const px = (x + (sx + 0.5) / SS) / SCALE, py = (y + (sy + 0.5) / SS) / SCALE;
      let c = PURPLE;
      for (const s of shapes) if (inside(px, py, s)) c = s[5];
      acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2];
    }
    const o = y * (SIZE * 3 + 1) + 1 + x * 3;
    for (let i = 0; i < 3; i++) raw[o + i] = Math.round(acc[i] / (SS * SS));
  }
}
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(SIZE, 0); ihdr.writeUInt32BE(SIZE, 4); ihdr[8] = 8; ihdr[9] = 2;
writeFileSync(process.argv[2], Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
