/**
 * Flood-fill orange studio backdrop removal for the Komodo mascot sprite.
 * Uses 4-edge BFS so enclosed warm-orange scales inside the dark outline stay 100% opaque.
 */
export function applyOrangeBackdropMatte(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): void {
  const total = width * height;
  if (total === 0) return;

  const bgMask = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const isBackdropPixel = (idx: number): boolean => {
    const p = idx * 4;
    const a = rgba[p + 3];
    if (a < 20) return true;
    const r = rgba[p];
    const g = rgba[p + 1];
    const b = rgba[p + 2];
    const rb = r - b;
    const rg = r - g;
    const y = Math.floor(idx / width);

    // Primary studio orange gradient + warm yellow-orange bokeh circles
    if (r >= 170 && g >= 55 && b <= 95 && rb >= 115 && rg >= 20) {
      return true;
    }

    // Soft dark-orange floor shadow strictly in the bottom floor zone
    if (y >= height * 0.74 && r >= 98 && b <= 55 && rb >= 72 && rg >= 42) {
      return true;
    }

    return false;
  };

  const tryEnqueue = (idx: number) => {
    if (bgMask[idx] === 1) return;
    if (!isBackdropPixel(idx)) return;
    bgMask[idx] = 1;
    queue[tail++] = idx;
  };

  // Seed BFS from all 4 image edges
  for (let x = 0; x < width; x++) {
    tryEnqueue(x);
    tryEnqueue((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y++) {
    tryEnqueue(y * width);
    tryEnqueue(y * width + (width - 1));
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % width;
    const y = (idx - x) / width;

    if (x > 0) tryEnqueue(idx - 1);
    if (x + 1 < width) tryEnqueue(idx + 1);
    if (y > 0) tryEnqueue(idx - width);
    if (y + 1 < height) tryEnqueue(idx + width);
  }

  // Apply transparent alpha to exterior backdrop
  for (let i = 0; i < total; i++) {
    if (bgMask[i] === 1) {
      rgba[i * 4 + 3] = 0;
    }
  }

  // 1px rim anti-alias & orange fringe decontamination along silhouette boundary
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      if (bgMask[i] === 1) continue;

      const touchesBg =
        bgMask[i - 1] === 1 ||
        bgMask[i + 1] === 1 ||
        bgMask[i - width] === 1 ||
        bgMask[i + width] === 1;
      if (!touchesBg) continue;

      const p = i * 4;
      const r = rgba[p];
      const g = rgba[p + 1];
      const b = rgba[p + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const rb = r - b;

      if (rb >= 65 && r > g + 25 && lum > 68) {
        const fade = Math.max(0.12, Math.min(1, 1 - (rb - 65) / 145));
        rgba[p + 3] = Math.round(rgba[p + 3] * fade);
        // Pull orange rim toward dark charcoal outline color
        rgba[p] = Math.round(r * 0.55 + 42 * 0.45);
        rgba[p + 1] = Math.round(g * 0.55 + 30 * 0.45);
        rgba[p + 2] = Math.round(b * 0.65 + 22 * 0.35);
      }
    }
  }
}
