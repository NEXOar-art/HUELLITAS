import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export type EmblemFinish = 'logo' | 'gold' | 'teal';

interface Huellitas3DSceneProps {
  className?: string;
}

const FINISH_PRESETS: Record<
  EmblemFinish,
  { label: string; bgHex: number; heartHex: number; ringHex: number; beaconHex: number }
> = {
  logo: {
    label: 'Logo',
    bgHex: 0xfff8f1,
    heartHex: 0xf06452,
    ringHex: 0xf2c14e,
    beaconHex: 0x1fa69b,
  },
  gold: {
    label: 'Dorado',
    bgHex: 0xfcf4e8,
    heartHex: 0xd94b3b,
    ringHex: 0xe3b13c,
    beaconHex: 0x0e6e68,
  },
  teal: {
    label: 'Turquesa',
    bgHex: 0xf0faf8,
    heartHex: 0xf46b5c,
    ringHex: 0x1fa69b,
    beaconHex: 0xf69447,
  },
};

function createLogoGradientTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#F46B5C');
    grad.addColorStop(0.36, '#F69447');
    grad.addColorStop(0.66, '#EFC24E');
    grad.addColorStop(1, '#1FA69B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle soft radial highlight top-left for tactile studio depth
    const glow = ctx.createRadialGradient(size * 0.25, size * 0.22, 10, size * 0.25, size * 0.22, size * 0.72);
    glow.addColorStop(0, 'rgba(255, 250, 242, 0.28)');
    glow.addColorStop(1, 'rgba(255, 250, 242, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.08,
      size / 2,
      size / 2,
      size * 0.48
    );
    grad.addColorStop(0, 'rgba(38, 32, 29, 0.34)');
    grad.addColorStop(0.55, 'rgba(38, 32, 29, 0.12)');
    grad.addColorStop(1, 'rgba(38, 32, 29, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRoundedSquareShape(size: number, radius: number): THREE.Shape {
  const s = new THREE.Shape();
  const h = size / 2;
  const r = radius;
  s.moveTo(-h + r, -h);
  s.lineTo(h - r, -h);
  s.quadraticCurveTo(h, -h, h, -h + r);
  s.lineTo(h, h - r);
  s.quadraticCurveTo(h, h, h - r, h);
  s.lineTo(-h + r, h);
  s.quadraticCurveTo(-h, h, -h, h - r);
  s.lineTo(-h, -h + r);
  s.quadraticCurveTo(-h, -h, -h + r, -h);
  return s;
}

function createHeartShape(scale = 1): THREE.Shape {
  const x = 0;
  const y = 0;
  const s = new THREE.Shape();
  s.moveTo(x, y - 0.56 * scale);
  s.bezierCurveTo(
    x - 0.55 * scale,
    y - 0.18 * scale,
    x - 0.72 * scale,
    y + 0.38 * scale,
    x - 0.32 * scale,
    y + 0.52 * scale
  );
  s.bezierCurveTo(
    x - 0.12 * scale,
    y + 0.58 * scale,
    x,
    y + 0.38 * scale,
    x,
    y + 0.30 * scale
  );
  s.bezierCurveTo(
    x,
    y + 0.38 * scale,
    x + 0.12 * scale,
    y + 0.58 * scale,
    x + 0.32 * scale,
    y + 0.52 * scale
  );
  s.bezierCurveTo(
    x + 0.72 * scale,
    y + 0.38 * scale,
    x + 0.55 * scale,
    y - 0.18 * scale,
    x,
    y - 0.56 * scale
  );
  return s;
}

function createMainPadShape(): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, -0.58);
  s.bezierCurveTo(-0.34, -0.78, -0.86, -0.72, -0.88, -0.22);
  s.bezierCurveTo(-0.90, 0.20, -0.44, 0.62, 0, 0.44);
  s.bezierCurveTo(0.44, 0.62, 0.90, 0.20, 0.88, -0.22);
  s.bezierCurveTo(0.86, -0.72, 0.34, -0.78, 0, -0.58);
  return s;
}

// Reusable scratch helpers outside render loop
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

