// Draws the app icons (original pixel art: a blue book with a red bookmark on the desktop blue).
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const ART = [
  '................',
  '..KKKKKKKKKKKK..',
  '..KLBBBBBBRRBK..',
  '..KLBBBBBBRRBK..',
  '..KLBWWWWBRRBK..',
  '..KLBBBBBBRRBK..',
  '..KLBWWWWBRBRK..',
  '..KLBBBBBBBBBK..',
  '..KLBYYBBBBBBK..',
  '..KLBYYBBBBBBK..',
  '..KLBBBBBBBBBK..',
  '..KLBBBBBBBBBK..',
  '..KLBBBBBBBBBK..',
  '..KWWWWWWWWWWK..',
  '..KKKKKKKKKKKK..',
  '................',
];
const PAL = { K: [0, 0, 0], B: [47, 95, 179], L: [143, 178, 236], R: [192, 57, 43], W: [255, 255, 255], Y: [242, 193, 46] };
const BG = [58, 110, 165];

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x, y);
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
      raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** inset: fraction of the canvas around the art (maskable icons need a safe zone). */
function draw(size, inset) {
  const art = size * (1 - 2 * inset);
  const cell = art / 16;
  const off = size * inset;
  return png(size, (x, y) => {
    const gx = Math.floor((x - off) / cell);
    const gy = Math.floor((y - off) / cell);
    const ch = ART[gy]?.[gx];
    if (ch && ch !== '.') return [...PAL[ch], 255];
    return [...BG, 255];
  });
}

mkdirSync(new URL('../public/', import.meta.url), { recursive: true });
const out = (name, buf) => writeFileSync(new URL(`../public/${name}`, import.meta.url), buf);
out('icon-192.png', draw(192, 0.06));
out('icon-512.png', draw(512, 0.06));
out('icon-maskable.png', draw(512, 0.2));
out('apple-touch-icon.png', draw(180, 0.12));
let rects = '';
ART.forEach((row, y) =>
  [...row].forEach((ch, x) => {
    if (ch !== '.') rects += `<rect x="${x}" y="${y}" width="1" height="1" fill="rgb(${PAL[ch].join(',')})"/>`;
  }),
);
out('favicon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges"><rect width="16" height="16" fill="rgb(${BG.join(',')})"/>${rects}</svg>\n`);
console.log('icons written');
