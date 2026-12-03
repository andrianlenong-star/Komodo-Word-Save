import * as THREE from 'three';
import type { KomodoEmotion } from '../../../types/index';
import { applyOrangeBackdropMatte } from './mascotMatte';

export interface KomodoRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  spriteMesh: THREE.Mesh;
  spriteMaterial: THREE.MeshBasicMaterial;
  shadowMesh: THREE.Mesh;
  shadowMaterial: THREE.MeshBasicMaterial;
  thinkingGroup: THREE.Group;
  learningGroup: THREE.Group;
  auraRing: THREE.Mesh;
  auraMaterial: THREE.MeshBasicMaterial;
  disposables: Array<{ dispose: () => void }>;
}

const MASCOT_SRC = '/assets/aistudio/image_a67bda8c.png';
let cachedMattedCanvas: HTMLCanvasElement | null = null;
let cachedMattedPromise: Promise<HTMLCanvasElement> | null = null;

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
      resolve(canvas);
    };
    img.onerror = () => reject(new Error('Failed to load Komodo mascot asset'));
    img.src = MASCOT_SRC;
  });

  return cachedMattedPromise;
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
  onTextureReady?: () => void,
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

  let mascotTex: THREE.CanvasTexture | null = null;
  if (cachedMattedCanvas) {
    mascotTex = track(new THREE.CanvasTexture(cachedMattedCanvas));
    mascotTex.colorSpace = THREE.SRGBColorSpace;
    mascotTex.anisotropy = maxAnisotropy;
    mascotTex.minFilter = THREE.LinearMipmapLinearFilter;
    mascotTex.magFilter = THREE.LinearFilter;
  }

  const spriteMaterial = track(
    new THREE.MeshBasicMaterial({
      map: mascotTex,
      transparent: true,
      alphaTest: 0.04,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  );

  const spriteMesh = new THREE.Mesh(spriteGeo, spriteMaterial);
  // Align claws (at ~81% down the 800x800 PNG) cleanly with ground y = 0
  spriteMesh.position.set(0, planeSize * 0.31, 0);
  spriteMesh.visible = Boolean(cachedMattedCanvas);
  bodyGroup.add(spriteMesh);

  if (!cachedMattedCanvas) {
    loadMattedMascotCanvas()
      .then((mattedCanvas) => {
        const loadedTex = track(new THREE.CanvasTexture(mattedCanvas));
        loadedTex.colorSpace = THREE.SRGBColorSpace;
        loadedTex.anisotropy = maxAnisotropy;
        loadedTex.minFilter = THREE.LinearMipmapLinearFilter;
        loadedTex.magFilter = THREE.LinearFilter;
        spriteMaterial.map = loadedTex;
        spriteMaterial.needsUpdate = true;
        spriteMesh.visible = true;
        onTextureReady?.();
      })
      .catch(() => {
        // Fallback handled gracefully by stage error/low-graphics path
      });
  } else {
    onTextureReady?.();
  }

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

  // Warm glowing aura ring for encouraging / victory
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

  return {
    root,
    bodyGroup,
    spriteMesh,
    spriteMaterial,
    shadowMesh,
    shadowMaterial,
    thinkingGroup,
    learningGroup,
    auraRing,
    auraMaterial,
    disposables,
  };
}

const TARGET_COLOR = new THREE.Color(0xffffff);

export function updateKomodoAnimation(
  rig: KomodoRig,
  emotion: KomodoEmotion,
  elapsed: number,
  dt: number,
  pointerX: number,
  pointerY: number,
) {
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
  rig.thinkingGroup.visible = false;
  rig.learningGroup.visible = false;

  switch (emotion) {
    case 'idle':
      rotY += Math.sin(elapsed * 0.9) * 0.09;
      break;

    case 'happy': {
      const hop = Math.abs(Math.sin(elapsed * 6.2));
      posY = 0.02 + hop * 0.26;
      scaleY = 0.94 + hop * 0.13;
      scaleX = 1.06 - hop * 0.07;
      rotZ = Math.sin(elapsed * 6.2) * 0.07;
      auraOpacity = 0.45;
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

    case 'worried':
      posX = Math.sin(elapsed * 26) * 0.022;
      posY = 0.01;
      scaleY = 0.94;
      scaleX = 1.04;
      rotX = 0.08;
      rotZ = Math.sin(elapsed * 5.5) * 0.04;
      TARGET_COLOR.setHex(0xe8eef7);
      break;

    case 'victory': {
      const jump = Math.abs(Math.sin(elapsed * 7.4));
      posY = 0.02 + jump * 0.36;
      rotY = Math.sin(elapsed * 3.4) * 0.28;
      rotZ = Math.sin(elapsed * 7.4) * 0.11;
      scaleY = 0.92 + jump * 0.16;
      scaleX = 1.08 - jump * 0.09;
      auraOpacity = 0.72;
      break;
    }

    case 'defeat':
      posY = 0.0;
      scaleY = 0.9;
      scaleX = 1.05;
      rotX = 0.13;
      rotZ = Math.sin(elapsed * 1.4) * 0.04;
      TARGET_COLOR.setHex(0xdbe3eb);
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

  // Scale contact shadow inversely to jump height for grounded realism
  const lift = Math.max(0, rig.bodyGroup.position.y - 0.02);
  const shadowScale = Math.max(0.65, 1.0 - lift * 0.75);
  rig.shadowMesh.scale.set(shadowScale, shadowScale, 1);
  rig.shadowMaterial.opacity = Math.max(0.35, 1.0 - lift * 1.2);

  rig.auraMaterial.opacity = damp(rig.auraMaterial.opacity, auraOpacity, 8);
  rig.auraRing.rotation.z = elapsed * 0.6;
}
