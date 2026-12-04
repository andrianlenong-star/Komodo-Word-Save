import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { AdventureEnvironment, KomodoEmotion } from '../../../types/index';
import {
  applyKomodoRigExpressionTexture,
  buildKomodoMascot,
  loadMattedMascotCanvas,
  loadMattedMascotExpressionCanvas,
  updateKomodoAnimation,
  type KomodoRig,
} from './KomodoMascotBuilder';
import { getMascotExpressionVariant } from './mascotExpressions';
import { buildAdventureEnvironment, type EnvironmentHandle } from './Environments3D';

interface KomodoStage3DProps {
  emotion: KomodoEmotion;
  environment: AdventureEnvironment;
  lowGraphics?: boolean;
  className?: string;
  caption?: string;
}

const COVE_BACKDROP_SRC = '/assets/aistudio/images__1__fb43ecc0.jpeg';

const EMOTION_LABELS: Record<KomodoEmotion, string> = {
  idle: 'Siap Berpetualang',
  happy: 'Senang Sekali! Huruf Benar!',
  thinking: 'Hmm, Sedang Berpikir...',
  encouraging: 'Ayo Coba Lagi!',
  worried: 'Kesal! Kesempatan Tinggal 1!',
  angry: 'Kesal! Pilihan Huruf Salah!',
  victory: 'Luar Biasa! Jawaban Benar!',
  defeat: 'Yah, Kesal! Kesempatan Habis!',
  learning: 'Yuk Pahami Penjelasannya!',
};

let cachedSoftwareGl: boolean | null = null;

function detectSoftwareWebGL(): boolean {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl;
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) {
      cachedSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return cachedSoftwareGl;
  } catch {
    cachedSoftwareGl = true;
    return true;
  }
}

