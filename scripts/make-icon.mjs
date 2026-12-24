// Draws the KodeBots mark (the purple square with two eyes) as PNG and ICO files, with no
// image program: public/icon-192.png and icon-512.png for the installed app, kodebots.ico for
// the desktop shortcut. Run again only when the mark changes; the files are kept in the project.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** True when the point is inside a rectangle with round corners. Units are those of the 32-unit drawing. */
const inRound = (x, y, left, top, w, h, r) => {
  const cx = Math.max(left + r, Math.min(left + w - r, x));
  const cy = Math.max(top + r, Math.min(top + h - r, y));
  return x >= left && x <= left + w && y >= top && y <= top + h && (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};

function draw(size) {
  const px = Buffer.alloc(size * size * 4);
  const SUB = 4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let body = 0;
      let eyes = 0;
      for (let sy = 0; sy < SUB; sy++) {
        for (let sx = 0; sx < SUB; sx++) {
          const ux = ((x + (sx + 0.5) / SUB) / size) * 32;
          const uy = ((y + (sy + 0.5) / SUB) / size) * 32;
          if (inRound(ux, uy, 0, 0, 32, 32, 10)) body++;
          if (inRound(ux, uy, 9, 11, 5, 10, 2.5) || inRound(ux, uy, 18, 11, 5, 10, 2.5)) eyes++;
        }
      }
      const total = SUB * SUB;
      const white = eyes / total;
      const i = (y * size + x) * 4;
      px[i] = Math.round(0x6b * (1 - white) + 255 * white);
      px[i + 1] = Math.round(0x4e * (1 - white) + 255 * white);
      px[i + 2] = Math.round(0xff * (1 - white) + 255 * white);
      px[i + 3] = Math.round((body / total) * 255);
    }
  }
  return px;
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc(body), body.length + 4);
  return out;
}
function png(size) {
  const px = draw(size);
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 6, 0, 0, 0], 8);
  const rows = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) px.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
/** An icon file that holds PNG pictures, which Windows reads since Vista. */
function ico(sizes) {
  const pictures = sizes.map(png);
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(sizes.length, 4);
  let at = head.length;
  sizes.forEach((size, i) => {
    const e = 6 + 16 * i;
    head[e] = size >= 256 ? 0 : size;
    head[e + 1] = size >= 256 ? 0 : size;
    head.writeUInt16LE(1, e + 4);
    head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(pictures[i].length, e + 8);
    head.writeUInt32LE(at, e + 12);
    at += pictures[i].length;
  });
  return Buffer.concat([head, ...pictures]);
}

mkdirSync(path.join(root, 'public'), { recursive: true });
writeFileSync(path.join(root, 'public', 'icon-192.png'), png(192));
writeFileSync(path.join(root, 'public', 'icon-512.png'), png(512));
writeFileSync(path.join(root, 'public', 'kodebots.ico'), ico([16, 32, 48, 256]));
console.log('icons written to public/');
