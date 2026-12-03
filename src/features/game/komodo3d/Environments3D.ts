import * as THREE from 'three';
import type { AdventureEnvironment } from '../../../types/index';

export interface EnvironmentHandle {
  group: THREE.Group;
  animatedProps: THREE.Object3D[];
  skyColor: number;
  fogColor: number;
  keyColor: number;
  hemiSky: number;
  hemiGround: number;
  dispose: () => void;
}

interface EnvTheme {
  skyColor: number;
  fogColor: number;
  groundColor: number;
  groundSecondary: number;
  keyColor: number;
  hemiSky: number;
  hemiGround: number;
}

const ENV_THEMES: Record<AdventureEnvironment, EnvTheme> = {
  komodo_island: {
    skyColor: 0x9bd7ee,
    fogColor: 0xcbeaf5,
    groundColor: 0xe4d2ba,
    groundSecondary: 0x486e29,
    keyColor: 0xfff3dc,
    hemiSky: 0xbfeaf5,
    hemiGround: 0xc8b295,
  },
  tropical_forest: {
    skyColor: 0xa6e3c9,
    fogColor: 0xbcebd7,
    groundColor: 0x4f7d49,
    groundSecondary: 0x355c33,
    keyColor: 0xffeec2,
    hemiSky: 0x8fe0be,
    hemiGround: 0x384d2c,
  },
  ancient_temple: {
    skyColor: 0xe9cfa6,
    fogColor: 0xebd7b8,
    groundColor: 0x9b8f7a,
    groundSecondary: 0x6f6759,
    keyColor: 0xffd599,
    hemiSky: 0xe6c89c,
    hemiGround: 0x5d5345,
  },
  underwater_world: {
    skyColor: 0x1e6b8a,
    fogColor: 0x1e6b8a,
    groundColor: 0xc2b280,
    groundSecondary: 0x5c969e,
    keyColor: 0x90e0ef,
    hemiSky: 0x48cae4,
    hemiGround: 0x1d4e66,
  },
  mountain_adventure: {
    skyColor: 0xb5d8f7,
    fogColor: 0xd2e6f9,
    groundColor: 0x738c6d,
    groundSecondary: 0x8d959e,
    keyColor: 0xfff5e4,
    hemiSky: 0xb8dbf7,
    hemiGround: 0x5b646e,
  },
  space_exploration: {
    skyColor: 0x0f1a33,
    fogColor: 0x162447,
    groundColor: 0x4c587a,
    groundSecondary: 0x2e3752,
    keyColor: 0xd8e8ff,
    hemiSky: 0x4361ee,
    hemiGround: 0x1f2544,
  },
};

