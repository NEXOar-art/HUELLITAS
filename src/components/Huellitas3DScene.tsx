import { Canvas, useFrame, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import {
  ChevronDown,
  ChevronUp,
  Cpu,
  Layers,
  Minimize2,
  Play,
  RotateCcw,
  Square,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export type EmblemFinish = 'logo' | 'amarillo' | 'naranja';

interface Huellitas3DSceneProps {
  className?: string;
}

interface FinishConfig {
  label: string;
  swatchCss: string;
  gradientStops: [string, string, string, string];
  heartHex: number;
  ringHex: number;
  strapHex: number;
  accentHex: number;
  bgClass: string;
}

const FINISH_PRESETS: Record<EmblemFinish, FinishConfig> = {
  logo: {
    label: 'Logo',
    swatchCss: 'linear-gradient(135deg, #F46B5C 0%, #F69447 38%, #F2C14E 70%, #1FA69B 100%)',
    gradientStops: ['#F46B5C', '#F69447', '#EFC24E', '#1FA69B'],
    heartHex: 0xf06452,
    ringHex: 0xf2c14e,
    strapHex: 0x0e6e68,
    accentHex: 0x1fa69b,
    bgClass: 'bg-[radial-gradient(circle_at_50%_36%,#FFFFFF_0%,#FCEEE5_58%,#E4F4F1_100%)]',
  },
  amarillo: {
    label: 'Amarillo',
    swatchCss: 'linear-gradient(135deg, #FDE047 0%, #FACC15 52%, #EAB308 100%)',
    gradientStops: ['#FEF08A', '#FACC15', '#F2B824', '#D9910C'],
    heartHex: 0xe6652e,
    ringHex: 0xca8a04,
    strapHex: 0xa16207,
    accentHex: 0xf59e0b,
    bgClass: 'bg-[radial-gradient(circle_at_50%_36%,#FFFFFF_0%,#FEF9E2_62%,#FBEBB8_100%)]',
  },
  naranja: {
    label: 'Naranja',
    swatchCss: 'linear-gradient(135deg, #FDBA74 0%, #FB923C 45%, #EA580C 100%)',
    gradientStops: ['#FDB16D', '#FA8735', '#F26522', '#C2410C'],
    heartHex: 0xd93829,
    ringHex: 0xf59e0b,
    strapHex: 0x9a3412,
    accentHex: 0xf97316,
    bgClass: 'bg-[radial-gradient(circle_at_50%_36%,#FFFFFF_0%,#FFF0E2_62%,#FAD9BE_100%)]',
  },
};

function detectSoftwareWebGL(): boolean {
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
}

/* -------------------------------------------------------------------------- */
/* Procedural Textures (Zero external 404 assets)                             */
/* -------------------------------------------------------------------------- */

function createShellGradientTexture(stops: [string, string, string, string]): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, stops[0]);
    grad.addColorStop(0.36, stops[1]);
    grad.addColorStop(0.68, stops[2]);
    grad.addColorStop(1, stops[3]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle studio rim highlight top-left
    const glow = ctx.createRadialGradient(
      size * 0.25,
      size * 0.22,
      10,
      size * 0.25,
      size * 0.22,
      size * 0.72
    );
    glow.addColorStop(0, 'rgba(255, 252, 245, 0.3)');
    glow.addColorStop(1, 'rgba(255, 252, 245, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createNfcPcbTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Rich dark emerald PCB fiberglass base
    ctx.fillStyle = '#0D4B47';
    ctx.fillRect(0, 0, size, size);

    // Subtle weave texture lines
    ctx.strokeStyle = 'rgba(31, 166, 155, 0.14)';
    ctx.lineWidth = 2;
    for (let i = 0; i < size; i += 16) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }

    // Concentric gold/copper antenna spiral traces
    ctx.strokeStyle = '#E59D54';
    for (let r = 112; r <= 204; r += 18) {
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, r, 0.08, Math.PI * 2 - 0.08);
      ctx.stroke();
    }

    // Radial bus lines heading toward the central IC die
    ctx.strokeStyle = '#F2C14E';
    ctx.lineWidth = 4;
    const angles = [0.4, 1.15, 1.98, 2.75, 3.55, 4.3, 5.1, 5.88];
    angles.forEach((a) => {
      ctx.beginPath();
      ctx.moveTo(size / 2 + Math.cos(a) * 58, size / 2 + Math.sin(a) * 58);
      ctx.lineTo(size / 2 + Math.cos(a) * 116, size / 2 + Math.sin(a) * 116);
      ctx.stroke();
      ctx.fillStyle = '#F2C14E';
      ctx.beginPath();
      ctx.arc(size / 2 + Math.cos(a) * 116, size / 2 + Math.sin(a) * 116, 5.5, 0, Math.PI * 2);
      ctx.fill();
    });

    // Small crisp silkscreen text
    ctx.fillStyle = '#FFFBF6';
    ctx.font = 'bold 28px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('NFC · 13.56 MHz', size / 2, size / 2 - 140);
    ctx.font = '600 20px monospace';
    ctx.fillStyle = '#BCE6DF';
    ctx.fillText('HUELLITAS NTAG215', size / 2, size / 2 + 162);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createNfcChipTopTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#181C1E';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#F2C14E';
    ctx.lineWidth = 6;
    ctx.strokeRect(18, 18, size - 36, size - 36);

    // Pin dot
    ctx.fillStyle = '#F2C14E';
    ctx.beginPath();
    ctx.arc(46, 46, 8, 0, Math.PI * 2);
    ctx.fill();

    // Label
    ctx.fillStyle = '#FFFBF6';
    ctx.font = 'bold 54px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('NFC', size / 2, size / 2 - 12);

    ctx.fillStyle = '#1FA69B';
    ctx.font = '600 22px monospace';
    ctx.fillText('CHIP ID', size / 2, size / 2 + 38);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createBackQrPlateTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#FFFBF6';
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = '#0E6E68';
    ctx.lineWidth = 10;
    ctx.strokeRect(36, 36, size - 72, size - 72);

    // Stylized deterministic QR finder pattern + matrix
    const startX = 136;
    const startY = 108;
    const cell = 16;
    ctx.fillStyle = '#26201D';
    const drawFinder = (gx: number, gy: number) => {
      ctx.fillRect(startX + gx * cell, startY + gy * cell, cell * 5, cell * 5);
      ctx.fillStyle = '#FFFBF6';
      ctx.fillRect(startX + (gx + 1) * cell, startY + (gy + 1) * cell, cell * 3, cell * 3);
      ctx.fillStyle = '#26201D';
      ctx.fillRect(startX + (gx + 2) * cell, startY + (gy + 2) * cell, cell, cell);
    };
    drawFinder(0, 0);
    drawFinder(10, 0);
    drawFinder(0, 10);

    for (let r = 0; r < 15; r++) {
      for (let c = 0; c < 15; c++) {
        const inCorner =
          (r < 6 && c < 6) || (r < 6 && c > 8) || (r > 8 && c < 6);
        if (!inCorner && ((r * 7 + c * 13 + r * c) % 3 === 0)) {
          ctx.fillRect(startX + c * cell, startY + r * cell, cell - 1, cell - 1);
        }
      }
    }

    ctx.fillStyle = '#0E6E68';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HUELLITAS', size / 2, 412);
    ctx.fillStyle = '#63564E';
    ctx.font = '600 20px monospace';
    ctx.fillText('QR + NFC TAG', size / 2, 444);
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

/* -------------------------------------------------------------------------- */
/* Procedural CAD-style Shapes                                                */
/* -------------------------------------------------------------------------- */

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

function createHollowSquircleShape(outer: number, inner: number, radiusOut: number, radiusIn: number): THREE.Shape {
  const s = createRoundedSquareShape(outer, radiusOut);
  const hole = new THREE.Path();
  const h = inner / 2;
  const r = radiusIn;
  hole.moveTo(-h + r, -h);
  hole.lineTo(h - r, -h);
  hole.quadraticCurveTo(h, -h, h, -h + r);
  hole.lineTo(h, h - r);
  hole.quadraticCurveTo(h, h, h - r, h);
  hole.lineTo(-h + r, h);
  hole.quadraticCurveTo(-h, h, -h, h - r);
  hole.lineTo(-h, -h + r);
  hole.quadraticCurveTo(-h, -h, -h + r, -h);
  s.holes.push(hole);
  return s;
}

function createHeartShape(scale = 1): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, -0.56 * scale);
  s.bezierCurveTo(-0.55 * scale, -0.18 * scale, -0.72 * scale, 0.38 * scale, -0.32 * scale, 0.52 * scale);
  s.bezierCurveTo(-0.12 * scale, 0.58 * scale, 0, 0.38 * scale, 0, 0.3 * scale);
  s.bezierCurveTo(0, 0.38 * scale, 0.12 * scale, 0.58 * scale, 0.32 * scale, 0.52 * scale);
  s.bezierCurveTo(0.72 * scale, 0.38 * scale, 0.55 * scale, -0.18 * scale, 0, -0.56 * scale);
  return s;
}

