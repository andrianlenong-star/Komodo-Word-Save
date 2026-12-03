import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { applyOrangeBackdropMatte } from './mascotMatte';

test('applyOrangeBackdropMatte removes outer orange border while preserving enclosed orange core', () => {
  // 5x5 sprite: outer orange border, 1px dark outline ring, 1x1 bright orange center scale
  const w = 5;
  const h = 5;
  const rgba = new Uint8ClampedArray(w * h * 4);

  const setPx = (x: number, y: number, r: number, g: number, b: number) => {
    const i = (y * w + x) * 4;
    rgba[i] = r;
    rgba[i + 1] = g;
    rgba[i + 2] = b;
    rgba[i + 3] = 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
        setPx(x, y, 252, 105, 14); // Exterior orange backdrop
      } else if (x === 2 && y === 2) {
        setPx(x, y, 235, 145, 35); // Interior orange scale inside mascot
      } else {
        setPx(x, y, 32, 24, 18); // Dark silhouette outline
      }
    }
  }

  applyOrangeBackdropMatte(rgba, w, h);

  assert.equal(rgba[3], 0, 'Corner backdrop pixel must be transparent');
  assert.equal(rgba[(1 * w + 1) * 4 + 3], 255, 'Outline pixel must remain opaque');
  assert.equal(rgba[(2 * w + 2) * 4 + 3], 255, 'Interior orange scale must remain 100% opaque');
});

test('applyOrangeBackdropMatte cleanly segments the real Komodo mascot PNG', () => {
  const buf = fs.readFileSync('public/assets/aistudio/image_a67bda8c.png');
  let offset = 8;
  let width = 0;
  let height = 0;
  const idat: Buffer[] = [];
  while (offset < buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    const data = buf.subarray(offset + 8, offset + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
    } else if (type === 'IDAT') {
      idat.push(data);
    }
    offset += 12 + len;
  }

  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = 3;
  const stride = width * bpp + 1;
  const recon = Buffer.alloc(width * height * bpp);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * stride];
    const rowStart = y * stride + 1;
    for (let x = 0; x < width * bpp; x++) {
      const val = raw[rowStart + x];
      const a = x >= bpp ? recon[y * width * bpp + x - bpp] : 0;
      const b = y > 0 ? recon[(y - 1) * width * bpp + x] : 0;
      const c = x >= bpp && y > 0 ? recon[(y - 1) * width * bpp + x - bpp] : 0;
      let out = val;
      if (filter === 1) out = (val + a) & 255;
      else if (filter === 2) out = (val + b) & 255;
      else if (filter === 3) out = (val + ((a + b) >> 1)) & 255;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        out = (val + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
      recon[y * width * bpp + x] = out;
    }
  }

  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    rgba[i * 4] = recon[i * 3];
    rgba[i * 4 + 1] = recon[i * 3 + 1];
    rgba[i * 4 + 2] = recon[i * 3 + 2];
    rgba[i * 4 + 3] = 255;
  }

  applyOrangeBackdropMatte(rgba, width, height);

  // Top-left corner & gap between front feet must be transparent
  assert.equal(rgba[3], 0, 'Top-left corner should be transparent');
  assert.equal(rgba[(660 * width + 400) * 4 + 3], 0, 'Floor gap between front legs should be transparent');

  // Center of Komodo face/nose/belly must be completely opaque
  assert.equal(rgba[(360 * width + 400) * 4 + 3], 255, 'Snout center must stay opaque');
  assert.equal(rgba[(490 * width + 400) * 4 + 3], 255, 'Belly center must stay opaque');
  assert.equal(rgba[(240 * width + 290) * 4 + 3], 255, 'Left eye must stay opaque');
  assert.equal(rgba[(240 * width + 510) * 4 + 3], 255, 'Right eye must stay opaque');
});
