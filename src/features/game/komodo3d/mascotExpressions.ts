import type { KomodoEmotion } from '../../../types/index';

export type MascotExpressionVariant = 'neutral' | 'joy' | 'angry';

export function getMascotExpressionVariant(emotion: KomodoEmotion): MascotExpressionVariant {
  switch (emotion) {
    case 'happy':
    case 'victory':
      return 'joy';
    case 'angry':
    case 'worried':
    case 'defeat':
      return 'angry';
    default:
      return 'neutral';
  }
}

/**
 * Coordinates calibrated to the 800x800 Komodo mascot artwork (/assets/aistudio/image_a67bda8c.png).
 */
export const MASCOT_FACE_METRICS = {
  baseSize: 800,
  leftEye: { cx: 274, cy: 222, rx: 56, ry: 50 },
  rightEye: { cx: 526, cy: 222, rx: 56, ry: 50 },
  leftCheek: { cx: 215, cy: 298, r: 44 },
  rightCheek: { cx: 582, cy: 298, r: 44 },
  mouthCenter: { cx: 400, cy: 348 },
} as const;

/**
 * Pure pixel-level verification & blending helper used for deterministic testing and optional
 * raster adjustments on 800x800 (or scaled) RGBA buffers.
 */
export function stampRadialTint(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  cx: number,
  cy: number,
  radius: number,
  tintR: number,
  tintG: number,
  tintB: number,
  strength: number,
): void {
  const x0 = Math.max(0, Math.floor(cx - radius));
  const x1 = Math.min(width - 1, Math.ceil(cx + radius));
  const y0 = Math.max(0, Math.floor(cy - radius));
  const y1 = Math.min(height - 1, Math.ceil(cy + radius));
  const r2 = radius * radius;

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;

      const idx = (y * width + x) * 4;
      if (rgba[idx + 3] < 20) continue;

      const falloff = 1 - Math.sqrt(d2) / radius;
      const alpha = strength * falloff * falloff;
      rgba[idx] = Math.round(rgba[idx] * (1 - alpha) + tintR * alpha);
      rgba[idx + 1] = Math.round(rgba[idx + 1] * (1 - alpha) + tintG * alpha);
      rgba[idx + 2] = Math.round(rgba[idx + 2] * (1 - alpha) + tintB * alpha);
    }
  }
}

/**
 * Renders a high-contrast facial expression variant ('neutral' | 'joy' | 'angry')
 * from the matted Komodo mascot base canvas while keeping scales, paws, and silhouette intact.
 */