export const KomodoStage3D: React.FC<KomodoStage3DProps> = ({
  emotion,
  environment,
  lowGraphics = false,
  className = '',
  caption,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const emotionRef = useRef<KomodoEmotion>(emotion);
  const envRef = useRef<AdventureEnvironment>(environment);
  const pointerRef = useRef({ x: 0, y: 0 });
  const komodoRef = useRef<KomodoRig | null>(null);
  const renderNowRef = useRef<(() => void) | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const [fallbackDataUrl, setFallbackDataUrl] = useState<string | null>(null);

  const useUploadedCoveBackdrop = environment === 'komodo_island';
  const showFallback = lowGraphics || webglFailed;
  const expressionVariant = getMascotExpressionVariant(emotion);

  // Warm up mascot canvas immediately so all 3 expressions swap synchronously on first click
  useEffect(() => {
    void loadMattedMascotCanvas();
  }, []);

  // Sync latest props into refs and update texture immediately so expression changes render without lag
  useEffect(() => {
    emotionRef.current = emotion;
    if (komodoRef.current) {
      applyKomodoRigExpressionTexture(komodoRef.current, emotion);
      renderNowRef.current?.();
    }
  }, [emotion]);

  useEffect(() => {
    envRef.current = environment;
  }, [environment]);

  // Prepare transparent matted mascot with matching facial expression for fallback mode
  useEffect(() => {
    if (!showFallback) return;
    let cancelled = false;
    loadMattedMascotExpressionCanvas(expressionVariant)
      .then((c) => {
        if (!cancelled) {
          setFallbackDataUrl(c.toDataURL('image/png'));
        }
      })
      .catch(() => {
        // fallback gracefully to original image
      });
    return () => {
      cancelled = true;
    };
  }, [showFallback, expressionVariant]);

  useEffect(() => {
    if (lowGraphics) return;
    const container = mountRef.current;
    if (!container) return;

    let isDisposed = false;
    let frameId = 0;
    const isSoftwareGl = detectSoftwareWebGL();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: isSoftwareGl,
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const canvas = renderer.domElement;
    canvas.style.position = 'absolute';
    canvas.style.inset = '0';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(canvas);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    canvas.addEventListener('webglcontextlost', onContextLost);

    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      40,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      80,
    );
    camera.position.set(0, 1.75, 4.35);
    camera.lookAt(0, 0.95, 0);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const hemiLight = new THREE.HemisphereLight(0xbfeaf5, 0xc8b295, 0.95);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff3dc, 1.85);
    keyLight.position.set(4.5, 7, 5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -5;
    keyLight.shadow.camera.right = 5;
    keyLight.shadow.camera.top = 5;
    keyLight.shadow.camera.bottom = -5;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xbbe8ff, 0.72);
    rimLight.position.set(-4, 4, -5);
    scene.add(rimLight);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const komodo = buildKomodoMascot(maxAniso, (readyRig) => {
      if (!isDisposed) {
        applyKomodoRigExpressionTexture(readyRig, emotionRef.current);
        renderer.render(scene, camera);
      }
    });
    komodoRef.current = komodo;
    renderNowRef.current = () => {
      if (!isDisposed) {
        renderer.render(scene, camera);
      }
    };
    scene.add(komodo.root);

    // Pooled Confetti InstancedMesh (zero-GC during celebration)
    const CONFETTI_COUNT = 54;
    const confettiGeo = new THREE.PlaneGeometry(0.11, 0.07);
    const confettiMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
    });
    const confettiMesh = new THREE.InstancedMesh(confettiGeo, confettiMat, CONFETTI_COUNT);
    confettiMesh.frustumCulled = false;
    confettiMesh.visible = false;
    const confettiColors = [0xf59e0b, 0x047857, 0xc2410c, 0x1d4ed8, 0xfbbf24];
    const confettiVel = new Float32Array(CONFETTI_COUNT * 3);
    const confettiPos = new Float32Array(CONFETTI_COUNT * 3);
    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();
    for (let i = 0; i < CONFETTI_COUNT; i++) {
      tmpColor.setHex(confettiColors[i % confettiColors.length]);
      confettiMesh.setColorAt(i, tmpColor);
      confettiPos[i * 3] = ((i % 9) - 4) * 0.35;
      confettiPos[i * 3 + 1] = 2.6 + (i % 6) * 0.25;
      confettiPos[i * 3 + 2] = ((i % 5) - 2) * 0.25;
      confettiVel[i * 3] = (((i * 7) % 10) - 5) * 0.08;
      confettiVel[i * 3 + 1] = -0.9 - (i % 4) * 0.25;
      confettiVel[i * 3 + 2] = (((i * 3) % 8) - 4) * 0.06;
    }
    if (confettiMesh.instanceColor) confettiMesh.instanceColor.needsUpdate = true;
    scene.add(confettiMesh);

    let activeEnvKey: AdventureEnvironment | null = null;
    let activeEnvHandle: EnvironmentHandle | null = null;

    const applyEnvironment = (envKey: AdventureEnvironment) => {
      if (activeEnvKey === envKey) return;
      if (activeEnvHandle) {
        scene.remove(activeEnvHandle.group);
        activeEnvHandle.dispose();
      }
      activeEnvHandle = buildAdventureEnvironment(envKey, maxAniso);
      activeEnvKey = envKey;
      scene.add(activeEnvHandle.group);
      if (envKey === 'komodo_island') {
        // Keep transparent WebGL canvas so the uploaded tropical cove background shines cleanly behind Komodo
        scene.background = null;
        scene.fog = null;
      } else {
        scene.background = new THREE.Color(activeEnvHandle.skyColor);
        scene.fog = new THREE.FogExp2(activeEnvHandle.fogColor, 0.032);
      }
      keyLight.color.setHex(activeEnvHandle.keyColor);
      hemiLight.color.setHex(activeEnvHandle.hemiSky);
      hemiLight.groundColor.setHex(activeEnvHandle.hemiGround);
    };

    applyEnvironment(envRef.current);

    let lastWidth = 0;
    let lastHeight = 0;
    let resizeRafId = 0;

    const handleResize = () => {
      if (!container || isDisposed) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      if (w === lastWidth && h === lastHeight) return;
      lastWidth = w;
      lastHeight = h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      renderer.render(scene, camera);
    };
    handleResize();

    const scheduleResize = () => {
      if (isDisposed) return;
      if (resizeRafId) cancelAnimationFrame(resizeRafId);
      resizeRafId = requestAnimationFrame(() => {
        resizeRafId = 0;
        handleResize();
      });
    };

    const ro = new ResizeObserver(scheduleResize);
    ro.observe(container);

    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerRef.current.y = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    };
    container.addEventListener('pointermove', onPointerMove);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let lastTime = performance.now();
    let elapsed = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (isDisposed) return;
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    const tick = () => {
      if (isDisposed) return;
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += dt;

      if (envRef.current !== activeEnvKey) {
        applyEnvironment(envRef.current);
      }

      const curEmotion = emotionRef.current;
      updateKomodoAnimation(
        komodo,
        curEmotion,
        elapsed,
        dt,
        pointerRef.current.x,
        pointerRef.current.y,
      );

      // Animate environment props gently
      if (activeEnvHandle) {
        activeEnvHandle.animatedProps.forEach((prop, idx) => {
          prop.rotation.y = Math.sin(elapsed * 0.8 + idx) * 0.08;
        });
      }

      // Confetti when victory
      if (curEmotion === 'victory' || curEmotion === 'happy') {
        confettiMesh.visible = true;
        for (let i = 0; i < CONFETTI_COUNT; i++) {
          confettiPos[i * 3] += confettiVel[i * 3] * dt;
          confettiPos[i * 3 + 1] += confettiVel[i * 3 + 1] * dt;
          confettiPos[i * 3 + 2] += confettiVel[i * 3 + 2] * dt;
          if (confettiPos[i * 3 + 1] < 0.05) {
            confettiPos[i * 3 + 1] = 2.8 + (i % 5) * 0.25;
            confettiPos[i * 3] = ((i % 9) - 4) * 0.35;
          }
          dummy.position.set(
            confettiPos[i * 3],
            confettiPos[i * 3 + 1],
            confettiPos[i * 3 + 2],
          );
          dummy.rotation.set(elapsed * 3 + i, elapsed * 2.1 + i, i * 0.5);
          dummy.updateMatrix();
          confettiMesh.setMatrixAt(i, dummy.matrix);
        }
        confettiMesh.instanceMatrix.needsUpdate = true;
      } else {
        confettiMesh.visible = false;
      }

      renderer.render(scene, camera);
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      isDisposed = true;
      komodoRef.current = null;
      renderNowRef.current = null;
      cancelAnimationFrame(frameId);
      if (resizeRafId) cancelAnimationFrame(resizeRafId);
      clearTimeout(frameId);
      ro.disconnect();
      container.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      if (activeEnvHandle) activeEnvHandle.dispose();
      komodo.disposables.forEach((d) => d.dispose());
      confettiGeo.dispose();
      confettiMat.dispose();
      envTex.dispose();
      renderer.dispose();
      canvas.remove();
    };
  }, [lowGraphics]);

  return (
    <div
      className={`relative w-full h-full overflow-hidden rounded-2xl border border-[#172A46]/15 bg-[#CBEAF5] shadow-sm ${className}`}
      data-testid="komodo-3d-stage"
      data-emotion={emotion}
      data-expression-variant={expressionVariant}
      data-environment={environment}
    >
      {/* Uploaded Tropical Cove Environment Background */}
      {useUploadedCoveBackdrop && (
        <img
          src={COVE_BACKDROP_SRC}
          alt="Latar Pantai Teluk Pulau Komodo"
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[50%_58%] scale-[1.14] select-none"
        />
      )}

      {/* Subtle bottom ground-contact gradient so foreground Komodo & caption stay crisp without hiding scenery */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#0F1D33]/35 via-[#0F1D33]/10 to-transparent"
      />

      {!showFallback ? (
        <div key="webgl-stage" ref={mountRef} className="absolute inset-0 z-10" />
      ) : (
        <div
          key="fallback-stage"
          className="relative z-10 flex h-full w-full flex-col items-center justify-end pb-16 px-4"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none -mb-3 h-5 w-40 rounded-full bg-slate-950/35 blur-md"
          />
          <img
            src={fallbackDataUrl ?? '/assets/aistudio/image_a67bda8c.png'}
            alt="Maskot Komodo EduZone"
            className={`w-48 h-48 object-contain drop-shadow-[0_12px_18px_rgba(15,23,42,0.42)] transition-transform duration-300 ${
              !fallbackDataUrl ? 'rounded-2xl' : ''
            }`}
            style={{
              transform:
                emotion === 'victory' || emotion === 'happy'
                  ? 'translateY(-8px) scale(1.06)'
                  : emotion === 'angry' || emotion === 'worried' || emotion === 'defeat'
                    ? 'translateY(4px) scale(0.95) rotate(-2deg)'
                    : 'none',
            }}
          />
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex items-center justify-between gap-2 rounded-xl bg-[#172A46]/92 px-3.5 py-2 text-white shadow-lg border border-white/15 backdrop-blur-sm">
        <div className="min-w-0">
          <div
            className={`text-[11px] font-bold uppercase tracking-wider ${
              expressionVariant === 'angry'
                ? 'text-[#FCA5A5]'
                : expressionVariant === 'joy'
                  ? 'text-[#6EE7B7]'
                  : 'text-[#FCD34D]'
            }`}
          >
            Ekspresi Komodo
          </div>
          <div className="truncate text-sm font-bold text-white">
            {caption ?? EMOTION_LABELS[emotion]}
          </div>
        </div>
        {showFallback && (
          <span className="shrink-0 rounded-md bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-slate-100">
            Mode Ringan
          </span>
        )}
      </div>
    </div>
  );
};
