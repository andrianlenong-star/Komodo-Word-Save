import * as THREE from 'three';
import type { KomodoEmotion } from '../../../types/index';
import { applyOrangeBackdropMatte } from './mascotMatte';
import {
  getMascotExpressionVariant,
  renderMascotExpressionCanvas,
  type MascotExpressionVariant,
} from './mascotExpressions';

export interface KomodoRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  spriteMesh: THREE.Mesh;
  spriteMaterial: THREE.MeshBasicMaterial;
  shadowMesh: THREE.Mesh;
  shadowMaterial: THREE.MeshBasicMaterial;
  thinkingGroup: THREE.Group;
  learningGroup: THREE.Group;
  angerGroup: THREE.Group;
  auraRing: THREE.Mesh;
  auraMaterial: THREE.MeshBasicMaterial;
  expressionTextures: Partial<Record<MascotExpressionVariant, THREE.CanvasTexture>>;
  activeVariant: MascotExpressionVariant | null;
  maxAnisotropy: number;
  disposables: Array<{ dispose: () => void }>;
}

const MASCOT_SRC = '/assets/aistudio/image_a67bda8c.png';
let cachedMattedCanvas: HTMLCanvasElement | null = null;
let cachedMattedPromise: Promise<HTMLCanvasElement> | null = null;
const cachedExpressionCanvases: Partial<Record<MascotExpressionVariant, HTMLCanvasElement>> = {};

export function loadMattedMascotCanvas(): Promise<HTMLCanvasElement> {
  if (cachedMattedCanvas) {
    return Promise.resolve(cachedMattedCanvas);
  }
  if (cachedMattedPromise) {
    return cachedMattedPromise;
  }

  cachedMattedPromise = new Promise<HTMLCanvasElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const w = img.naturalWidth || 800;
      const h = img.naturalHeight || 800;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas 2D unavailable'));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      const imgData = ctx.getImageData(0, 0, w, h);
      applyOrangeBackdropMatte(imgData.data, w, h);
      ctx.putImageData(imgData, 0, 0);
      cachedMattedCanvas = canvas;
      cachedExpressionCanvases.neutral = canvas;
      resolve(canvas);
    };
    img.onerror = () => reject(new Error('Failed to load Komodo mascot asset'));
    img.src = MASCOT_SRC;
  });

  return cachedMattedPromise;
}

export async function loadMattedMascotExpressionCanvas(
  variant: MascotExpressionVariant,
): Promise<HTMLCanvasElement> {
  const existing = cachedExpressionCanvases[variant];
  if (existing) return existing;
  const baseCanvas = await loadMattedMascotCanvas();
  const rendered = renderMascotExpressionCanvas(baseCanvas, variant);
  cachedExpressionCanvases[variant] = rendered;
  return rendered;
}

function getOrCreateExpressionTexture(
  rig: KomodoRig,
  variant: MascotExpressionVariant,
): THREE.CanvasTexture | null {
  const existing = rig.expressionTextures[variant];
  if (existing) return existing;

  let canvas = cachedExpressionCanvases[variant];
  if (!canvas && cachedMattedCanvas) {
    canvas = renderMascotExpressionCanvas(cachedMattedCanvas, variant);
    cachedExpressionCanvases[variant] = canvas;
  }
  if (!canvas) return null;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = rig.maxAnisotropy;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  rig.expressionTextures[variant] = tex;
  rig.disposables.push(tex);
  return tex;
}

export function applyKomodoRigExpressionTexture(
  rig: KomodoRig,
  emotion: KomodoEmotion,
): void {
  const variant = getMascotExpressionVariant(emotion);
  if (rig.activeVariant === variant && rig.spriteMaterial.map) {
    return;
  }
  const tex = getOrCreateExpressionTexture(rig, variant);
  if (tex) {
    rig.spriteMaterial.map = tex;
    rig.spriteMaterial.needsUpdate = true;
    rig.spriteMesh.visible = true;
    rig.activeVariant = variant;
  }
}

function createSoftShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.06,
    size / 2,
    size / 2,
    size * 0.49,
  );
  grad.addColorStop(0, 'rgba(23, 32, 42, 0.56)');
  grad.addColorStop(0.45, 'rgba(38, 42, 34, 0.28)');
  grad.addColorStop(0.78, 'rgba(48, 45, 36, 0.08)');
  grad.addColorStop(1, 'rgba(48, 45, 36, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildKomodoMascot(
  maxAnisotropy: number,
  onTextureReady?: (rig: KomodoRig) => void,
): KomodoRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const root = new THREE.Group();
  root.name = 'KomodoMascotRoot';

  const bodyGroup = new THREE.Group();
  bodyGroup.position.set(0, 0.02, 0);
  root.add(bodyGroup);

  // Subtle curved 3D card preserving exact Komodo artwork proportions
  const planeSize = 2.55;
  const spriteGeo = track(new THREE.PlaneGeometry(planeSize, planeSize, 18, 1));
  const posAttr = spriteGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const normX = x / (planeSize * 0.5);
    const curveZ = (1 - normX * normX) * 0.14;
    posAttr.setZ(i, curveZ);
  }
  posAttr.needsUpdate = true;
  spriteGeo.computeVertexNormals();

  const spriteMaterial = track(
    new THREE.MeshBasicMaterial({
      map: null,
      transparent: true,
      alphaTest: 0.04,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  );

  const spriteMesh = new THREE.Mesh(spriteGeo, spriteMaterial);
  // Align claws (at ~81% down the 800x800 PNG) cleanly with ground y = 0
  spriteMesh.position.set(0, planeSize * 0.31, 0);
  spriteMesh.visible = false;
  bodyGroup.add(spriteMesh);

  // Ground contact shadow directly beneath paws
  const shadowTex = track(createSoftShadowTexture());
  const shadowGeo = track(new THREE.PlaneGeometry(1.75, 0.95));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMaterial = track(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    }),
  );
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMaterial);
  shadowMesh.position.set(0, 0.018, 0.08);
  root.add(shadowMesh);

  // Warm glowing aura ring for joy / angry feedback
  const auraGeo = track(new THREE.RingGeometry(0.86, 1.02, 36));
  auraGeo.rotateX(-Math.PI / 2);
  const auraMaterial = track(
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const auraRing = new THREE.Mesh(auraGeo, auraMaterial);
  auraRing.position.set(0, 0.024, 0.08);
  root.add(auraRing);

  // Floating 3D Thinking Orbs (visible in 'thinking' state)
  const thinkingGroup = new THREE.Group();
  thinkingGroup.position.set(0.95, 1.38, 0.25);
  thinkingGroup.visible = false;
  const bubbleMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.25,
      metalness: 0.05,
    }),
  );
  const thoughtAccentMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.3,
      metalness: 0.15,
    }),
  );
  const b1Geo = track(new THREE.SphereGeometry(0.055, 12, 12));
  const b2Geo = track(new THREE.SphereGeometry(0.085, 12, 12));
  const b3Geo = track(new THREE.SphereGeometry(0.145, 16, 14));
  const b1 = new THREE.Mesh(b1Geo, bubbleMat);
  b1.position.set(-0.18, -0.2, 0);
  const b2 = new THREE.Mesh(b2Geo, bubbleMat);
  b2.position.set(-0.04, -0.04, 0);
  const b3 = new THREE.Mesh(b3Geo, thoughtAccentMat);
  b3.position.set(0.14, 0.18, 0);
  thinkingGroup.add(b1, b2, b3);
  root.add(thinkingGroup);

  // Floating 3D Learning Spark Crystal (visible in 'learning' state)
  const learningGroup = new THREE.Group();
  learningGroup.position.set(-0.95, 1.48, 0.28);
  learningGroup.visible = false;
  const gemGeo = track(new THREE.OctahedronGeometry(0.15, 0));
  const gemMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: 0.35,
      roughness: 0.22,
      metalness: 0.3,
    }),
  );
  const gem = new THREE.Mesh(gemGeo, gemMat);
  learningGroup.add(gem);
  root.add(learningGroup);

  // Subtle 3D Frustration Steam Wisps (visible in 'angry' / 'worried' / 'defeat')
  const angerGroup = new THREE.Group();
  angerGroup.position.set(0, 1.56, 0.26);
  angerGroup.visible = false;
  const steamMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffedd5,
      emissive: 0xef4444,
      emissiveIntensity: 0.35,
      roughness: 0.45,
      transparent: true,
      opacity: 0.85,
    }),
  );
  const wisp1Geo = track(new THREE.SphereGeometry(0.055, 10, 10));
  const wisp2Geo = track(new THREE.SphereGeometry(0.04, 10, 10));
  const puffL1 = new THREE.Mesh(wisp1Geo, steamMat);
  puffL1.position.set(-0.74, 0.04, 0);
  const puffL2 = new THREE.Mesh(wisp2Geo, steamMat);
  puffL2.position.set(-0.86, 0.2, 0.04);
  const puffR1 = new THREE.Mesh(wisp1Geo, steamMat);
  puffR1.position.set(0.74, 0.04, 0);
  const puffR2 = new THREE.Mesh(wisp2Geo, steamMat);
  puffR2.position.set(0.86, 0.2, 0.04);
  angerGroup.add(puffL1, puffL2, puffR1, puffR2);
  root.add(angerGroup);

  const rig: KomodoRig = {
    root,
    bodyGroup,
    spriteMesh,
    spriteMaterial,
    shadowMesh,
    shadowMaterial,
    thinkingGroup,
    learningGroup,
    angerGroup,
    auraRing,
    auraMaterial,
    expressionTextures: {},
    activeVariant: null,
    maxAnisotropy,
    disposables,
  };

  if (cachedMattedCanvas) {
    // Pre-build all 3 expression textures so expression changes are zero-latency
    getOrCreateExpressionTexture(rig, 'neutral');
    getOrCreateExpressionTexture(rig, 'joy');
    getOrCreateExpressionTexture(rig, 'angry');
    onTextureReady?.(rig);
  } else {
    loadMattedMascotCanvas()
      .then(() => {
        getOrCreateExpressionTexture(rig, 'neutral');
        getOrCreateExpressionTexture(rig, 'joy');
        getOrCreateExpressionTexture(rig, 'angry');
        onTextureReady?.(rig);
      })
      .catch(() => {
        // Fallback handled gracefully by stage error/low-graphics path
      });
  }

  return rig;
}