function createMainPadShape(): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, -0.58);
  s.bezierCurveTo(-0.34, -0.78, -0.86, -0.72, -0.88, -0.22);
  s.bezierCurveTo(-0.9, 0.2, -0.44, 0.62, 0, 0.44);
  s.bezierCurveTo(0.44, 0.62, 0.9, 0.2, 0.88, -0.22);
  s.bezierCurveTo(0.86, -0.72, 0.34, -0.78, 0, -0.58);
  return s;
}

function applyPlanarSquircleUV(geo: THREE.BufferGeometry, span = 2.45): void {
  const posAttr = geo.attributes.position;
  const uvArray = new Float32Array(posAttr.count * 2);
  const half = span / 2;
  for (let i = 0; i < posAttr.count; i++) {
    uvArray[i * 2] = (posAttr.getX(i) + half) / span;
    uvArray[i * 2 + 1] = (posAttr.getY(i) + half) / span;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvArray, 2));
}

// Reusable scratch helpers outside render loop
const _color = new THREE.Color();

/* -------------------------------------------------------------------------- */
/* React Three Fiber Scene Helpers                                            */
/* -------------------------------------------------------------------------- */

function StudioEnvironment() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();
    return () => {
      scene.environment = null;
      envTex.dispose();
    };
  }, [gl, scene]);
  return null;
}

interface RigControlsProps {
  isSoftwareGl: boolean;
  resetNonce: number;
  isExploded: boolean;
}