function createTerrainTexture(primary: number, secondary: number, maxAnisotropy: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const c1 = new THREE.Color(primary);
  const c2 = new THREE.Color(secondary);

  ctx.fillStyle = `#${c1.getHexString()}`;
  ctx.fillRect(0, 0, 256, 256);

  let s = 17;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  for (let i = 0; i < 180; i++) {
    ctx.fillStyle = rnd() > 0.5 ? `#${c2.getHexString()}` : 'rgba(255,255,255,0.08)';
    ctx.globalAlpha = 0.16 + rnd() * 0.22;
    const x = rnd() * 256;
    const y = rnd() * 256;
    const r = 4 + rnd() * 14;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function buildAdventureEnvironment(
  env: AdventureEnvironment,
  maxAnisotropy: number,
): EnvironmentHandle {
  const theme = ENV_THEMES[env] ?? ENV_THEMES.komodo_island;
  const group = new THREE.Group();
  const animatedProps: THREE.Object3D[] = [];
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  // For the primary Komodo cove backdrop, the uploaded illustration renders full-bleed
  // behind the transparent WebGL canvas — omit the old procedural beach geometry.
  if (env === 'komodo_island') {
    return {
      group,
      animatedProps,
      skyColor: theme.skyColor,
      fogColor: theme.fogColor,
      keyColor: theme.keyColor,
      hemiSky: theme.hemiSky,
      hemiGround: theme.hemiGround,
      dispose: () => {
        disposables.forEach((d) => d.dispose());
      },
    };
  }

  // Terrain ground for secondary selectable 3D worlds
  const terrainTex = track(createTerrainTexture(theme.groundColor, theme.groundSecondary, maxAnisotropy));
  const groundGeo = track(new THREE.CircleGeometry(28, 40));
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: terrainTex,
      roughness: 0.9,
      metalness: 0.02,
    }),
  );
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.receiveShadow = true;
  group.add(groundMesh);

  // Soft contact shadow directly under Komodo mascot
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const sCtx = shadowCanvas.getContext('2d')!;
  const grad = sCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0,0,0,0.45)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 128, 128);
  const shadowTex = track(new THREE.CanvasTexture(shadowCanvas));
  const contactGeo = track(new THREE.CircleGeometry(1.15, 24));
  contactGeo.rotateX(-Math.PI / 2);
  const contactMat = track(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    }),
  );
  const contactShadow = new THREE.Mesh(contactGeo, contactMat);
  contactShadow.position.y = 0.015;
  group.add(contactShadow);

  // Shared rock geometry/material for grounded perimeter props
  const rockGeo = track(new THREE.DodecahedronGeometry(0.6, 1));
  const rockMat = track(
    new THREE.MeshStandardMaterial({
      color: env === 'space_exploration' ? 0x5c6b94 : env === 'underwater_world' ? 0x456e78 : 0x7c7469,
      roughness: 0.85,
      metalness: 0.05,
    }),
  );

  const rockPositions: Array<[number, number, number]> = [
    [-3.2, 0.3, -2.5],
    [3.6, 0.35, -3.1],
    [-4.6, 0.4, -5.2],
    [4.4, 0.45, -5.8],
    [-2.4, 0.25, -6.4],
    [2.1, 0.28, -4.7],
  ];
  rockPositions.forEach(([x, scaleY, z], idx) => {
    const rock = new THREE.Mesh(rockGeo, rockMat);
    rock.position.set(x, scaleY * 0.65, z);
    rock.scale.set(1 + (idx % 2) * 0.5, scaleY * 1.4, 0.9 + (idx % 3) * 0.3);
    rock.rotation.y = idx * 0.9;
    rock.castShadow = true;
    rock.receiveShadow = true;
    group.add(rock);
  });

  // Environment-specific landmarks (3-6 part composite props)
  if (env === 'tropical_forest') {
    const trunkGeo = track(new THREE.CylinderGeometry(0.14, 0.22, 3.2, 10));
    const trunkMat = track(new THREE.MeshStandardMaterial({ color: 0x755237, roughness: 0.85 }));
    const leafGeo = track(new THREE.ConeGeometry(0.55, 1.5, 6));
    const leafMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x2f7d46,
        roughness: 0.68,
      }),
    );
    const treeCoords: Array<[number, number]> = [
      [-3.8, -3.5],
      [3.8, -4.0],
      [-5.5, -6.0],
      [5.2, -6.5],
    ];
    treeCoords.forEach(([x, z], idx) => {
      const tree = new THREE.Group();
      tree.position.set(x, 0, z);
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 1.6;
      trunk.rotation.z = idx % 2 === 0 ? 0.08 : -0.07;
      trunk.castShadow = true;
      tree.add(trunk);

      for (let f = 0; f < 5; f++) {
        const frond = new THREE.Mesh(leafGeo, leafMat);
        const angle = (f / 5) * Math.PI * 2;
        frond.position.set(Math.cos(angle) * 0.55, 3.1, Math.sin(angle) * 0.55);
        frond.rotation.z = -Math.cos(angle) * 1.1;
        frond.rotation.x = Math.sin(angle) * 1.1;
        frond.castShadow = true;
        tree.add(frond);
      }
      group.add(tree);
      animatedProps.push(tree);
    });
  } else if (env === 'ancient_temple') {
    const pillarGeo = track(new THREE.CylinderGeometry(0.32, 0.36, 3.4, 12));
    const capGeo = track(new THREE.BoxGeometry(0.95, 0.3, 0.95));
    const stoneMat = track(new THREE.MeshStandardMaterial({ color: 0x9c8e78, roughness: 0.82 }));
    const flameMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xffa73b,
        emissive: 0xff7b00,
        emissiveIntensity: 1.1,
        roughness: 0.3,
      }),
    );
    const flameGeo = track(new THREE.OctahedronGeometry(0.18, 1));

    for (const x of [-3.4, 3.4]) {
      const pillar = new THREE.Group();
      pillar.position.set(x, 0, -3.2);
      const col = new THREE.Mesh(pillarGeo, stoneMat);
      col.position.y = 1.7;
      col.castShadow = true;
      pillar.add(col);

      const cap = new THREE.Mesh(capGeo, stoneMat);
      cap.position.y = 3.5;
      cap.castShadow = true;
      pillar.add(cap);

      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.y = 3.9;
      pillar.add(flame);
      animatedProps.push(flame);
      group.add(pillar);
    }
  } else if (env === 'underwater_world') {
    const coralGeo = track(new THREE.CylinderGeometry(0.1, 0.25, 1.4, 8));
    const coralMatA = track(new THREE.MeshStandardMaterial({ color: 0xf06575, roughness: 0.65 }));
    const coralMatB = track(new THREE.MeshStandardMaterial({ color: 0xf4a261, roughness: 0.65 }));
    for (let i = 0; i < 6; i++) {
      const coral = new THREE.Mesh(coralGeo, i % 2 === 0 ? coralMatA : coralMatB);
      coral.position.set(-4 + i * 1.6, 0.7, -3.5 - (i % 2) * 1.4);
      coral.rotation.z = ((i % 3) - 1) * 0.22;
      coral.castShadow = true;
      group.add(coral);
    }
    const bubbleGeo = track(new THREE.SphereGeometry(0.1, 10, 10));
    const bubbleMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xcaf0f8,
        roughness: 0.1,
        transparent: true,
        opacity: 0.55,
      }),
    );
    for (let i = 0; i < 10; i++) {
      const b = new THREE.Mesh(bubbleGeo, bubbleMat);
      b.position.set(-3 + i * 0.65, 0.5 + (i % 4) * 0.8, -2.5 - (i % 3));
      group.add(b);
      animatedProps.push(b);
    }
  } else if (env === 'mountain_adventure') {
    const peakGeo = track(new THREE.ConeGeometry(2.6, 5.5, 6));
    const peakMat = track(new THREE.MeshStandardMaterial({ color: 0x6f7c8a, roughness: 0.88 }));
    const snowGeo = track(new THREE.ConeGeometry(1.15, 2.2, 6));
    const snowMat = track(new THREE.MeshStandardMaterial({ color: 0xf2f7fb, roughness: 0.7 }));
    for (const [x, z, scale] of [
      [-6.5, -10.5, 1.1],
      [0, -13, 1.45],
      [6.8, -11, 1.05],
    ]) {
      const mtn = new THREE.Group();
      mtn.position.set(x, 0, z);
      mtn.scale.setScalar(scale);
      const base = new THREE.Mesh(peakGeo, peakMat);
      base.position.y = 2.75;
      mtn.add(base);
      const cap = new THREE.Mesh(snowGeo, snowMat);
      cap.position.y = 4.45;
      mtn.add(cap);
      group.add(mtn);
    }
  } else if (env === 'space_exploration') {
    const crystalGeo = track(new THREE.OctahedronGeometry(0.45, 0));
    const crystalMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.45,
        roughness: 0.25,
        metalness: 0.3,
      }),
    );
    for (let i = 0; i < 6; i++) {
      const crystal = new THREE.Mesh(crystalGeo, crystalMat);
      crystal.position.set(-4.2 + i * 1.7, 1.6 + (i % 2) * 0.8, -4.5);
      group.add(crystal);
      animatedProps.push(crystal);
    }
    const starGeo = track(new THREE.SphereGeometry(0.06, 6, 6));
    const starMat = track(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const stars = new THREE.InstancedMesh(starGeo, starMat, 48);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 48; i++) {
      const angle = (i / 48) * Math.PI * 2;
      const dist = 12 + (i % 5) * 2.5;
      dummy.position.set(Math.cos(angle) * dist, 2.5 + (i % 7) * 1.2, -Math.abs(Math.sin(angle) * dist) - 4);
      dummy.updateMatrix();
      stars.setMatrixAt(i, dummy.matrix);
    }
    stars.computeBoundingSphere();
    group.add(stars);
  }

  return {
    group,
    animatedProps,
    skyColor: theme.skyColor,
    fogColor: theme.fogColor,
    keyColor: theme.keyColor,
    hemiSky: theme.hemiSky,
    hemiGround: theme.hemiGround,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
