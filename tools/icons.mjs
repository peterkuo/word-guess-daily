// Original 3x3 word-tile icon for Word Guess Daily (Muji warm paper + game tile palette).
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function number(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}
function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([number(data.length), input, number(crc32(input))]);
}
function roundedRectContains(x, y, rx, ry, rw, rh, rad) {
  if (x < rx || x > rx + rw || y < ry || y > ry + rh) return false;
  const cx = x < rx + rad ? rx + rad : x > rx + rw - rad ? rx + rw - rad : x;
  const cy = y < ry + rad ? ry + rad : y > ry + rh - rad ? ry + rh - rad : y;
  return (x - cx) ** 2 + (y - cy) ** 2 <= rad ** 2;
}

const bg = 0xf5f3ec;
const gridColors = [
  [0x787c7e, 0xb59f3b, 0x787c7e],
  [0x538d4e, 0x787c7e, 0xb59f3b],
  [0x538d4e, 0x538d4e, 0x538d4e]
];
const glyphWhite = 0xfffef9;

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  const pad = n * 0.14;
  const gap = n * 0.045;
  const tile = (n - pad * 2 - gap * 2) / 3;
  const rad = tile * 0.16;

  // Draw small geometric bars inside tiles to suggest crisp letterforms.
  const bar = (x, y, tx, ty, row, col) => {
    const cx = tx + tile / 2;
    const cy = ty + tile / 2;
    const w = tile * 0.44;
    const h = tile * 0.12;
    if (row === 2) {
      // Bottom row all-green victory dots / bars forming clean minimal glyphs
      if (col === 0) return roundedRectContains(x, y, cx - w * 0.42, cy - tile * 0.24, tile * 0.13, tile * 0.48, tile * 0.03) ||
        roundedRectContains(x, y, cx - w * 0.42, cy + tile * 0.11, tile * 0.36, tile * 0.13, tile * 0.03);
      if (col === 1) return roundedRectContains(x, y, cx - tile * 0.065, cy - tile * 0.24, tile * 0.13, tile * 0.48, tile * 0.03) ||
        roundedRectContains(x, y, cx - w * 0.42, cy - tile * 0.24, w * 0.84, tile * 0.12, tile * 0.03);
      return roundedRectContains(x, y, cx - w * 0.4, cy - tile * 0.24, w * 0.8, tile * 0.12, tile * 0.03) ||
        roundedRectContains(x, y, cx - w * 0.4, cy - tile * 0.06, w * 0.65, tile * 0.12, tile * 0.03) ||
        roundedRectContains(x, y, cx - w * 0.4, cy + tile * 0.12, w * 0.8, tile * 0.12, tile * 0.03);
    }
    if (row === 1 && col === 0) {
      return roundedRectContains(x, y, cx - w * 0.42, cy - tile * 0.24, w * 0.84, h, tile * 0.03) ||
        roundedRectContains(x, y, cx - w * 0.42, cy - tile * 0.24, h, tile * 0.48, tile * 0.03) ||
        roundedRectContains(x, y, cx - w * 0.42, cy - h * 0.5, w * 0.72, h, tile * 0.03);
    }
    return roundedRectContains(x, y, cx - w * 0.35, cy - h * 0.5, w * 0.7, h, tile * 0.04);
  };

  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let color = bg;
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const tx = pad + c * (tile + gap);
          const ty = pad + r * (tile + gap);
          if (roundedRectContains(x + 0.5, y + 0.5, tx, ty, tile, tile, rad)) {
            color = bar(x + 0.5, y + 0.5, tx, ty, r, c) ? glyphWhite : gridColors[r][c];
          }
        }
      }
      data.writeUIntBE(color, y * (n * 3 + 1) + 1 + x * 3, 3);
    }
  }
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([number(n), number(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
console.log('Generated Word Guess Daily icons (180, 192, 512).');
