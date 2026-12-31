import { Canvas, useFrame, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { Cpu, QrCode } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export type EmblemFinish = 'logo' | 'amarillo' | 'naranja';
type ShowcaseBadge = 'none' | 'nfc' | 'qr';

interface Huellitas3DSceneProps {
  className?: string;
}

interface FinishConfig {
  label: string;
  gradientStops: [string, string, string, string];
  heartHex: number;
  ringHex: number;
  strapHex: number;
  accentHex: number;
  bgClass: string;
}

const FINISH_ORDER: EmblemFinish[] = ['logo', 'amarillo', 'naranja'];

const FINISH_PRESETS: Record<EmblemFinish, FinishConfig> = {
  logo: {
    label: 'Logo',
    gradientStops: ['#F46B5C', '#F69447', '#EFC24E', '#1FA69B'],
    heartHex: 0xf06452,
    ringHex: 0xf2c14e,
    strapHex: 0x0e6e68,
    accentHex: 0x1fa69b,
    bgClass: 'bg-[radial-gradient(circle_at_50%_36%,#FFFFFF_0%,#FCEEE5_58%,#E4F4F1_100%)]',
  },
  amarillo: {
    label: 'Amarillo',
    gradientStops: ['#FEF08A', '#FACC15', '#F2B824', '#D9910C'],
    heartHex: 0xe6652e,
    ringHex: 0xca8a04,
    strapHex: 0xa16207,
    accentHex: 0xf59e0b,
    bgClass: 'bg-[radial-gradient(circle_at_50%_36%,#FFFFFF_0%,#FEF9E2_62%,#FBEBB8_100%)]',
  },
  naranja: {
    label: 'Naranja',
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
    ctx.fillStyle = '#0D4B47';
    ctx.fillRect(0, 0, size, size);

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

    ctx.strokeStyle = '#E59D54';
    for (let r = 112; r <= 204; r += 18) {
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, r, 0.08, Math.PI * 2 - 0.08);
      ctx.stroke();
    }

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

    ctx.fillStyle = '#F2C14E';
    ctx.beginPath();
    ctx.arc(46, 46, 8, 0, Math.PI * 2);
    ctx.fill();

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
        if (!inCorner && (r * 7 + c * 13 + r * c) % 3 === 0) {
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

function createHollowSquircleShape(
  outer: number,
  inner: number,
  radiusOut: number,
  radiusIn: number
): THREE.Shape {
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
  s.bezierCurveTo(
    -0.55 * scale,
    -0.18 * scale,
    -0.72 * scale,
    0.38 * scale,
    -0.32 * scale,
    0.52 * scale
  );
  s.bezierCurveTo(-0.12 * scale, 0.58 * scale, 0, 0.38 * scale, 0, 0.3 * scale);
  s.bezierCurveTo(0, 0.38 * scale, 0.12 * scale, 0.58 * scale, 0.32 * scale, 0.52 * scale);
  s.bezierCurveTo(
    0.72 * scale,
    0.38 * scale,
    0.55 * scale,
    -0.18 * scale,
    0,
    -0.56 * scale
  );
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

// Reusable scratch helpers outside render loop (zero GC)
const _color = new THREE.Color();
const _lookTarget = new THREE.Vector3(0, 0.18, 0);

/* -------------------------------------------------------------------------- */
/* Automated Showcase State (mutated by GSAP timeline, zero React churn)      */
/* -------------------------------------------------------------------------- */

interface ShowcaseRig {
  explode: number;
  rotY: number;
  rotX: number;
  camY: number;
  camZ: number;
  lookY: number;
}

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

interface SoftwareGlTickerProps {
  timelineRef: React.MutableRefObject<gsap.core.Timeline | null>;
}

/**
 * Software WebGL safe loop: waits for GPU fence completion + 80 ms pause
 * before stepping the GSAP timeline and scheduling the next frame.
 */
function SoftwareGlTicker({ timelineRef }: SoftwareGlTickerProps) {
  const { gl, invalidate } = useThree();

  useEffect(() => {
    let active = true;
    let timerId = 0;
    let lastStamp = performance.now();

    const afterDraw = (cb: () => void) => {
      const ctx = gl.getContext() as WebGL2RenderingContext;
      if (ctx && typeof ctx.fenceSync === 'function') {
        const sync = ctx.fenceSync(ctx.SYNC_GPU_COMMANDS_COMPLETE, 0);
        ctx.flush();
        const poll = () => {
          if (!active) {
            if (sync) ctx.deleteSync(sync);
            return;
          }
          const status = sync ? ctx.getSyncParameter(sync, ctx.SYNC_STATUS) : ctx.SIGNALED;
          if (status === ctx.UNSIGNALED) {
            timerId = window.setTimeout(poll, 8);
          } else {
            if (sync) ctx.deleteSync(sync);
            timerId = window.setTimeout(cb, 80);
          }
        };
        timerId = window.setTimeout(poll, 8);
      } else {
        timerId = window.setTimeout(cb, 100);
      }
    };

    const tick = () => {
      if (!active) return;
      const now = performance.now();
      const dt = Math.min(0.18, (now - lastStamp) / 1000);
      lastStamp = now;

      const tl = timelineRef.current;
      if (tl) {
        const dur = tl.duration();
        if (dur > 0) {
          tl.time((tl.time() + dt) % dur, false);
        }
      }
      invalidate();
      afterDraw(tick);
    };

    timerId = window.setTimeout(tick, 120);

    return () => {
      active = false;
      window.clearTimeout(timerId);
    };
  }, [gl, invalidate, timelineRef]);

  return null;
}

/* -------------------------------------------------------------------------- */
/* Composite Smart Collar + Automatic Exploding / Rotating NFC Chip Assembly  */
/* -------------------------------------------------------------------------- */

interface CollarAssemblyProps {
  finish: EmblemFinish;
  rigRef: React.MutableRefObject<ShowcaseRig>;
  isSoftwareGl: boolean;
}

function CollarAssembly({ finish, rigRef, isSoftwareGl }: CollarAssemblyProps) {
  const { gl, camera } = useThree();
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
    const shadowGeo = new THREE.PlaneGeometry(4.6, 1.8);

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
    const rig = rigRef.current;
    const t = rig.explode; // 0 = assembled, 1 = fully exploded revealing NFC chip
    const elapsed = state.clock.elapsedTime;

    // Automatic camera framing smoothly zooms out as parts expand so nothing clips
    camera.position.x = 0;
    camera.position.y = rig.camY;
    camera.position.z = rig.camZ;
    _lookTarget.set(0, rig.lookY, 0);
    camera.lookAt(_lookTarget);

    // Automatic 360° turntable rotation + gentle living float
    if (rootRef.current) {
      rootRef.current.position.y = -0.05 + (isSoftwareGl ? 0 : Math.sin(elapsed * 1.15) * 0.045);
      rootRef.current.rotation.y = rig.rotY;
      rootRef.current.rotation.x = rig.rotX;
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
      pawGroupRef.current.position.z = 0.24 + pPaw * 1.72;
    }
    if (frontShellRef.current) {
      frontShellRef.current.position.z = 0.14 + pFront * 1.26;
    }
    if (gasketRef.current) {
      gasketRef.current.position.z = 0.07 + pGasket * 0.82;
    }
    if (bezelRef.current) {
      bezelRef.current.position.z = -t * 0.16;
    }
    if (nfcGroupRef.current) {
      nfcGroupRef.current.position.z = pNfc * 0.34;
      nfcGroupRef.current.position.y = pNfc * 0.08;
      nfcGroupRef.current.scale.setScalar(1 + pNfc * 0.14);
      nfcGroupRef.current.rotation.z = isSoftwareGl
        ? pNfc * 0.15
        : pNfc * 0.18 + Math.sin(elapsed * 0.95) * 0.05 * pNfc;
    }
    if (shieldRef.current) {
      shieldRef.current.position.z = -0.05 - pBack * 0.56;
    }
    if (cushionRef.current) {
      cushionRef.current.position.z = -0.07 - pBack * 0.88;
    }
    if (backShellRef.current) {
      backShellRef.current.position.z = -0.15 - pBack * 1.3;
    }
    if (screwsRef.current) {
      screwsRef.current.position.z = -0.16 - pBack * 1.82;
    }
    if (bailRef.current) {
      bailRef.current.position.y = 1.24 + pStrap * 0.32;
    }
    if (strapRef.current) {
      strapRef.current.position.y = 1.56 + pStrap * 0.62;
    }
    if (guideRailRef.current) {
      guideRailRef.current.scale.y = Math.max(0.001, t * 4.15);
      guideRailRef.current.visible = t > 0.04;
    }

    // Smooth material color transitions across Logo / Amarillo / Naranja
    const colorLerp = isSoftwareGl ? 1 : 1 - Math.exp(-3.5 * dt);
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
      nfcGlowMatRef.current.emissiveIntensity = 0.25 + pNfc * 1.0;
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
      <group ref={rootRef} position={[0, -0.05, 0]}>
        {/* Subtle technical axis alignment rail visible only during exploded view */}
        <mesh ref={guideRailRef} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
          <cylinderGeometry args={[0.011, 0.011, 1, 8]} />
          <meshBasicMaterial color="#1FA69B" transparent opacity={0.45} />
        </mesh>

        {/* 1. Collar Strap Loop */}
        <group ref={strapRef} position={[0, 1.56, -0.92]}>
          <mesh geometry={geometries.strapGeo} rotation={[-Math.PI * 0.42, 0, 0]} castShadow>
            <meshStandardMaterial
              ref={strapMatRef}
              color={preset.strapHex}
              roughness={0.68}
              metalness={0.04}
            />
          </mesh>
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
        <mesh
          ref={frontShellRef}
          geometry={geometries.frontGeo}
          position={[0, 0, 0.14]}
          castShadow
          receiveShadow
        >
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

        {/* 7. INTERNAL NFC CHIP & COPPER ANTENNA MODULE */}
        <group ref={nfcGroupRef} position={[0, 0, 0]}>
          <mesh geometry={geometries.pcbGeo} castShadow receiveShadow>
            <meshStandardMaterial
              map={staticTextures.pcbTex}
              roughness={0.42}
              metalness={0.18}
            />
          </mesh>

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

          <mesh geometry={geometries.icGeo} position={[0, 0, 0.042]} castShadow>
            <meshPhysicalMaterial
              map={staticTextures.chipTex}
              roughness={0.2}
              metalness={0.5}
              clearcoat={0.85}
            />
          </mesh>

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
        position={[0, -1.62, 0]}
      >
        <meshBasicMaterial
          map={staticTextures.shadowTex}
          transparent
          depthWrite={false}
          opacity={0.42}
        />
      </mesh>
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/* Main Exported Component — Autonomous 360° Explode / Reassemble Showcase    */
/* -------------------------------------------------------------------------- */

export function Huellitas3DScene({ className = '' }: Huellitas3DSceneProps) {
  const [finishIndex, setFinishIndex] = useState(0);
  const [badge, setBadge] = useState<ShowcaseBadge>('none');
  const [fallbackActive, setFallbackActive] = useState(false);

  const isSoftwareGl = useMemo(() => detectSoftwareWebGL(), []);
  const rigRef = useRef<ShowcaseRig>({
    explode: 0,
    rotY: -0.22,
    rotX: 0.08,
    camY: 0.48,
    camZ: 6.15,
    lookY: 0.22,
  });
  const timelineRef = useRef<gsap.core.Timeline | null>(null);
  const badgeRef = useRef<ShowcaseBadge>('none');

  // Continuous autonomous choreography:
  // 1) Front hero assembled pose
  // 2) Smooth turn to rear showing the QR plate & stainless fasteners
  // 3) Rotate to 3/4 profile and explode all 11 layers revealing the NFC chip & copper coil
  // 4) Full 360° orbit while exploded so every layer & angle is visible
  // 5) Reassemble seamlessly back into the hero front pose and cycle finish color
  useEffect(() => {
    const rig = rigRef.current;
    const setBadgeSafe = (next: ShowcaseBadge) => {
      if (badgeRef.current !== next) {
        badgeRef.current = next;
        setBadge(next);
      }
    };

    const tl = gsap.timeline({
      repeat: -1,
      paused: isSoftwareGl,
      onRepeat: () => {
        setFinishIndex((prev) => (prev + 1) % FINISH_ORDER.length);
      },
      onUpdate: () => {
        const normAngle = ((rig.rotY % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const showingBack = normAngle > Math.PI * 0.68 && normAngle < Math.PI * 1.32;
        if (rig.explode >= 0.38) {
          setBadgeSafe('nfc');
        } else if (showingBack) {
          setBadgeSafe('qr');
        } else {
          setBadgeSafe('none');
        }
      },
    });

    // Phase 1: Brief poised hero front presentation
    tl.to(rig, {
      rotY: 0.28,
      rotX: 0.07,
      duration: 1.5,
      ease: 'sine.inOut',
    })
      // Phase 2: Rotate smoothly to back to show the QR plate + corner screws
      .to(rig, {
        rotY: Math.PI,
        rotX: -0.04,
        camZ: 6.45,
        duration: 2.0,
        ease: 'power2.inOut',
      })
      .to(rig, {
        rotY: Math.PI + 0.22,
        duration: 0.9,
        ease: 'sine.inOut',
      })
      // Phase 3: Turn to 3/4 side view and EXPLODE all 11 layers revealing the NFC chip
      .to(rig, {
        rotY: Math.PI * 1.36,
        rotX: 0.14,
        camY: 0.92,
        camZ: 8.15,
        lookY: 0.36,
        duration: 1.7,
        ease: 'power2.inOut',
      })
      .to(
        rig,
        {
          explode: 1,
          duration: 1.7,
          ease: 'power3.out',
        },
        '<'
      )
      // Phase 4: Full slow 360° turntable sweep while exploded showing every single layer
      .to(rig, {
        rotY: Math.PI * 2.28,
        rotX: 0.18,
        duration: 3.1,
        ease: 'sine.inOut',
      })
      .to(rig, {
        rotY: Math.PI * 3.18,
        rotX: 0.11,
        duration: 2.8,
        ease: 'sine.inOut',
      })
      // Phase 5: REASSEMBLE smoothly returning to exact front hero angle (zero-jump loop)
      .to(rig, {
        explode: 0,
        duration: 1.55,
        ease: 'power3.inOut',
      })
      .to(
        rig,
        {
          rotY: Math.PI * 4 - 0.22,
          rotX: 0.08,
          camY: 0.48,
          camZ: 6.15,
          lookY: 0.22,
          duration: 1.75,
          ease: 'power2.inOut',
        },
        '<'
      )
      // Brief calm pause before seamlessly repeating in the next finish
      .to({}, { duration: 0.85 });

    timelineRef.current = tl;

    return () => {
      tl.kill();
      timelineRef.current = null;
    };
  }, [isSoftwareGl]);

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

  const finish = FINISH_ORDER[finishIndex];
  const preset = FINISH_PRESETS[finish];

  return (
    <div
      className={`relative rounded-[2rem] border border-[#E8D9C8] overflow-hidden select-none transition-colors duration-700 ${preset.bgClass} ${className}`}
    >
      {/* Pure unobstructed 3D Canvas — automatic spin, explode & reassemble with no controls */}
      <div
        className="w-full h-[360px] sm:h-[400px] md:h-[430px] pointer-events-none"
        aria-label="Medalla inteligente 3D con giro, despiece y reensamblado automáticos mostrando el chip NFC interior y el código QR trasero."
      >
        <Canvas
          frameloop={isSoftwareGl ? 'demand' : 'always'}
          dpr={isSoftwareGl ? 1 : [1, 2]}
          shadows={!isSoftwareGl}
          camera={{ position: [0, 0.48, 6.15], fov: 36, near: 0.1, far: 45 }}
          gl={{
            antialias: !isSoftwareGl,
            alpha: true,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.08,
            outputColorSpace: THREE.SRGBColorSpace,
          }}
          onCreated={({ gl }) => {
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
            shadow-camera-left={-4.5}
            shadow-camera-right={4.5}
            shadow-camera-top={4.5}
            shadow-camera-bottom={-4.5}
            shadow-bias={-0.0005}
            shadow-normalBias={0.02}
          />
          <directionalLight position={[-4.5, -1.6, -3.5]} intensity={1.35} color={0x1fa69b} />
          <directionalLight position={[-3.8, 3.0, 3.2]} intensity={0.9} color={0xf46b5c} />

          <CollarAssembly finish={finish} rigRef={rigRef} isSoftwareGl={isSoftwareGl} />
          {isSoftwareGl && <SoftwareGlTicker timelineRef={timelineRef} />}
        </Canvas>
      </div>

      {/* Minimal static top caption (zero controls, zero pulsating dots) */}
      <div className="pointer-events-none absolute top-4 left-5 right-5 flex items-center justify-between gap-2">
        <p className="text-[11px] font-medium text-[#63564E]">Medalla inteligente 3D</p>
        {badge === 'nfc' && (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-[#0E6E68]/92 text-[#FFFBF6] text-[10px] font-semibold">
            <Cpu className="w-3 h-3" />
            <span>Chip NFC interior</span>
          </span>
        )}
        {badge === 'qr' && (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-[#26201D]/90 text-[#FFFBF6] text-[10px] font-semibold">
            <QrCode className="w-3 h-3" />
            <span>Código QR trasero</span>
          </span>
        )}
      </div>
    </div>
  );
}
