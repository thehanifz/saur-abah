import React, { useMemo } from 'react';
import { ThreeCanvas } from '@remotion/three';
import { interpolate, spring } from 'remotion';
import * as THREE from 'three';
import type { Object3DModel } from '../../types';
import { DESIGN_COLORS } from '../../theme';

const INK = DESIGN_COLORS.ink;
const OUTLINE = 0.035;
/** Canvas dibuat lebih besar dari kotaknya agar bagian yang menonjol saat berputar tidak terpotong. */
const BLEED = 1.3;
const FOV = (2 * Math.atan(Math.tan((28 * Math.PI) / 360) * BLEED) * 180) / Math.PI;

/** Tiga tingkat bayangan datar (toon), tanpa gradasi halus. */
const TOON_RAMP = (() => {
  const tex = new THREE.DataTexture(
    new Uint8Array([120, 120, 190, 255, 255, 255]),
    6,
    1,
    THREE.RedFormat
  );
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
})();

/** Outline tinta: sisi belakang mesh yang digembungkan searah normal. */
const INK_HULL = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  uniforms: { width: { value: OUTLINE }, ink: { value: new THREE.Color(INK) } },
  vertexShader: `
    uniform float width;
    void main() {
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position + normalize(normal) * width, 1.0);
    }`,
  fragmentShader: `
    uniform vec3 ink;
    void main() {
      gl_FragColor = vec4(ink, 1.0);
      #include <colorspace_fragment>
    }`,
});

const ToonMesh: React.FC<{
  geometry: THREE.BufferGeometry;
  color: string;
  position?: [number, number, number];
}> = ({ geometry, color, position }) => (
  <group position={position}>
    <mesh geometry={geometry}>
      <meshToonMaterial color={color} gradientMap={TOON_RAMP} />
    </mesh>
    <mesh geometry={geometry} material={INK_HULL} />
  </group>
);

/** Cincin tinta di sambungan dua bagian; `normal` = arah sumbu cincin. */
const InkRing: React.FC<{
  at: THREE.Vector3;
  normal: THREE.Vector3;
  radius: number;
  tube?: number;
  children?: React.ReactNode;
}> = ({ at, normal, radius, tube = 0.026, children }) => {
  const quaternion = useMemo(
    () =>
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 0, 1),
        normal.clone().normalize()
      ),
    [normal]
  );
  return (
    <group position={at} quaternion={quaternion}>
      <mesh>
        <torusGeometry args={[radius, tube, 10, 40]} />
        <meshBasicMaterial color={INK} />
      </mesh>
      {children}
    </group>
  );
};

/** Muka koin; warna & tata letak mengikuti assets-shared/objects/koin_500_perak.svg. */
function makeCoinFace(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D tidak tersedia untuk muka koin 3D');
  ctx.scale(5.12, 5.12);
  ctx.translate(100, 100);
  const ring = (radius: number, width: number, dash: number[] = []) => {
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.setLineDash(dash);
    ctx.lineWidth = width;
    ctx.strokeStyle = '#8A5714';
    ctx.stroke();
  };
  ctx.fillStyle = '#D49533';
  ctx.fillRect(-100, -100, 200, 200);
  ctx.beginPath();
  ctx.arc(0, 0, 84, 0, Math.PI * 2);
  ctx.fillStyle = '#F4C75C';
  ctx.fill();
  ring(84, 5);
  ring(69, 3, [10, 8]);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#633D0A';
  ctx.font = '900 28px "Liberation Sans", "DejaVu Sans", sans-serif';
  ctx.fillText('Rp', 0, -17);
  ctx.fillStyle = '#4A2B05';
  ctx.font = '900 60px "Liberation Sans", "DejaVu Sans", sans-serif';
  ctx.fillText('500', 0, 36);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const Koin: React.FC = () => {
  const face = useMemo(makeCoinFace, []);
  return (
    <group>
      <mesh rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[1, 1, 0.2, 64, 1, true]} />
        <meshToonMaterial color="#B87A24" gradientMap={TOON_RAMP} />
      </mesh>
      {[0, Math.PI].map((yaw) => (
        <group key={yaw} rotation-y={yaw}>
          <mesh position-z={0.1}>
            <circleGeometry args={[1, 64]} />
            <meshToonMaterial map={face} gradientMap={TOON_RAMP} />
          </mesh>
        </group>
      ))}
      <mesh rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[1.05, 1.05, 0.27, 64]} />
        <meshBasicMaterial color={INK} side={THREE.BackSide} />
      </mesh>
    </group>
  );
};

const vec = (x: number, y: number) => new THREE.Vector3(x, y, 0);

