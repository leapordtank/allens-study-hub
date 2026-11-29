// Draws the app icons (original art) as PNGs with no dependencies: a cream card, red band, mustard star.
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const CREAM = [244, 233, 210];
const RED = [217, 72, 59];
const INK = [30, 26, 23];
const MUSTARD = [232, 181, 58];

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
function png(size, px) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// star polygon (unit coords centered at 0,0)
const star = [];
for (let i = 0; i < 10; i++) {
  const r = i % 2 ? 0.42 : 1;
  const a = -Math.PI / 2 + (i * Math.PI) / 5;
  star.push([Math.cos(a) * r, Math.sin(a) * r]);
}
function inPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function distSeg(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

function draw(size, maskable) {
  const px = Buffer.alloc(size * size * 4);
  const SS = 3; // supersampling
  const pad = maskable ? 0 : 0.06;
  const r = 0.16; // corner radius
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let acc = [0, 0, 0, 0];
      for (let sy = 0; sy < SS; sy++)
        for (let sx = 0; sx < SS; sx++) {
          const u = (x + (sx + 0.5) / SS) / size;
          const v = (y + (sy + 0.5) / SS) / size;
          let c = null;
          // card shape
          const inset = pad;
          const qx = Math.max(Math.abs(u - 0.5) - (0.5 - inset - r), 0);
          const qy = Math.max(Math.abs(v - 0.5) - (0.5 - inset - r), 0);
          const d = Math.hypot(qx, qy) - r;
          if (maskable || d <= 0) {
            c = CREAM;
            const border = maskable ? -1 : -0.035;
            if (!maskable && d > border) c = INK;
            else {
              // red band
              const bandBottom = maskable ? 0.3 : 0.32;
              if (v < bandBottom) c = RED;
              if (Math.abs(v - bandBottom) < 0.014) c = INK;
              // star centered lower
              const sc = maskable ? 0.24 : 0.25;
              const sxp = (u - 0.5) / sc, syp = (v - 0.63) / sc;
              let ed = Infinity;
              for (let i = 0; i < star.length; i++) ed = Math.min(ed, distSeg(sxp, syp, star[i], star[(i + 1) % star.length]));
              if (inPoly(sxp, syp, star)) c = MUSTARD;
              if (ed < 0.075) c = INK;
              // eyes
              for (const ex of [-0.16, 0.16]) {
                const inEye = ((sxp - ex) / 0.1) ** 2 + ((syp + 0.06) / 0.15) ** 2 < 1;
                // pie cut: a wedge of paper colour pointing to the eye's centre
                const wx = sxp - ex - 0.02, wy = syp + 0.1;
                const wedge = wy < 0 && wy > -0.07 && Math.abs(wx) < -wy * 0.9;
                if (inEye && !wedge) c = INK;
              }
              // smile
              const sm = Math.hypot(sxp, syp - 0.02);
              if (syp > 0.1 && Math.abs(sm - 0.2) < 0.035 && Math.abs(sxp) < 0.16) c = INK;
            }
          }
          if (c) {
            acc[0] += c[0];
            acc[1] += c[1];
            acc[2] += c[2];
            acc[3] += 255;
          }
        }
      const n = SS * SS;
      const i = (y * size + x) * 4;
      const a = acc[3] / n;
      px[i] = a ? acc[0] / (acc[3] / 255) : 0;
      px[i + 1] = a ? acc[1] / (acc[3] / 255) : 0;
      px[i + 2] = a ? acc[2] / (acc[3] / 255) : 0;
      px[i + 3] = a;
    }
  return png(size, px);
}

mkdirSync(new URL('../public/', import.meta.url), { recursive: true });
const out = (name, buf) => writeFileSync(new URL(`../public/${name}`, import.meta.url), buf);
out('icon-192.png', draw(192, false));
out('icon-512.png', draw(512, false));
out('icon-maskable.png', draw(512, true));
out('apple-touch-icon.png', draw(180, true));
out(
  'favicon.svg',
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="4" y="4" width="56" height="56" rx="10" fill="#F4E9D2" stroke="#1E1A17" stroke-width="3"/><path d="M5.5 14a8.5 8.5 0 0 1 8.5-8.5h36a8.5 8.5 0 0 1 8.5 8.5v6.5h-53z" fill="#D9483B"/><path d="M5.5 20.5h53" stroke="#1E1A17" stroke-width="2"/><path d="m32 24 4.6 9.4 10.4 1.5-7.5 7.3 1.8 10.3L32 47.6l-9.3 4.9 1.8-10.3-7.5-7.3 10.4-1.5z" fill="#E8B53A" stroke="#1E1A17" stroke-width="2.5" stroke-linejoin="round"/></svg>\n`,
);
console.log('icons written');
