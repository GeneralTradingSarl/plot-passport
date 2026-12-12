// Draws the app icons (PNG and SVG) from one shape, with no image library:
// a walked plot boundary with its corners, on the brand green.
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';

const OUT = new URL('../public/', import.meta.url);
mkdirSync(OUT, { recursive: true });
const BG = [31, 93, 69], PLOT = [246, 243, 236], DOT = [224, 122, 79];
const POLY = [[0.21, 0.42], [0.45, 0.22], [0.8, 0.29], [0.76, 0.6], [0.56, 0.8], [0.27, 0.71]];

function inPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function inRounded(x, y, r) {
  if (r <= 0) return true;
  const cx = Math.min(Math.max(x, r), 1 - r), cy = Math.min(Math.max(y, r), 1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}
function draw(size, { radius, scale }) {
  const px = new Uint8Array(size * size * 4);
  const S = 4;
  const poly = POLY.map(([x, y]) => [0.5 + (x - 0.5) * scale, 0.5 + (y - 0.5) * scale]);
  const dotR = 0.04 * scale;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    let a = 0, r = 0, g = 0, b = 0;
    for (let sj = 0; sj < S; sj++) for (let si = 0; si < S; si++) {
      const x = (i + (si + 0.5) / S) / size, y = (j + (sj + 0.5) / S) / size;
      if (!inRounded(x, y, radius)) continue;
      let c = BG;
      if (inPoly(x, y, poly)) c = PLOT;
      if (poly.some(([vx, vy]) => (x - vx) ** 2 + (y - vy) ** 2 <= dotR * dotR)) c = DOT;
      a++; r += c[0]; g += c[1]; b += c[2];
    }
    const o = (j * size + i) * 4;
    if (a) { px[o] = r / a; px[o + 1] = g / a; px[o + 2] = b / a; px[o + 3] = Math.round(255 * a / (S * S)); }
  }
  return px;
}
function png(size, px) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let j = 0; j < size; j++) { raw[j * (size * 4 + 1)] = 0; Buffer.from(px.buffer, j * size * 4, size * 4).copy(raw, j * (size * 4 + 1) + 1); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
const write = (name, size, o) => writeFileSync(new URL(name, OUT), png(size, draw(size, o)));
write('icon-192.png', 192, { radius: 0.22, scale: 1 });
write('icon-512.png', 512, { radius: 0.22, scale: 1 });
write('icon-maskable-512.png', 512, { radius: 0, scale: 0.78 });
write('apple-touch-icon.png', 180, { radius: 0, scale: 0.86 });
const pts = POLY.map(([x, y]) => `${(x * 64).toFixed(1)},${(y * 64).toFixed(1)}`).join(' ');
const dots = POLY.map(([x, y]) => `<circle cx="${(x * 64).toFixed(1)}" cy="${(y * 64).toFixed(1)}" r="2.6" fill="#E07A4F"/>`).join('');
writeFileSync(new URL('favicon.svg', OUT), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#1F5D45"/><polygon points="${pts}" fill="#F6F3EC"/>${dots}</svg>\n`);
console.log('icons written');