const TARGET_COLOR = new THREE.Color(0xffffff);
const TARGET_AURA_COLOR = new THREE.Color(0xf59e0b);

export function updateKomodoAnimation(
  rig: KomodoRig,
  emotion: KomodoEmotion,
  elapsed: number,
  dt: number,
  pointerX: number,
  pointerY: number,
) {
  applyKomodoRigExpressionTexture(rig, emotion);

  const damp = (cur: number, target: number, lambda = 8) =>
    THREE.MathUtils.damp(cur, target, lambda, dt);

  let posX = 0;
  let posY = 0.02 + Math.sin(elapsed * 2.2) * 0.015;
  let rotX = -pointerY * 0.08;
  let rotY = pointerX * 0.22;
  let rotZ = Math.sin(elapsed * 1.3) * 0.02;
  let scaleX = 1.0 - Math.sin(elapsed * 2.2) * 0.012;
  let scaleY = 1.0 + Math.sin(elapsed * 2.2) * 0.015;
  let auraOpacity = 0;

  TARGET_COLOR.setHex(0xffffff);
  TARGET_AURA_COLOR.setHex(0xf59e0b);
  rig.thinkingGroup.visible = false;
  rig.learningGroup.visible = false;
  rig.angerGroup.visible = false;

  switch (emotion) {
    case 'idle':
      rotY += Math.sin(elapsed * 0.9) * 0.09;
      break;

    case 'happy': {
      const hop = Math.abs(Math.sin(elapsed * 6.4));
      posY = 0.02 + hop * 0.28;
      scaleY = 0.94 + hop * 0.14;
      scaleX = 1.06 - hop * 0.07;
      rotZ = Math.sin(elapsed * 6.4) * 0.08;
      TARGET_AURA_COLOR.setHex(0x10b981);
      auraOpacity = 0.48;
      break;
    }

    case 'thinking':
      rig.thinkingGroup.visible = true;
      rig.thinkingGroup.position.y = 1.38 + Math.sin(elapsed * 2.4) * 0.06;
      rig.thinkingGroup.rotation.y = Math.sin(elapsed * 1.4) * 0.18;
      rotZ = 0.11 + Math.sin(elapsed * 1.6) * 0.03;
      rotY = 0.18 + pointerX * 0.12;
      break;

    case 'encouraging':
      posY = 0.02 + Math.abs(Math.sin(elapsed * 4.4)) * 0.1;
      rotZ = Math.sin(elapsed * 4.4) * 0.09;
      rotX = -0.06;
      auraOpacity = 0.5 + Math.sin(elapsed * 5) * 0.18;
      break;

    case 'angry': {
      rig.angerGroup.visible = true;
      const pulse = Math.sin(elapsed * 14);
      rig.angerGroup.position.y = 1.66 + Math.abs(pulse) * 0.07;
      rig.angerGroup.scale.setScalar(1 + pulse * 0.12);
      posX = Math.sin(elapsed * 28) * 0.035;
      posY = 0.015;
      scaleY = 0.93;
      scaleX = 1.06;
      rotX = 0.12;
      rotY = Math.sin(elapsed * 11) * 0.16 + pointerX * 0.08;
      rotZ = Math.sin(elapsed * 14) * 0.07;
      TARGET_COLOR.setHex(0xffdfd6);
      TARGET_AURA_COLOR.setHex(0xef4444);
      auraOpacity = 0.55 + Math.sin(elapsed * 8) * 0.15;
      break;
    }

    case 'worried':
      rig.angerGroup.visible = true;
      rig.angerGroup.position.y = 1.64 + Math.sin(elapsed * 9) * 0.04;
      posX = Math.sin(elapsed * 26) * 0.026;
      posY = 0.01;
      scaleY = 0.94;
      scaleX = 1.04;
      rotX = 0.09;
      rotZ = Math.sin(elapsed * 7.5) * 0.05;
      TARGET_COLOR.setHex(0xffe4dc);
      TARGET_AURA_COLOR.setHex(0xf97316);
      auraOpacity = 0.4;
      break;

    case 'victory': {
      const jump = Math.abs(Math.sin(elapsed * 7.4));
      posY = 0.02 + jump * 0.36;
      rotY = Math.sin(elapsed * 3.4) * 0.28;
      rotZ = Math.sin(elapsed * 7.4) * 0.11;
      scaleY = 0.92 + jump * 0.16;
      scaleX = 1.08 - jump * 0.09;
      TARGET_AURA_COLOR.setHex(0xf59e0b);
      auraOpacity = 0.72;
      break;
    }

    case 'defeat':
      rig.angerGroup.visible = true;
      rig.angerGroup.position.y = 1.62 + Math.sin(elapsed * 5) * 0.03;
      posY = 0.0;
      scaleY = 0.9;
      scaleX = 1.06;
      rotX = 0.14;
      rotZ = Math.sin(elapsed * 2.2) * 0.05;
      TARGET_COLOR.setHex(0xf7d7d0);
      TARGET_AURA_COLOR.setHex(0xdc2626);
      auraOpacity = 0.36;
      break;

    case 'learning':
      rig.learningGroup.visible = true;
      rig.learningGroup.position.y = 1.48 + Math.sin(elapsed * 2.8) * 0.07;
      rig.learningGroup.rotation.y = elapsed * 1.8;
      rotX = -0.05 + Math.sin(elapsed * 3.2) * 0.05;
      auraOpacity = 0.35;
      break;
  }

  rig.bodyGroup.position.x = damp(rig.bodyGroup.position.x, posX, 14);
  rig.bodyGroup.position.y = damp(rig.bodyGroup.position.y, posY, 12);
  rig.bodyGroup.rotation.x = damp(rig.bodyGroup.rotation.x, rotX, 10);
  rig.bodyGroup.rotation.y = damp(rig.bodyGroup.rotation.y, rotY, 10);
  rig.bodyGroup.rotation.z = damp(rig.bodyGroup.rotation.z, rotZ, 10);
  rig.bodyGroup.scale.x = damp(rig.bodyGroup.scale.x, scaleX, 12);
  rig.bodyGroup.scale.y = damp(rig.bodyGroup.scale.y, scaleY, 12);
  rig.spriteMaterial.color.lerp(TARGET_COLOR, Math.min(1, dt * 8));
  rig.auraMaterial.color.lerp(TARGET_AURA_COLOR, Math.min(1, dt * 8));

  // Scale contact shadow inversely to jump height for grounded realism
  const lift = Math.max(0, rig.bodyGroup.position.y - 0.02);
  const shadowScale = Math.max(0.65, 1.0 - lift * 0.75);
  rig.shadowMesh.scale.set(shadowScale, shadowScale, 1);
  rig.shadowMaterial.opacity = Math.max(0.35, 1.0 - lift * 1.2);

  rig.auraMaterial.opacity = damp(rig.auraMaterial.opacity, auraOpacity, 8);
  rig.auraRing.rotation.z = elapsed * 0.6;
}