function RigOrbitControls({ isSoftwareGl, resetNonce, isExploded }: RigControlsProps) {
  const { camera, gl, invalidate } = useThree();
  const controlsRef = useRef<OrbitControls | null>(null);
  const userMovedRef = useRef(false);
  const targetCamRef = useRef(new THREE.Vector3(1.5, 0.5, 5.9));
  const transitioningRef = useRef(false);

  useEffect(() => {
    const controls = new OrbitControls(camera, gl.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.enableZoom = false; // keep landing page vertical scroll smooth
    controls.minPolarAngle = 0.5;
    controls.maxPolarAngle = Math.PI - 0.55;
    controls.target.set(0, 0.05, 0);
    controls.update();
    controlsRef.current = controls;

    const onStart = () => {
      userMovedRef.current = true;
      transitioningRef.current = false;
    };
    const onChange = () => invalidate();

    controls.addEventListener('start', onStart);
    controls.addEventListener('change', onChange);

    return () => {
      controls.removeEventListener('start', onStart);
      controls.removeEventListener('change', onChange);
      controls.dispose();
      controlsRef.current = null;
    };
  }, [camera, gl, isSoftwareGl, invalidate]);

  // Smoothly frame the 3/4 view when toggling exploded state so every layer & NFC chip shines
  useEffect(() => {
    if (isExploded) {
      targetCamRef.current.set(3.25, 0.9, 6.2);
    } else {
      targetCamRef.current.set(1.15, 0.35, 5.8);
    }
    transitioningRef.current = true;
    invalidate();
  }, [isExploded, invalidate]);

  // Explicit reset angle button
  useEffect(() => {
    if (resetNonce === 0) return;
    targetCamRef.current.set(isExploded ? 3.25 : 1.15, isExploded ? 0.9 : 0.35, isExploded ? 6.2 : 5.8);
    transitioningRef.current = true;
    userMovedRef.current = false;
    invalidate();
  }, [resetNonce, isExploded, invalidate]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;
    const dt = Math.min(0.05, delta);
    if (transitioningRef.current) {
      camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamRef.current.x, 4.5, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamRef.current.y, 4.5, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamRef.current.z, 4.5, dt);
      if (camera.position.distanceTo(targetCamRef.current) < 0.03) {
        transitioningRef.current = false;
      }
      invalidate();
    }
    controls.update();
  });

  return null;
}

/* -------------------------------------------------------------------------- */
/* Composite Smart Collar + Explodable NFC Chip Assembly                      */
/* -------------------------------------------------------------------------- */

interface CollarAssemblyProps {
  finish: EmblemFinish;
  explodeRef: React.MutableRefObject<number>;
  isSoftwareGl: boolean;
}