export function renderMascotExpressionCanvas(
  baseCanvas: HTMLCanvasElement,
  variant: MascotExpressionVariant,
): HTMLCanvasElement {
  const w = baseCanvas.width || MASCOT_FACE_METRICS.baseSize;
  const h = baseCanvas.height || MASCOT_FACE_METRICS.baseSize;

  if (variant === 'neutral') {
    return baseCanvas;
  }

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  if (!ctx) return baseCanvas;

  ctx.drawImage(baseCanvas, 0, 0, w, h);

  const sx = w / MASCOT_FACE_METRICS.baseSize;
  const sy = h / MASCOT_FACE_METRICS.baseSize;
  ctx.save();
  ctx.scale(sx, sy);

  if (variant === 'joy') {
    // 1. Warm joyful rosy-peach cheek glow
    const drawCheekGlow = (cx: number, cy: number) => {
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 52);
      g.addColorStop(0, 'rgba(255, 108, 122, 0.56)');
      g.addColorStop(0.55, 'rgba(255, 148, 120, 0.28)');
      g.addColorStop(1, 'rgba(255, 160, 120, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, 52, 0, Math.PI * 2);
      ctx.fill();
    };
    drawCheekGlow(214, 304);
    drawCheekGlow(586, 304);

    // 2. Joyful eye sparkle & subtle smiling lower-cheek lift clipped cleanly to sockets
    const drawHappyEyeAccent = (
      eye: { cx: number; cy: number; rx: number; ry: number },
      flip: number,
    ) => {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(eye.cx, eye.cy, eye.rx, eye.ry, 0, 0, Math.PI * 2);
      ctx.clip();

      // Gentle upward-curving golden-tan lower cheek lift (subtle happy squint at bottom rim)
      ctx.fillStyle = '#e89d42';
      ctx.beginPath();
      ctx.moveTo(eye.cx - eye.rx, eye.cy + eye.ry);
      ctx.lineTo(eye.cx - eye.rx, eye.cy + 38);
      ctx.quadraticCurveTo(eye.cx, eye.cy + 24, eye.cx + eye.rx, eye.cy + 38);
      ctx.lineTo(eye.cx + eye.rx, eye.cy + eye.ry);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#3b210d';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(eye.cx - eye.rx + 6, eye.cy + 38);
      ctx.quadraticCurveTo(eye.cx, eye.cy + 24, eye.cx + eye.rx - 6, eye.cy + 38);
      ctx.stroke();

      // Extra twinkling catchlight star inside upper pupil
      const starX = eye.cx + flip * 16;
      const starY = eye.cy - 18;
      ctx.fillStyle = '#fffbeb';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const angle = (i * Math.PI) / 4;
        const rad = i % 2 === 0 ? 11.5 : 3.8;
        const px = starX + Math.cos(angle) * rad;
        const py = starY + Math.sin(angle) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    drawHappyEyeAccent(MASCOT_FACE_METRICS.leftEye, -1);
    drawHappyEyeAccent(MASCOT_FACE_METRICS.rightEye, 1);

    // 3. Brightened smiling mouth corners & warm tongue highlight
    ctx.strokeStyle = '#5c2810';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(258, 314);
    ctx.quadraticCurveTo(286, 336, 326, 346);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(542, 314);
    ctx.quadraticCurveTo(514, 336, 474, 346);
    ctx.stroke();

    ctx.restore();
    return out;
  }

  // variant === 'angry' (Annoyance & Anger on wrong guess)
  // 1. Flush warm crimson-orange frustration tint across forehead & cheeks
  const imgData = ctx.getImageData(0, 0, w, h);
  stampRadialTint(imgData.data, w, h, 400 * sx, 200 * sy, 120 * sx, 212, 48, 28, 0.28);
  stampRadialTint(imgData.data, w, h, 240 * sx, 286 * sy, 56 * sx, 215, 55, 35, 0.22);
  stampRadialTint(imgData.data, w, h, 560 * sx, 286 * sy, 56 * sx, 215, 55, 35, 0.22);
  ctx.putImageData(imgData, 0, 0);

  // 2. Replace happy open pink smile with an annoyed, tight frown/scowl matching tan snout scales
  ctx.save();
  const mouthCoverGrad = ctx.createLinearGradient(400, 304, 400, 396);
  mouthCoverGrad.addColorStop(0, '#eaa84e');
  mouthCoverGrad.addColorStop(0.45, '#df933c');
  mouthCoverGrad.addColorStop(1, '#c9782a');

  ctx.fillStyle = mouthCoverGrad;
  ctx.beginPath();
  ctx.moveTo(246, 316);
  ctx.quadraticCurveTo(320, 304, 400, 312);
  ctx.quadraticCurveTo(480, 304, 554, 316);
  ctx.quadraticCurveTo(540, 378, 400, 394);
  ctx.quadraticCurveTo(260, 378, 246, 316);
  ctx.closePath();
  ctx.fill();

  const scaleDots: Array<[number, number, number, string]> = [
    [315, 334, 7, '#f2ba68'],
    [340, 326, 8, '#e8a248'],
    [368, 322, 7.5, '#f2ba68'],
    [400, 320, 8, '#f0b25c'],
    [432, 322, 7.5, '#f2ba68'],
    [460, 326, 8, '#e8a248'],
    [485, 334, 7, '#f2ba68'],
    [338, 372, 8.5, '#d68332'],
    [372, 378, 9, '#de8f3b'],
    [400, 380, 9.5, '#e29642'],
    [428, 378, 9, '#de8f3b'],
    [462, 372, 8.5, '#d68332'],
  ];
  for (const [dx, dy, rad, color] of scaleDots) {
    ctx.fillStyle = color;
    ctx.strokeStyle = 'rgba(72, 36, 12, 0.35)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(dx, dy, rad * 1.15, rad * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Tight annoyed downturned frown mouth line + clenched grimace crease
  ctx.strokeStyle = '#241207';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(286, 362);
  ctx.bezierCurveTo(335, 324, 465, 324, 514, 362);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(42, 18, 6, 0.55)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(352, 362);
  ctx.quadraticCurveTo(400, 349, 448, 362);
  ctx.stroke();

  ctx.strokeStyle = '#3b1e0b';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(276, 344);
  ctx.quadraticCurveTo(282, 362, 294, 374);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(524, 344);
  ctx.quadraticCurveTo(518, 362, 506, 374);
  ctx.stroke();
  ctx.restore();

  // 3. Natural angled angry eyelids clipped strictly inside each eye socket ellipse
  const drawClippedAngryEye = (side: 'left' | 'right') => {
    const isLeft = side === 'left';
    const eye = isLeft ? MASCOT_FACE_METRICS.leftEye : MASCOT_FACE_METRICS.rightEye;
    const outerX = isLeft ? eye.cx - eye.rx - 2 : eye.cx + eye.rx + 2;
    const innerX = isLeft ? eye.cx + eye.rx + 2 : eye.cx - eye.rx - 2;
    const outerLashY = eye.cy - 28;
    const innerLashY = eye.cy + 14;

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(eye.cx, eye.cy, eye.rx, eye.ry, 0, 0, Math.PI * 2);
    ctx.clip();

    // Upper scaly eyelid sloping sharply down toward nose bridge
    const lidGrad = ctx.createLinearGradient(0, eye.cy - eye.ry, 0, innerLashY);
    lidGrad.addColorStop(0, '#2c1e14');
    lidGrad.addColorStop(0.68, '#5b3920');
    lidGrad.addColorStop(1, '#cf8339');

    ctx.fillStyle = lidGrad;
    ctx.beginPath();
    ctx.moveTo(eye.cx - eye.rx - 4, eye.cy - eye.ry - 4);
    ctx.lineTo(eye.cx + eye.rx + 4, eye.cy - eye.ry - 4);
    ctx.lineTo(innerX, innerLashY);
    ctx.quadraticCurveTo(eye.cx, (outerLashY + innerLashY) / 2 - 4, outerX, outerLashY);
    ctx.closePath();
    ctx.fill();

    // Crisp upper eyelid rim shadow + warm amber fold highlight
    ctx.strokeStyle = '#1b0f07';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(outerX, outerLashY);
    ctx.quadraticCurveTo(eye.cx, (outerLashY + innerLashY) / 2 - 4, innerX, innerLashY);
    ctx.stroke();

    ctx.strokeStyle = '#e09344';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(outerX, outerLashY - 6);
    ctx.quadraticCurveTo(eye.cx, (outerLashY + innerLashY) / 2 - 10, innerX, innerLashY - 6);
    ctx.stroke();

    // Lower squinted eyelid pushing up cleanly inside bottom of socket
    ctx.fillStyle = '#cf853c';
    ctx.beginPath();
    ctx.moveTo(eye.cx - eye.rx, eye.cy + eye.ry);
    ctx.lineTo(eye.cx - eye.rx, eye.cy + 36);
    ctx.quadraticCurveTo(eye.cx, eye.cy + 20, eye.cx + eye.rx, eye.cy + 36);
    ctx.lineTo(eye.cx + eye.rx, eye.cy + eye.ry);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#241208';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(eye.cx - eye.rx + 4, eye.cy + 36);
    ctx.quadraticCurveTo(eye.cx, eye.cy + 20, eye.cx + eye.rx - 4, eye.cy + 36);
    ctx.stroke();

    ctx.restore();
  };

  drawClippedAngryEye('left');
  drawClippedAngryEye('right');

  // Subtle furrowed brow crease lines on the snout bridge between the eyes
  ctx.strokeStyle = '#241208';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(380, 206);
  ctx.lineTo(372, 232);
  ctx.moveTo(418, 206);
  ctx.lineTo(426, 232);
  ctx.stroke();

  // Subtle comic annoyance emblem tucked neatly near upper-right brow scale
  ctx.save();
  ctx.translate(588, 128);
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  for (let q = 0; q < 4; q++) {
    ctx.save();
    ctx.rotate((q * Math.PI) / 2 + 0.25);
    ctx.beginPath();
    ctx.moveTo(5, 16);
    ctx.quadraticCurveTo(7, 7, 16, 5);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  ctx.restore();
  return out;
}