function lathe(profile: Array<[number, number]>): THREE.LatheGeometry {
  const curve = new THREE.SplineCurve(profile.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.LatheGeometry(curve.getPoints(40), 56);
}

/** Tabung sepanjang kurva yang jari-jarinya berubah dari `from` ke `to`. */
function taperedTube(curve: THREE.Curve<THREE.Vector3>, from: number, to: number) {
  const segments = 32;
  const sides = 20;
  const geometry = new THREE.TubeGeometry(curve, segments, 1, sides);
  const pos = geometry.attributes.position;
  const point = new THREE.Vector3();
  for (let i = 0; i <= segments; i += 1) {
    const center = curve.getPointAt(i / segments);
    const radius = from + (to - from) * (i / segments);
    for (let j = 0; j <= sides; j += 1) {
      const idx = i * (sides + 1) + j;
      point.fromBufferAttribute(pos, idx).sub(center).multiplyScalar(radius).add(center);
      pos.setXYZ(idx, point.x, point.y, point.z);
    }
  }
  return geometry;
}

const SPOUT_FROM = 0.24;
const SPOUT_TO = 0.11;
const HANDLE_RADIUS = 0.085;

function makeTeapot() {
  const spoutCurve = new THREE.CubicBezierCurve3(
    vec(-0.7, -0.35),
    vec(-1.2, -0.3),
    vec(-1.05, 0.2),
    vec(-1.42, 0.42)
  );
  const handleCurve = new THREE.CubicBezierCurve3(
    vec(0.72, 0.36),
    vec(1.5, 0.6),
    vec(1.5, -0.5),
    vec(0.78, -0.42)
  );
  const joint = (curve: THREE.Curve<THREE.Vector3>, t: number) => ({
    at: curve.getPointAt(t),
    normal: curve.getTangentAt(t),
  });
  return {
    body: lathe([
      [0.001, -0.8],
      [0.45, -0.8],
      [0.72, -0.62],
      [0.9, -0.15],
      [0.8, 0.32],
      [0.5, 0.58],
      [0.001, 0.6],
    ]),
    lid: lathe([
      [0.001, 0.52],
      [0.52, 0.54],
      [0.44, 0.7],
      [0.22, 0.83],
      [0.001, 0.86],
    ]),
    band: lathe([
      [0.89, -0.2],
      [0.925, -0.14],
      [0.915, -0.06],
      [0.88, -0.02],
    ]),
    knob: new THREE.SphereGeometry(0.12, 24, 16),
    spout: taperedTube(spoutCurve, SPOUT_FROM, SPOUT_TO),
    handle: new THREE.TubeGeometry(handleCurve, 32, HANDLE_RADIUS, 16),
    spoutTip: joint(spoutCurve, 1),
    spoutBase: joint(spoutCurve, 0.15),
    handleTop: joint(handleCurve, 0.06),
    handleBottom: joint(handleCurve, 0.95),
  };
}

const Teko: React.FC = () => {
  const t = useMemo(makeTeapot, []);
  return (
    <group>
      <ToonMesh geometry={t.body} color="#C95E3D" />
      <ToonMesh geometry={t.spout} color="#C95E3D" />
      <ToonMesh geometry={t.handle} color={DESIGN_COLORS.primary} />
      <ToonMesh geometry={t.lid} color={DESIGN_COLORS.accent} />
      <ToonMesh geometry={t.knob} color={DESIGN_COLORS.primary} position={[0, 0.95, 0]} />
      <mesh geometry={t.band}>
        <meshToonMaterial color={DESIGN_COLORS.paper} gradientMap={TOON_RAMP} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0.545, 0]} rotation-x={Math.PI / 2}>
        <torusGeometry args={[0.53, 0.022, 10, 56]} />
        <meshBasicMaterial color={INK} />
      </mesh>
      <InkRing {...t.spoutBase} radius={0.224} />
      <InkRing {...t.handleTop} radius={HANDLE_RADIUS + 0.008} />
      <InkRing {...t.handleBottom} radius={HANDLE_RADIUS + 0.008} />
      <InkRing {...t.spoutTip} radius={SPOUT_TO} tube={0.032}>
        <mesh>
          <circleGeometry args={[SPOUT_TO, 32]} />
          <meshBasicMaterial color="#4A2415" side={THREE.DoubleSide} />
        </mesh>
      </InkRing>
    </group>
  );
};

interface ModelSpec {
  Model: React.FC;
  scale: number;
  tilt: number;
  /** Putaran masuk (rad) yang mereda ke 0, lalu ayunan pelan. */
  enterYaw: number;
  sway: number;
  swaySpeed: number;
  shadowY: number;
}

const MODELS: Record<Object3DModel, ModelSpec> = {
  koin: { Model: Koin, scale: 0.94, tilt: 0.1, enterYaw: -Math.PI * 2, sway: 0.55, swaySpeed: 1.5, shadowY: -1.04 },
  teko: { Model: Teko, scale: 0.84, tilt: 0.08, enterYaw: -2.6, sway: 0.75, swaySpeed: 1.2, shadowY: -0.75 },
};

export interface Object3DCanvasProps {
  model: Object3DModel;
  /** Frame lokal beat ini; satu-satunya sumber gerak agar render deterministik. */
  beatFrame: number;
  fps: number;
  size: number;
}

const Object3DCanvas: React.FC<Object3DCanvasProps> = ({ model, beatFrame, fps, size }) => {
  const { Model, scale, tilt, enterYaw, sway, swaySpeed, shadowY } = MODELS[model];
  const settle = spring({
    frame: beatFrame,
    fps,
    config: { damping: 22, stiffness: 45, mass: 1 },
  });
  const yaw =
    interpolate(settle, [0, 1], [enterYaw, 0]) + Math.sin((beatFrame / fps) * swaySpeed) * sway;
  const canvasSize = Math.round(size * BLEED);

  return (
    <ThreeCanvas
      width={canvasSize}
      height={canvasSize}
      flat
      dpr={1.5}
      camera={{ fov: FOV, position: [0, 0.9, 5.6] }}
      onCreated={({ camera }) => camera.lookAt(0, 0, 0)}
      style={{ flexShrink: 0 }}
    >
      <directionalLight position={[-3, 4, 5]} intensity={Math.PI} />
      <group rotation={[tilt, yaw, 0]} scale={scale}>
        <Model />
      </group>
      <mesh position={[0, shadowY, 0]} rotation-x={-Math.PI / 2} scale={[0.95, 0.45, 1]}>
        <circleGeometry args={[1, 48]} />
        <meshBasicMaterial color={INK} transparent opacity={0.16} />
      </mesh>
    </ThreeCanvas>
  );
};

export default Object3DCanvas;