function CollarAssembly({ finish, explodeRef, isSoftwareGl }: CollarAssemblyProps) {
  const { gl, invalidate } = useThree();
  const rootRef = useRef<THREE.Group | null>(null);
  const strapRef = useRef<THREE.Group | null>(null);
  const bailRef = useRef<THREE.Group | null>(null);
  const pawGroupRef = useRef<THREE.Group | null>(null);
  const frontShellRef = useRef<THREE.Mesh | null>(null);
  const gasketRef = useRef<THREE.Mesh | null>(null);
  const bezelRef = useRef<THREE.Mesh | null>(null);
  const nfcGroupRef = useRef<THREE.Group | null>(null);
  const shieldRef = useRef<THREE.Mesh | null>(null);
  const cushionRef = useRef<THREE.Mesh | null>(null);
  const backShellRef = useRef<THREE.Group | null>(null);
  const screwsRef = useRef<THREE.Group | null>(null);
  const guideRailRef = useRef<THREE.Mesh | null>(null);

  const ringMatRef = useRef<THREE.MeshPhysicalMaterial | null>(null);
  const heartMatRef = useRef<THREE.MeshPhysicalMaterial | null>(null);
  const strapMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const nfcGlowMatRef = useRef<THREE.MeshStandardMaterial | null>(null);

  const preset = FINISH_PRESETS[finish];
  const maxAniso = useMemo(() => gl.capabilities.getMaxAnisotropy(), [gl]);

  // Build geometries once with proper disposal
  const geometries = useMemo(() => {
    const baseShape = createRoundedSquareShape(2.1, 0.56);
    const frontGeo = new THREE.ExtrudeGeometry(baseShape, {
      depth: 0.14,
      bevelEnabled: true,
      bevelThickness: 0.055,
      bevelSize: 0.045,
      bevelSegments: 5,
      curveSegments: 24,
    });
    frontGeo.center();
    applyPlanarSquircleUV(frontGeo, 2.25);

    const backGeo = new THREE.ExtrudeGeometry(baseShape, {
      depth: 0.16,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.04,
      bevelSegments: 4,
      curveSegments: 24,
    });
    backGeo.center();
    applyPlanarSquircleUV(backGeo, 2.25);

    const bezelShape = createHollowSquircleShape(2.26, 1.94, 0.62, 0.5);
    const bezelGeo = new THREE.ExtrudeGeometry(bezelShape, {
      depth: 0.34,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.025,
      bevelSegments: 4,
      curveSegments: 24,
    });
    bezelGeo.center();

    const gasketShape = createHollowSquircleShape(2.02, 1.72, 0.52, 0.44);
    const gasketGeo = new THREE.ExtrudeGeometry(gasketShape, {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 3,
      curveSegments: 20,
    });
    gasketGeo.center();

    const mainPadGeo = new THREE.ExtrudeGeometry(createMainPadShape(), {
      depth: 0.1,
      bevelEnabled: true,
      bevelThickness: 0.042,
      bevelSize: 0.034,
      bevelSegments: 4,
      curveSegments: 24,
    });
    mainPadGeo.center();

    const heartGeo = new THREE.ExtrudeGeometry(createHeartShape(0.56), {
      depth: 0.06,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.02,
      bevelSegments: 4,
      curveSegments: 24,
    });
    heartGeo.center();

    // Closed realistic pet collar loop sized so its front edge threads through the bail ring
    const strapGeo = new THREE.TorusGeometry(0.96, 0.115, 18, 64);
    const toeGeo = new THREE.SphereGeometry(0.22, 20, 16);
    const pcbGeo = new THREE.CylinderGeometry(0.76, 0.76, 0.045, 48);
    pcbGeo.rotateX(Math.PI / 2);

    const icGeo = new THREE.BoxGeometry(0.46, 0.46, 0.065);
    const shieldGeo = new THREE.CylinderGeometry(0.79, 0.79, 0.025, 48);
    shieldGeo.rotateX(Math.PI / 2);

    const cushionGeo = new THREE.TorusGeometry(0.76, 0.055, 14, 48);
    const qrPlateGeo = new THREE.PlaneGeometry(1.22, 1.22);
    const screwGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.16, 12);
    screwGeo.rotateX(Math.PI / 2);

    const bailGeo = new THREE.TorusGeometry(0.19, 0.046, 14, 32);
    const shadowGeo = new THREE.PlaneGeometry(4.2, 1.6);

    return {
      frontGeo,
      backGeo,
      bezelGeo,
      gasketGeo,
      mainPadGeo,
      heartGeo,
      strapGeo,
      toeGeo,
      pcbGeo,
      icGeo,
      shieldGeo,
      cushionGeo,
      qrPlateGeo,
      screwGeo,
      bailGeo,
      shadowGeo,
    };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(geometries).forEach((g) => g.dispose());
    };
  }, [geometries]);

  // Build static technical textures once
  const staticTextures = useMemo(() => {
    const pcbTex = createNfcPcbTexture();
    const chipTex = createNfcChipTopTexture();
    const qrTex = createBackQrPlateTexture();
    const shadowTex = createContactShadowTexture();
    [pcbTex, chipTex, qrTex].forEach((t) => {
      t.anisotropy = maxAniso;
    });
    return { pcbTex, chipTex, qrTex, shadowTex };
  }, [maxAniso]);

  useEffect(() => {
    return () => {
      Object.values(staticTextures).forEach((t) => t.dispose());
    };
  }, [staticTextures]);

  // Build finish-specific shell gradient texture
  const shellTex = useMemo(() => {
    const tex = createShellGradientTexture(preset.gradientStops);
    tex.anisotropy = maxAniso;
    return tex;
  }, [preset.gradientStops, maxAniso]);

  useEffect(() => {
    return () => {
      shellTex.dispose();
    };
  }, [shellTex]);

  useFrame((state, delta) => {
    const dt = Math.min(0.05, delta);
    const t = explodeRef.current; // 0 = assembled, 1 = fully exploded revealing NFC chip
    const elapsed = state.clock.elapsedTime;

    // Gentle living float for the whole collar medallion (static on demand when software GL & idle)
    if (rootRef.current && !isSoftwareGl) {
      rootRef.current.position.y = -0.08 + Math.sin(elapsed * 1.25) * 0.055;
      rootRef.current.rotation.y = Math.sin(elapsed * 0.45) * 0.07;
    }

    // Staggered CAD-like exploded positions along Z & Y
    const easeRange = (start: number, end: number) =>
      THREE.MathUtils.clamp((t - start) / (end - start), 0, 1);

    const pPaw = easeRange(0.0, 0.72);
    const pFront = easeRange(0.06, 0.8);
    const pGasket = easeRange(0.12, 0.82);
    const pNfc = easeRange(0.16, 0.94);
    const pBack = easeRange(0.05, 0.86);
    const pStrap = easeRange(0.0, 0.75);

    if (pawGroupRef.current) {
      pawGroupRef.current.position.z = 0.24 + pPaw * 1.78;
    }
    if (frontShellRef.current) {
      frontShellRef.current.position.z = 0.14 + pFront * 1.32;
    }
    if (gasketRef.current) {
      gasketRef.current.position.z = 0.07 + pGasket * 0.86;
    }
    if (bezelRef.current) {
      bezelRef.current.position.z = 0.0 - t * 0.18;
    }
    if (nfcGroupRef.current) {
      // NFC chip smoothly glides slightly forward and rises subtly to center stage!
      nfcGroupRef.current.position.z = 0.0 + pNfc * 0.34;
      nfcGroupRef.current.position.y = pNfc * 0.08;
      const chipScale = 1 + pNfc * 0.14;
      nfcGroupRef.current.scale.setScalar(chipScale);
      nfcGroupRef.current.rotation.z = isSoftwareGl ? pNfc * 0.15 : pNfc * 0.2 + Math.sin(elapsed * 0.9) * 0.04 * pNfc;
    }
    if (shieldRef.current) {
      shieldRef.current.position.z = -0.05 - pBack * 0.56;
    }
    if (cushionRef.current) {
      cushionRef.current.position.z = -0.07 - pBack * 0.88;
    }
    if (backShellRef.current) {
      backShellRef.current.position.z = -0.15 - pBack * 1.32;
    }
    if (screwsRef.current) {
      screwsRef.current.position.z = -0.16 - pBack * 1.85;
    }
    if (bailRef.current) {
      bailRef.current.position.y = 1.24 + pStrap * 0.34;
    }
    if (strapRef.current) {
      strapRef.current.position.y = 1.56 + pStrap * 0.68;
    }
    if (guideRailRef.current) {
      guideRailRef.current.scale.y = Math.max(0.001, t * 4.2);
      guideRailRef.current.visible = t > 0.04;
    }

    // Smoothly damp material colors when switching Logo / Amarillo / Naranja (instant on software GL)
    const colorLerp = isSoftwareGl ? 1 : 1 - Math.exp(-8 * dt);
    if (ringMatRef.current) {
      _color.setHex(preset.ringHex);
      ringMatRef.current.color.lerp(_color, colorLerp);
    }
    if (heartMatRef.current) {
      _color.setHex(preset.heartHex);
      heartMatRef.current.color.lerp(_color, colorLerp);
    }
    if (strapMatRef.current) {
      _color.setHex(preset.strapHex);
      strapMatRef.current.color.lerp(_color, colorLerp);
    }
    if (nfcGlowMatRef.current) {
      _color.setHex(preset.accentHex);
      nfcGlowMatRef.current.color.lerp(_color, colorLerp);
      nfcGlowMatRef.current.emissive.lerp(_color, colorLerp);
      nfcGlowMatRef.current.emissiveIntensity = 0.25 + pNfc * 0.95;
    }

    if (isSoftwareGl && t > 0.01 && t < 0.99) {
      invalidate();
    }
  });

  const toeSpecs: Array<[number, number, number, number, number]> = [
    [-0.64, 0.2, 0.32, 0.86, 1.12],
    [-0.25, 0.6, 0.16, 0.82, 1.15],
    [0.25, 0.6, -0.16, 0.82, 1.15],
    [0.64, 0.2, -0.32, 0.86, 1.12],
  ];

  const screwOffsets: Array<[number, number]> = [
    [-0.78, -0.78],
    [0.78, -0.78],
    [-0.78, 0.78],
    [0.78, 0.78],
  ];

  return (
    <group>
      <group ref={rootRef} position={[0, -0.08, 0]}>
        {/* Subtle technical axis alignment rail visible only during exploded view */}
        <mesh ref={guideRailRef} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
          <cylinderGeometry args={[0.011, 0.011, 1, 8]} />
          <meshBasicMaterial color="#1FA69B" transparent opacity={0.42} />
        </mesh>

        {/* 1. Collar Strap Loop (front edge threads right through the bail clasp) */}
        <group ref={strapRef} position={[0, 1.56, -0.92]}>
          <mesh geometry={geometries.strapGeo} rotation={[-Math.PI * 0.42, 0, 0]} castShadow>
            <meshStandardMaterial
              ref={strapMatRef}
              color={preset.strapHex}
              roughness={0.68}
              metalness={0.04}
            />
          </mesh>
          {/* Metallic strap clasp keeper resting where the collar meets the bail ring */}
          <mesh position={[0, -0.24, 0.92]} castShadow>
            <boxGeometry args={[0.3, 0.28, 0.3]} />
            <meshPhysicalMaterial
              color="#E5C068"
              metalness={0.92}
              roughness={0.22}
              clearcoat={0.4}
            />
          </mesh>
        </group>

        {/* 2. Top Bail Ring */}
        <group ref={bailRef} position={[0, 1.24, 0]}>
          <mesh geometry={geometries.bailGeo} castShadow>
            <meshPhysicalMaterial
              ref={ringMatRef}
              color={preset.ringHex}
              metalness={0.92}
              roughness={0.18}
              clearcoat={0.55}
            />
          </mesh>
        </group>

        {/* 3. Sculpted Porcelain Paw Emblem + Glossy Heart */}
        <group ref={pawGroupRef} position={[0, -0.02, 0.24]}>
          <mesh
            geometry={geometries.mainPadGeo}
            position={[0, -0.22, 0]}
            scale={[0.88, 0.88, 1]}
            castShadow
          >
            <meshPhysicalMaterial
              color="#FFFAF3"
              roughness={0.26}
              metalness={0.02}
              clearcoat={0.65}
              clearcoatRoughness={0.18}
            />
          </mesh>
          {toeSpecs.map(([tx, ty, rz, sx, sy], idx) => (
            <mesh
              key={idx}
              geometry={geometries.toeGeo}
              position={[tx, ty, 0.01]}
              scale={[sx, sy, 0.42]}
              rotation={[0, 0, rz]}
              castShadow
            >
              <meshPhysicalMaterial
                color="#FFFAF3"
                roughness={0.26}
                metalness={0.02}
                clearcoat={0.65}
                clearcoatRoughness={0.18}
              />
            </mesh>
          ))}
          <mesh geometry={geometries.heartGeo} position={[0, -0.24, 0.11]} castShadow>
            <meshPhysicalMaterial
              ref={heartMatRef}
              color={preset.heartHex}
              roughness={0.16}
              metalness={0.05}
              clearcoat={1}
              clearcoatRoughness={0.1}
            />
          </mesh>
        </group>

        {/* 4. Front Beveled Squircle Shell */}
        <mesh ref={frontShellRef} geometry={geometries.frontGeo} position={[0, 0, 0.14]} castShadow receiveShadow>
          <meshPhysicalMaterial
            map={shellTex}
            roughness={0.3}
            metalness={0.08}
            clearcoat={0.55}
            clearcoatRoughness={0.22}
          />
        </mesh>

        {/* 5. Silicone Waterproof Gasket */}
        <mesh ref={gasketRef} geometry={geometries.gasketGeo} position={[0, 0, 0.07]}>
          <meshStandardMaterial color="#1E292B" roughness={0.85} metalness={0.02} />
        </mesh>

        {/* 6. Machined Metallic Outer Frame / Bezel */}
        <mesh ref={bezelRef} geometry={geometries.bezelGeo} position={[0, 0, 0]} castShadow>
          <meshPhysicalMaterial
            color="#E8C675"
            metalness={0.92}
            roughness={0.22}
            clearcoat={0.45}
          />
        </mesh>

        {/* 7. INTERNAL NFC CHIP & COPPER ANTENNA MODULE (Star of Exploded View!) */}
        <group ref={nfcGroupRef} position={[0, 0, 0]}>
          {/* Fiberglass PCB Disc */}
          <mesh geometry={geometries.pcbGeo} castShadow receiveShadow>
            <meshStandardMaterial
              map={staticTextures.pcbTex}
              roughness={0.42}
              metalness={0.18}
            />
          </mesh>

          {/* 3D Brushed Copper Inductive Antenna Coils */}
          {[0.46, 0.56, 0.66].map((radius) => (
            <mesh key={radius} position={[0, 0, 0.028]}>
              <torusGeometry args={[radius, 0.017, 12, 64]} />
              <meshPhysicalMaterial
                color="#DF8C49"
                metalness={0.94}
                roughness={0.18}
                clearcoat={0.6}
              />
            </mesh>
          ))}

          {/* Glowing NFC Status Halo Ring */}
          <mesh position={[0, 0, 0.032]}>
            <torusGeometry args={[0.74, 0.018, 12, 64]} />
            <meshStandardMaterial
              ref={nfcGlowMatRef}
              color={preset.accentHex}
              emissive={preset.accentHex}
              emissiveIntensity={0.35}
              roughness={0.2}
              metalness={0.3}
            />
          </mesh>

          {/* Central Obsidian Silicon NFC IC Die */}
          <mesh geometry={geometries.icGeo} position={[0, 0, 0.042]} castShadow>
            <meshPhysicalMaterial
              map={staticTextures.chipTex}
              roughness={0.2}
              metalness={0.5}
              clearcoat={0.85}
            />
          </mesh>

          {/* Micro Gold Bonding Pins around IC perimeter */}
          {[-0.16, -0.05, 0.05, 0.16].map((offset) => (
            <group key={offset}>
              <mesh position={[offset, 0.25, 0.03]}>
                <boxGeometry args={[0.04, 0.06, 0.025]} />
                <meshStandardMaterial color="#F2C14E" metalness={0.95} roughness={0.2} />
              </mesh>
              <mesh position={[offset, -0.25, 0.03]}>
                <boxGeometry args={[0.04, 0.06, 0.025]} />
                <meshStandardMaterial color="#F2C14E" metalness={0.95} roughness={0.2} />
              </mesh>
            </group>
          ))}
        </group>

        {/* 8. RF Ferrite Shielding Foil */}
        <mesh ref={shieldRef} geometry={geometries.shieldGeo} position={[0, 0, -0.05]}>
          <meshPhysicalMaterial
            color="#CBD5D9"
            metalness={0.9}
            roughness={0.26}
            clearcoat={0.35}
          />
        </mesh>

        {/* 9. Shock-Absorber Silicone Cushion Ring */}
        <mesh ref={cushionRef} geometry={geometries.cushionGeo} position={[0, 0, -0.07]}>
          <meshStandardMaterial color="#FFF3E6" roughness={0.82} metalness={0.0} />
        </mesh>

        {/* 10. Rear Housing + Laser QR Plate */}
        <group ref={backShellRef} position={[0, 0, -0.15]}>
          <mesh geometry={geometries.backGeo} castShadow receiveShadow>
            <meshPhysicalMaterial
              map={shellTex}
              roughness={0.34}
              metalness={0.08}
              clearcoat={0.45}
            />
          </mesh>
          <mesh
            geometry={geometries.qrPlateGeo}
            position={[0, 0, -0.135]}
            rotation={[0, Math.PI, 0]}
          >
            <meshStandardMaterial
              map={staticTextures.qrTex}
              roughness={0.45}
              metalness={0.02}
              polygonOffset
              polygonOffsetFactor={-1}
            />
          </mesh>
        </group>

        {/* 11. Four Stainless Corner Fasteners */}
        <group ref={screwsRef} position={[0, 0, -0.16]}>
          {screwOffsets.map(([sx, sy], i) => (
            <mesh key={i} geometry={geometries.screwGeo} position={[sx, sy, 0]}>
              <meshPhysicalMaterial color="#DDE3E6" metalness={0.95} roughness={0.18} />
            </mesh>
          ))}
        </group>
      </group>

      {/* Soft grounded studio contact shadow */}
      <mesh
        geometry={geometries.shadowGeo}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -1.58, 0]}
      >
        <meshBasicMaterial
          map={staticTextures.shadowTex}
          transparent
          depthWrite={false}
          opacity={0.45}
        />
      </mesh>
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/* Main Exported Component                                                    */
/* -------------------------------------------------------------------------- */