export function Huellitas3DScene({ className = '' }: Huellitas3DSceneProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [finish, setFinish] = useState<EmblemFinish>('logo');
  const [dockOpen, setDockOpen] = useState(true);
  const [resetNonce, setResetNonce] = useState(0);
  const [fallbackActive, setFallbackActive] = useState(false);

  const finishRef = useRef<EmblemFinish>('logo');
  finishRef.current = finish;
  const resetFlagRef = useRef(0);

  useEffect(() => {
    resetFlagRef.current = resetNonce;
  }, [resetNonce]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Software WebGL detection from GPU renderer string (never user-agent)
    const isSoftwareGl = (() => {
      try {
        const probeCanvas = document.createElement('canvas');
        const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) || '');
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setFallbackActive(true);
      return;
    }

    const width = Math.max(240, container.clientWidth);
    const height = Math.max(260, container.clientHeight);

    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // Mandatory procedural studio reflection map (RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
    camera.position.set(0, 0.35, 6.2);
    camera.lookAt(0, 0.05, 0);

    // 3-point warm/cool studio lighting rig
    const hemiLight = new THREE.HemisphereLight(0xfff9f0, 0xcbece8, 0.95);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff2e2, 2.2);
    keyLight.position.set(4.5, 6, 5.5);
    keyLight.castShadow = !isSoftwareGl;
    if (keyLight.castShadow) {
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 16;
      keyLight.shadow.camera.left = -4;
      keyLight.shadow.camera.right = 4;
      keyLight.shadow.camera.top = 4;
      keyLight.shadow.camera.bottom = -4;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x1fa69b, 1.35);
    rimLight.position.set(-4.2, -1.8, -3.5);
    scene.add(rimLight);

    const warmFill = new THREE.DirectionalLight(0xf46b5c, 0.85);
    warmFill.position.set(-3.8, 3.2, 3.0);
    scene.add(warmFill);

    // Disposable resource tracking
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];

    const gradientTex = createLogoGradientTexture();
    gradientTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const shadowTex = createContactShadowTexture();
    textures.push(gradientTex, shadowTex);

    // Composite 3D Huellitas Emblem Group (10 distinct sculpted sub-parts)
    const emblemGroup = new THREE.Group();
    emblemGroup.position.set(0, 0.14, 0);
    scene.add(emblemGroup);

    // 1. Beveled squircle medallion base (logo gradient)
    const baseShape = createRoundedSquareShape(2.55, 0.68);
    const baseGeo = new THREE.ExtrudeGeometry(baseShape, {
      depth: 0.28,
      bevelEnabled: true,
      bevelThickness: 0.09,
      bevelSize: 0.07,
      bevelSegments: 5,
      curveSegments: 24,
    });
    baseGeo.center();
    // Normalize UV planar coords across XY so the logo gradient maps edge-to-edge
    const posAttr = baseGeo.attributes.position;
    const uvArray = new Float32Array(posAttr.count * 2);
    for (let i = 0; i < posAttr.count; i++) {
      const px = posAttr.getX(i);
      const py = posAttr.getY(i);
      uvArray[i * 2] = (px + 1.35) / 2.7;
      uvArray[i * 2 + 1] = (py + 1.35) / 2.7;
    }
    baseGeo.setAttribute('uv', new THREE.BufferAttribute(uvArray, 2));

    const baseMat = new THREE.MeshPhysicalMaterial({
      map: gradientTex,
      roughness: 0.34,
      metalness: 0.08,
      clearcoat: 0.45,
      clearcoatRoughness: 0.25,
    });
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    emblemGroup.add(baseMesh);
    geometries.push(baseGeo);
    materials.push(baseMat);

    // 2. Brushed gold smart-collar outer bezel ring
    const bezelGeo = new THREE.TorusGeometry(1.62, 0.048, 20, 72);
    const bezelMat = new THREE.MeshPhysicalMaterial({
      color: FINISH_PRESETS.logo.ringHex,
      metalness: 0.92,
      roughness: 0.2,
      clearcoat: 0.5,
    });
    const bezelMesh = new THREE.Mesh(bezelGeo, bezelMat);
    bezelMesh.rotation.x = 0.22;
    bezelMesh.rotation.y = -0.25;
    emblemGroup.add(bezelMesh);
    geometries.push(bezelGeo);
    materials.push(bezelMat);

    // 3. Secondary thin turquoise GPS orbit ring
    const orbitGeo = new THREE.TorusGeometry(1.88, 0.018, 12, 96);
    const orbitMat = new THREE.MeshStandardMaterial({
      color: FINISH_PRESETS.logo.beaconHex,
      metalness: 0.55,
      roughness: 0.28,
      transparent: true,
      opacity: 0.65,
    });
    const orbitGroup = new THREE.Group();
    const orbitRing = new THREE.Mesh(orbitGeo, orbitMat);
    orbitRing.rotation.x = Math.PI * 0.38;
    orbitRing.rotation.y = 0.2;
    orbitGroup.add(orbitRing);
    emblemGroup.add(orbitGroup);
    geometries.push(orbitGeo);
    materials.push(orbitMat);

    // 4. Orbiting turquoise GPS beacon node
    const beaconGeo = new THREE.SphereGeometry(0.11, 20, 20);
    const beaconMat = new THREE.MeshPhysicalMaterial({
      color: FINISH_PRESETS.logo.beaconHex,
      emissive: FINISH_PRESETS.logo.beaconHex,
      emissiveIntensity: 0.38,
      roughness: 0.18,
      metalness: 0.15,
      clearcoat: 1.0,
    });
    const beaconMesh = new THREE.Mesh(beaconGeo, beaconMat);
    beaconMesh.position.set(1.88, 0, 0);
    orbitRing.add(beaconMesh);
    geometries.push(beaconGeo);
    materials.push(beaconMat);

    // Shared tactile cream porcelain material for paw pads
    const creamMat = new THREE.MeshPhysicalMaterial({
      color: 0xfffaf3,
      roughness: 0.28,
      metalness: 0.02,
      clearcoat: 0.6,
      clearcoatRoughness: 0.18,
    });
    materials.push(creamMat);

    // 5. Raised central paw pad
    const mainPadShape = createMainPadShape();
    const mainPadGeo = new THREE.ExtrudeGeometry(mainPadShape, {
      depth: 0.14,
      bevelEnabled: true,
      bevelThickness: 0.055,
      bevelSize: 0.045,
      bevelSegments: 4,
      curveSegments: 24,
    });
    mainPadGeo.center();
    const mainPadMesh = new THREE.Mesh(mainPadGeo, creamMat);
    mainPadMesh.position.set(0, -0.28, 0.23);
    mainPadMesh.scale.set(0.92, 0.92, 1);
    mainPadMesh.castShadow = true;
    emblemGroup.add(mainPadMesh);
    geometries.push(mainPadGeo);

    // 6-9. Four sculpted oval toe pads matching logo silhouette
    const toeGeo = new THREE.SphereGeometry(0.28, 22, 18);
    geometries.push(toeGeo);
    const toeSpecs: Array<[number, number, number, number, number]> = [
      [-0.78, 0.22, 0.32, 0.88, 1.15],
      [-0.31, 0.72, 0.16, 0.84, 1.18],
      [0.31, 0.72, -0.16, 0.84, 1.18],
      [0.78, 0.22, -0.32, 0.88, 1.15],
    ];
    toeSpecs.forEach(([tx, ty, rotZ, sx, sy]) => {
      const toe = new THREE.Mesh(toeGeo, creamMat);
      toe.position.set(tx, ty, 0.24);
      toe.scale.set(sx, sy, 0.45);
      toe.rotation.z = rotZ;
      toe.castShadow = true;
      emblemGroup.add(toe);
    });

    // 10. Sculpted glossy coral heart inside the main paw pad
    const heartShape = createHeartShape(0.68);
    const heartGeo = new THREE.ExtrudeGeometry(heartShape, {
      depth: 0.08,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.025,
      bevelSegments: 4,
      curveSegments: 24,
    });
    heartGeo.center();
    const heartMat = new THREE.MeshPhysicalMaterial({
      color: FINISH_PRESETS.logo.heartHex,
      roughness: 0.16,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.12,
      emissive: 0xd94b3b,
      emissiveIntensity: 0.12,
    });
    const heartMesh = new THREE.Mesh(heartGeo, heartMat);
    heartMesh.position.set(0, -0.31, 0.37);
    emblemGroup.add(heartMesh);
    geometries.push(heartGeo);
    materials.push(heartMat);

    // 11. Subtle metallic collar bail loop at top
    const bailGeo = new THREE.TorusGeometry(0.18, 0.048, 14, 32);
    const bailMesh = new THREE.Mesh(bailGeo, bezelMat);
    bailMesh.position.set(0, 1.46, 0);
    emblemGroup.add(bailMesh);
    geometries.push(bailGeo);

    // 12. Floating micro-sparkles (InstancedMesh in logo colors)
    const particleCount = 24;
    const particleGeo = new THREE.SphereGeometry(0.038, 8, 8);
    const particleMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.35,
      metalness: 0.2,
    });
    const particles = new THREE.InstancedMesh(particleGeo, particleMat, particleCount);
    const particleSeeds = Array.from({ length: particleCount }, (_, i) => {
      const angle = (i / particleCount) * Math.PI * 2;
      const radius = 2.0 + (i % 3) * 0.34;
      const yBase = Math.sin(i * 1.9) * 1.15;
      const speed = 0.28 + (i % 4) * 0.08;
      const scale = 0.65 + (i % 3) * 0.38;
      return { angle, radius, yBase, speed, scale };
    });
    const paletteSwatches = [0xf46b5c, 0xf69447, 0xf2c14e, 0x1fa69b];
    particleSeeds.forEach((_, idx) => {
      _color.setHex(paletteSwatches[idx % paletteSwatches.length]);
      particles.setColorAt(idx, _color);
    });
    if (particles.instanceColor) particles.instanceColor.needsUpdate = true;
    particles.frustumCulled = false;
    scene.add(particles);
    geometries.push(particleGeo);
    materials.push(particleMat);

    // Grounded radial contact shadow beneath emblem
    const shadowGeo = new THREE.PlaneGeometry(3.4, 1.4);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.45,
    });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.set(0, -1.62, 0);
    scene.add(shadowPlane);
    geometries.push(shadowGeo);
    materials.push(shadowMat);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Pointer interaction (gentle drag spin + hover tilt)
    let targetRotX = 0.04;
    let targetRotY = -0.18;
    let dragActive = false;
    let lastPointerX = 0;
    let lastPointerY = 0;
    let userOffsetY = 0;
    let userOffsetX = 0;
    let lastResetSeen = resetFlagRef.current;

    const handlePointerDown = (e: PointerEvent) => {
      dragActive = true;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
    };
    const handlePointerMove = (e: PointerEvent) => {
      if (dragActive) {
        const dx = e.clientX - lastPointerX;
        const dy = e.clientY - lastPointerY;
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
        userOffsetY = THREE.MathUtils.clamp(userOffsetY + dx * 0.011, -1.4, 1.4);
        userOffsetX = THREE.MathUtils.clamp(userOffsetX + dy * 0.008, -0.55, 0.55);
      } else {
        const rect = container.getBoundingClientRect();
        const nx = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
        const ny = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
        targetRotY = nx * 0.42;
        targetRotX = ny * 0.24;
      }
    };
    const handlePointerUp = () => {
      dragActive = false;
    };

    container.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);

    const resizeObserver = new ResizeObserver(() => {
      const w = Math.max(240, container.clientWidth);
      const h = Math.max(260, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // Paced animation loop (uses afterDraw on software WebGL per skill guideline)
    let disposed = false;
    let frameId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      if (resetFlagRef.current !== lastResetSeen) {
        lastResetSeen = resetFlagRef.current;
        userOffsetX = 0;
        userOffsetY = 0;
        targetRotX = 0.04;
        targetRotY = -0.18;
      }

      // Smoothly update material colors according to selected finish
      const preset = FINISH_PRESETS[finishRef.current];
      _color.setHex(preset.heartHex);
      heartMat.color.lerp(_color, 1 - Math.exp(-8 * dt));
      _color.setHex(preset.ringHex);
      bezelMat.color.lerp(_color, 1 - Math.exp(-8 * dt));
      _color.setHex(preset.beaconHex);
      beaconMat.color.lerp(_color, 1 - Math.exp(-8 * dt));
      beaconMat.emissive.lerp(_color, 1 - Math.exp(-8 * dt));
      orbitMat.color.lerp(_color, 1 - Math.exp(-8 * dt));

      // Gentle float & damped rotation
      emblemGroup.position.y = 0.14 + Math.sin(elapsed * 1.4) * 0.09;
      emblemGroup.rotation.y = THREE.MathUtils.damp(
        emblemGroup.rotation.y,
        targetRotY + userOffsetY + Math.sin(elapsed * 0.65) * 0.16,
        5.5,
        dt
      );
      emblemGroup.rotation.x = THREE.MathUtils.damp(
        emblemGroup.rotation.x,
        targetRotX + userOffsetX + Math.cos(elapsed * 0.5) * 0.05,
        5.5,
        dt
      );

      // Orbiting collar bezel & GPS beacon
      bezelMesh.rotation.z = elapsed * 0.22;
      orbitRing.rotation.z = elapsed * 0.52;
      heartMesh.scale.setScalar(1 + Math.sin(elapsed * 2.1) * 0.035);

      for (let i = 0; i < particleCount; i++) {
        const s = particleSeeds[i];
        const a = s.angle + elapsed * s.speed;
        _dummy.position.set(
          Math.cos(a) * s.radius,
          s.yBase + Math.sin(elapsed * 1.2 + i) * 0.14,
          Math.sin(a) * (s.radius * 0.45) - 0.5
        );
        _dummy.scale.setScalar(s.scale * (0.85 + Math.sin(elapsed * 2 + i) * 0.15));
        _dummy.updateMatrix();
        particles.setMatrixAt(i, _dummy.matrix);
      }
      particles.instanceMatrix.needsUpdate = true;

      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = window.requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObserver.disconnect();
      container.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      envTex.dispose();
      renderer.dispose();
    };
  }, []);

  if (fallbackActive) {
    return (
      <div
        className={`relative rounded-[2rem] border border-[#E8D9C8] bg-[#FFF8F1] flex items-center justify-center p-8 ${className}`}
      >
        <img
          src="/pwa-512x512.png"
          alt="Logo 3D de HUELLITAS"
          className="w-40 h-40 object-contain drop-shadow-lg"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative rounded-[2rem] border border-[#E8D9C8] overflow-hidden select-none ${className}`}
      style={{
        background:
          finish === 'teal'
            ? 'radial-gradient(circle at 50% 35%, #FFFFFF 0%, #E7F7F5 100%)'
            : finish === 'gold'
            ? 'radial-gradient(circle at 50% 35%, #FFFFFF 0%, #FBF0DE 100%)'
            : 'radial-gradient(circle at 50% 35%, #FFFFFF 0%, #FCEEE5 58%, #E4F4F1 100%)',
      }}
    >
      {/* Isolated WebGL mount (zero backdrop-blur over canvas) */}
      <div
        ref={mountRef}
        className="w-full h-[300px] sm:h-[340px] md:h-[380px] cursor-grab active:cursor-grabbing touch-none"
        aria-label="Medalla 3D interactiva de HUELLITAS. Arrastrá para girar."
      />

      {/* Minimal top-left title */}
      <div className="pointer-events-none absolute top-4 left-5">
        <p className="text-[11px] font-medium text-[#63564E]">
          Medalla inteligente 3D · Arrastrá para girar
        </p>
      </div>

      {/* Collapsible compact bottom control dock (solid rgba surface, zero backdrop-blur) */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center gap-1.5 max-w-[94%]">
        <button
          type="button"
          onClick={() => setDockOpen((prev) => !prev)}
          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-t-lg bg-[#FFFBF6]/95 border border-[#E8D9C8] text-[10px] font-medium text-[#63564E] hover:text-[#0E6E68] cursor-pointer"
        >
          {dockOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
          <span>{dockOpen ? 'Ocultar controles' : 'Mostrar controles'}</span>
        </button>

        {dockOpen && (
          <div className="flex items-center gap-1.5 p-1.5 rounded-2xl bg-[#FFFBF6]/95 border border-[#E8D9C8] shadow-sm">
            {(Object.keys(FINISH_PRESETS) as EmblemFinish[]).map((key) => {
              const active = finish === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFinish(key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#0E6E68] text-[#FFFBF6]'
                      : 'text-[#63564E] hover:bg-[#F8EFE4] hover:text-[#26201D]'
                  }`}
                >
                  {FINISH_PRESETS[key].label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setResetNonce((n) => n + 1)}
              title="Restablecer ángulo"
              aria-label="Restablecer ángulo"
              className="p-1.5 rounded-xl text-[#63564E] hover:bg-[#F8EFE4] hover:text-[#0E6E68] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
