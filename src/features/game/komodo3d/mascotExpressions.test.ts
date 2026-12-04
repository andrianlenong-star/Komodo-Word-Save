import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getMascotExpressionVariant,
  stampRadialTint,
} from './mascotExpressions';

test('getMascotExpressionVariant maps correct guesses to joy and wrong guesses to angry', () => {
  assert.equal(getMascotExpressionVariant('happy'), 'joy');
  assert.equal(getMascotExpressionVariant('victory'), 'joy');
  assert.equal(getMascotExpressionVariant('angry'), 'angry');
  assert.equal(getMascotExpressionVariant('worried'), 'angry');
  assert.equal(getMascotExpressionVariant('defeat'), 'angry');
  assert.equal(getMascotExpressionVariant('idle'), 'neutral');
  assert.equal(getMascotExpressionVariant('thinking'), 'neutral');
  assert.equal(getMascotExpressionVariant('learning'), 'neutral');
  assert.equal(getMascotExpressionVariant('encouraging'), 'neutral');
});

test('stampRadialTint shifts opaque face pixels warmly without coloring transparent backdrop', () => {
  const w = 11;
  const h = 11;
  const rgba = new Uint8ClampedArray(w * h * 4);

  // Center 5x5 is opaque neutral gray, outer border is transparent (alpha = 0)
  for (let y = 3; y <= 7; y++) {
    for (let x = 3; x <= 7; x++) {
      const i = (y * w + x) * 4;
      rgba[i] = 150;
      rgba[i + 1] = 150;
      rgba[i + 2] = 150;
      rgba[i + 3] = 255;
    }
  }

  stampRadialTint(rgba, w, h, 5, 5, 5, 230, 40, 20, 0.5);

  // Transparent corner remains untouched (0,0,0,0)
  assert.equal(rgba[0], 0);
  assert.equal(rgba[3], 0);

  // Center opaque pixel shifts toward warm crimson flush
  const centerIdx = (5 * w + 5) * 4;
  assert.ok(rgba[centerIdx] > 180, 'Red channel should rise inside opaque zone');
  assert.ok(rgba[centerIdx + 2] < 100, 'Blue channel should drop inside opaque zone');
});