export function Huellitas3DScene({ className = '' }: Huellitas3DSceneProps) {
  const [finish, setFinish] = useState<EmblemFinish>('logo');
  const [dockOpen, setDockOpen] = useState(true);
  const [isExploded, setIsExploded] = useState(false);
  const [explodePct, setExplodePct] = useState(0);
  const [autoPlaying, setAutoPlaying] = useState(false);
  const [resetNonce, setResetNonce] = useState(0);
  const [fallbackActive, setFallbackActive] = useState(false);

  const isSoftwareGl = useMemo(() => detectSoftwareWebGL(), []);
  const explodeRef = useRef<number>(0);
  const tweenRef = useRef<gsap.core.Tween | null>(null);
  const autoTimelineRef = useRef<gsap.core.Timeline | null>(null);
  const invalidateRef = useRef<(() => void) | null>(null);

  const stopAutoSequence = useCallback(() => {
    if (autoTimelineRef.current) {
      autoTimelineRef.current.kill();
      autoTimelineRef.current = null;
    }
    setAutoPlaying(false);
  }, []);

  const animateExplodeTo = useCallback(
    (target: number, duration = 1.25) => {
      if (tweenRef.current) {
        tweenRef.current.kill();
      }
      setIsExploded(target > 0.5);
      tweenRef.current = gsap.to(explodeRef, {
        current: target,
        duration,
        ease: target > 0.5 ? 'power3.out' : 'power3.inOut',
        onUpdate: () => {
          setExplodePct(Math.round(explodeRef.current * 100));
          invalidateRef.current?.();
        },
      });
    },
    []
  );

  const handleToggleExplode = useCallback(() => {
    stopAutoSequence();
    animateExplodeTo(explodeRef.current > 0.5 ? 0 : 1, 1.3);
  }, [animateExplodeTo, stopAutoSequence]);

  const handleAutoCycle = useCallback(() => {
    if (autoPlaying) {
      stopAutoSequence();
      return;
    }
    if (tweenRef.current) {
      tweenRef.current.kill();
    }
    setAutoPlaying(true);
    const tl = gsap.timeline({
      repeat: -1,
      repeatDelay: 0.45,
      onComplete: () => setAutoPlaying(false),
    });

    tl.call(() => setIsExploded(true))
      .to(explodeRef, {
        current: 1,
        duration: 1.5,
        ease: 'power3.out',
        onUpdate: () => {
          setExplodePct(Math.round(explodeRef.current * 100));
          invalidateRef.current?.();
        },
      })
      .to({}, { duration: 1.8 }) // Hold open so NFC chip & copper coil shine clearly
      .call(() => setIsExploded(false))
      .to(explodeRef, {
        current: 0,
        duration: 1.35,
        ease: 'power3.inOut',
        onUpdate: () => {
          setExplodePct(Math.round(explodeRef.current * 100));
          invalidateRef.current?.();
        },
      })
      .to({}, { duration: 1.0 });

    autoTimelineRef.current = tl;
  }, [autoPlaying, stopAutoSequence]);

  const handleSliderChange = (value: number) => {
    stopAutoSequence();
    if (tweenRef.current) tweenRef.current.kill();
    const norm = THREE.MathUtils.clamp(value / 100, 0, 1);
    explodeRef.current = norm;
    setExplodePct(value);
    setIsExploded(norm > 0.5);
    invalidateRef.current?.();
  };

  useEffect(() => {
    return () => {
      tweenRef.current?.kill();
      autoTimelineRef.current?.kill();
    };
  }, []);

  if (fallbackActive) {
    return (
      <div
        className={`relative rounded-[2rem] border border-[#E8D9C8] bg-[#FFF8F1] flex items-center justify-center p-8 ${className}`}
      >
        <img
          src="/pwa-512x512.png"
          alt="Logo 3D de HUELLITAS APP THREE"
          className="w-40 h-40 object-contain drop-shadow-lg"
        />
      </div>
    );
  }

  const preset = FINISH_PRESETS[finish];

  return (
    <div
      className={`relative rounded-[2rem] border border-[#E8D9C8] overflow-hidden select-none transition-colors duration-500 ${preset.bgClass} ${className}`}
    >
      {/* Isolated React Three Fiber Canvas (zero backdrop-blur over WebGL) */}
      <div
        className="w-full h-[360px] sm:h-[400px] md:h-[430px] cursor-grab active:cursor-grabbing touch-none"
        aria-label="Medalla inteligente 3D con despiece animado y chip NFC interior. Arrastrá para girar."
      >
        <Canvas
          frameloop={isSoftwareGl ? 'demand' : 'always'}
          dpr={isSoftwareGl ? 1 : [1, 2]}
          shadows={!isSoftwareGl}
          camera={{ position: [1.15, 0.35, 5.8], fov: 36, near: 0.1, far: 40 }}
          gl={{
            antialias: !isSoftwareGl,
            alpha: true,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.08,
            outputColorSpace: THREE.SRGBColorSpace,
          }}
          onCreated={({ invalidate, gl }) => {
            invalidateRef.current = invalidate;
            gl.domElement.addEventListener('webglcontextlost', (e) => {
              e.preventDefault();
              setFallbackActive(true);
            });
          }}
        >
          <StudioEnvironment />

          {/* 3-point warm/cool studio lighting rig */}
          <hemisphereLight args={[0xfff9f0, 0xcbece8, 1.0]} />
          <directionalLight
            position={[4.8, 6.2, 5.8]}
            intensity={2.2}
            color={0xfff2e2}
            castShadow={!isSoftwareGl}
            shadow-mapSize={[1024, 1024]}
            shadow-camera-left={-4}
            shadow-camera-right={4}
            shadow-camera-top={4}
            shadow-camera-bottom={-4}
            shadow-bias={-0.0005}
            shadow-normalBias={0.02}
          />
          <directionalLight position={[-4.5, -1.6, -3.5]} intensity={1.35} color={0x1fa69b} />
          <directionalLight position={[-3.8, 3.0, 3.2]} intensity={0.9} color={0xf46b5c} />

          <CollarAssembly
            finish={finish}
            explodeRef={explodeRef}
            isSoftwareGl={isSoftwareGl}
          />
          <RigOrbitControls
            isSoftwareGl={isSoftwareGl}
            resetNonce={resetNonce}
            isExploded={isExploded}
          />
        </Canvas>
      </div>

      {/* Minimal static top-left caption (no pulsating dots) */}
      <div className="pointer-events-none absolute top-4 left-5 right-5 flex items-center justify-between gap-2">
        <p className="text-[11px] font-medium text-[#63564E]">
          Medalla inteligente 3D · Arrastrá para girar
        </p>
        {explodePct >= 35 && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#0E6E68]/92 text-[#FFFBF6] text-[10px] font-semibold">
            <Cpu className="w-3 h-3" />
            <span>Chip NFC interior</span>
          </span>
        )}
      </div>

      {/* Unified Collapsible Bottom Control Dock (solid rgba surface, zero backdrop-blur) */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center gap-1 max-w-[96%]">
        <button
          type="button"
          onClick={() => setDockOpen((prev) => !prev)}
          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-t-lg bg-[#FFFBF6]/95 border border-[#E8D9C8] text-[10px] font-medium text-[#63564E] hover:text-[#0E6E68] cursor-pointer"
        >
          {dockOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
          <span>{dockOpen ? 'Ocultar controles' : 'Mostrar controles'}</span>
        </button>

        {dockOpen && (
          <div className="flex flex-col gap-1.5 p-2 rounded-2xl bg-[#FFFBF6]/96 border border-[#E8D9C8] shadow-sm w-full min-w-[290px] sm:min-w-[400px]">
            {/* Row 1: Explode / Reassemble + Auto Cycle + Scrubber */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleToggleExplode}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isExploded
                    ? 'bg-[#0E6E68] text-[#FFFBF6]'
                    : 'bg-[#D44A3A] text-[#FFFBF6] hover:bg-[#B33628]'
                }`}
              >
                {isExploded ? (
                  <>
                    <Minimize2 className="w-3.5 h-3.5" />
                    <span>Reensamblar</span>
                  </>
                ) : (
                  <>
                    <Layers className="w-3.5 h-3.5" />
                    <span>Despiezar</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleAutoCycle}
                title={autoPlaying ? 'Detener secuencia automática' : 'Ver despiece y reensamblado automático'}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  autoPlaying
                    ? 'bg-[#FFF0EC] border-[#F4B8AE] text-[#D44A3A]'
                    : 'bg-white border-[#E8D9C8] text-[#26201D] hover:bg-[#F8EFE4]'
                }`}
              >
                {autoPlaying ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
                <span>Auto</span>
              </button>

              <input
                type="range"
                min={0}
                max={100}
                value={explodePct}
                onChange={(e) => handleSliderChange(Number(e.target.value))}
                aria-label="Nivel de despiece del collar"
                className="flex-1 min-w-[68px] accent-[#0E6E68] cursor-pointer h-1.5"
              />
              <span className="font-mono text-[10px] text-[#63564E] tabular-nums w-8 text-right shrink-0">
                {explodePct}%
              </span>
            </div>

            {/* Row 2: Color Swatches (Logo, Amarillo, Naranja) + Reset */}
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#E8D9C8]/75">
              <div className="flex items-center gap-1">
                {(['logo', 'amarillo', 'naranja'] as EmblemFinish[]).map((key) => {
                  const active = finish === key;
                  const cfg = FINISH_PRESETS[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setFinish(key);
                        invalidateRef.current?.();
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[#0E6E68] text-[#FFFBF6]'
                          : 'text-[#63564E] hover:bg-[#F8EFE4] hover:text-[#26201D]'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                        style={{ background: cfg.swatchCss }}
                      />
                      <span>{cfg.label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setResetNonce((n) => n + 1)}
                title="Restablecer vista 3D"
                aria-label="Restablecer vista 3D"
                className="p-1.5 rounded-xl text-[#63564E] hover:bg-[#F8EFE4] hover:text-[#0E6E68] transition-colors shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
