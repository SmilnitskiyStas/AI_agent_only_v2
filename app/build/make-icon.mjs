// Generates build/icon.png (256x256): blue rounded square with a small "agents" graph. No dependencies.
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const N = 256;
const px = Buffer.alloc(N * N * 4);
const set = (x, y, r, g, b, a = 255) => {
  const i = (y * N + x) * 4;
  const f = a / 255;
  px[i] = Math.round(px[i] * (1 - f) + r * f);
  px[i + 1] = Math.round(px[i + 1] * (1 - f) + g * f);
  px[i + 2] = Math.round(px[i + 2] * (1 - f) + b * f);
  px[i + 3] = Math.max(px[i + 3], a);
};
const inRound = (x, y, r) => {
  const cx = Math.min(Math.max(x, r), N - 1 - r), cy = Math.min(Math.max(y, r), N - 1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  if (!inRound(x, y, 52)) continue;
  const t = (x + y) / (2 * N);
  set(x, y, Math.round(47 + 40 * t), Math.round(91 + 30 * t), Math.round(234 - 30 * t));
}
const disc = (cx, cy, r) => { for (let y = cy - r - 1; y <= cy + r + 1; y++) for (let x = cx - r - 1; x <= cx + r + 1; x++) { const d = Math.hypot(x - cx, y - cy); if (d <= r) set(x, y, 255, 255, 255); else if (d <= r + 1) set(x, y, 255, 255, 255, Math.round(255 * (r + 1 - d))); } };
const line = (x1, y1, x2, y2, w) => { const L = Math.hypot(x2 - x1, y2 - y1); for (let s = 0; s <= L; s += 0.5) disc(Math.round(x1 + ((x2 - x1) * s) / L), Math.round(y1 + ((y2 - y1) * s) / L), w); };
const C = [128, 128], A = [128, 62], B = [70, 178], D = [186, 178];
for (const p of [A, B, D]) line(C[0], C[1], p[0], p[1], 5);
disc(C[0], C[1], 26);
for (const p of [A, B, D]) disc(p[0], p[1], 17);

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
const raw = Buffer.alloc((N * 4 + 1) * N);
for (let y = 0; y < N; y++) { raw[y * (N * 4 + 1)] = 0; px.copy(raw, y * (N * 4 + 1) + 1, y * N * 4, (y + 1) * N * 4); }
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(N, 0); ihdr.writeUInt32BE(N, 4); ihdr[8] = 8; ihdr[9] = 6;
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
writeFileSync(join(dirname(fileURLToPath(import.meta.url)), "icon.png"), png);
console.log("icon.png written");
