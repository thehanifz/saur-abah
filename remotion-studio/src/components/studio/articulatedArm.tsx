import React from 'react';
import type { ArmGimmick, VisemeCode } from '../../types';

export type ArmPose = 'rest' | 'explain' | 'hold_mug' | 'wave' | 'thumbs_up';

export interface ArmPoseAngles {
  shoulderDeg: number;
  elbowDeg: number;
  handDeg: number;
  pose: ArmPose;
  /** Bobot tiap bentuk tangan (0..1) untuk crossfade antar pose. */
  poseWeights?: Partial<Record<ArmPose, number>>;
}

export function resolveArmGimmick(
  explicitGimmick: ArmGimmick | undefined,
  isSpeaking: boolean,
  emotion: string | undefined,
  tSec: number
): ArmGimmick {
  if (explicitGimmick) return explicitGimmick;
  if (!isSpeaking) {
    // Subtle occasional tea sip while listening cleanly on a deterministic cycle
    const cycle = tSec % 16;
    if (cycle >= 10.5 && cycle <= 13.8) return 'sip_tea';
    return 'rest';
  }
  const emo = (emotion || 'warm').trim().toLowerCase();
  if (emo === 'laughing' || emo === 'mischievous') return 'wave';
  if (emo === 'punchline' || emo === 'surprised') return 'thumbs_up';
  if (emo === 'nostalgic' || emo === 'reflective' || emo === 'closing') {
    return (tSec % 10) > 6.5 ? 'sip_tea' : 'explain';
  }
  return 'explain';
}

/**
 * Fase minum teh 0..1 yang selalu dimulai dan berakhir di 0 (lengan kembali ke posisi rest),
 * sehingga tidak ada loncatan sudut saat gimmick berganti. undefined = gimmick eksplisit dari manifest.
 */
export function getSipPhase(
  explicitGimmick: ArmGimmick | undefined,
  isSpeaking: boolean,
  emotion: string | undefined,
  tSec: number
): number | undefined {
  if (explicitGimmick) return undefined;
  if (!isSpeaking) {
    const c = tSec % 16;
    return c >= 10.5 && c <= 13.8 ? (c - 10.5) / 3.3 : undefined;
  }
  const emo = (emotion || 'warm').trim().toLowerCase();
  if (emo === 'nostalgic' || emo === 'reflective' || emo === 'closing') {
    const c = tSec % 10;
    return c > 6.5 ? (c - 6.5) / 3.5 : undefined;
  }
  return undefined;
}

export function getArmTargetAngles(
  isAbah: boolean,
  gimmick: ArmGimmick,
  t: number,
  sipPhase?: number
): ArmPoseAngles {
  const sipLift =
    sipPhase !== undefined
      ? Math.sin(Math.min(1, Math.max(0, sipPhase)) * Math.PI)
      : Math.sin(((t * 0.42) % 1) * Math.PI);
  // s = +1 untuk Abah (lengan kiri layar), -1 untuk Cucu (cermin)
  const s = isAbah ? 1 : -1;
  const base = isAbah ? 102 : 78;

  switch (gimmick) {
    case 'explain':
      // Lengan atas turun, lengan bawah terangkat ke depan dada agar gestur terlihat di atas meja
      return {
        shoulderDeg: base - 26 * s + s * Math.sin(t * 3.4) * 7,
        elbowDeg: s * (-66 + Math.cos(t * 3.4) * 12),
        handDeg: s * (-6 + Math.sin(t * 4.6) * 12),
        pose: 'explain',
      };
    case 'sip_tea':
      return {
        shoulderDeg: base - s * (sipLift * 40) + s * Math.sin(t * 1.9) * 1.2 * (1 - sipLift),
        elbowDeg: s * (8 - sipLift * 96),
        handDeg: s * -sipLift * 6,
        pose: sipLift > 0.25 ? 'hold_mug' : 'rest',
      };
    case 'wave':
      return {
        shoulderDeg: base - 34 * s + s * Math.sin(t * 4.2) * 5,
        elbowDeg: s * (-92 + Math.sin(t * 7.0) * 18),
        handDeg: s * (Math.cos(t * 7.0) * 20),
        pose: 'wave',
      };
    case 'thumbs_up':
      return {
        shoulderDeg: base - 28 * s + s * Math.sin(t * 2.6) * 3,
        elbowDeg: s * (-78 + Math.sin(t * 3.4) * 6),
        handDeg: s * (-4 + Math.sin(t * 3.4) * 5),
        pose: 'thumbs_up',
      };
    case 'rest':
    default:
      return {
        shoulderDeg: base + s * Math.sin(t * 1.9) * 1.2,
        elbowDeg: s * (8 - Math.sin(t * 1.9) * 1.5),
        handDeg: 0,
        pose: 'rest',
      };
  }
}

/**
 * Rata-rata bergerak N frame ke belakang: perubahan pose/gimmick menjadi rampa halus (~N frame)
 * dan tetap deterministik per-frame (Remotion tidak menyimpan state).
 */
export interface ArmSample {
  isSpeaking: boolean;
  emotion?: string;
  gimmick?: ArmGimmick;
}

export function getBlendedArm(
  isAbah: boolean,
  frame: number,
  fps: number,
  sampleAt: (tSec: number) => ArmSample,
  blendFrames = 12
): { arm: ArmPoseAngles; speakWeight: number } {
  const steps = Math.max(1, blendFrames);
  let sh = 0;
  let el = 0;
  let hd = 0;
  let speak = 0;
  const weights: Partial<Record<ArmPose, number>> = {};
  let n = 0;
  for (let k = 0; k < steps; k += 1) {
    const f = Math.max(0, frame - k);
    const t = f / Math.max(1, fps);
    const sm = sampleAt(t);
    const g = resolveArmGimmick(sm.gimmick, sm.isSpeaking, sm.emotion, t);
    const phase = getSipPhase(sm.gimmick, sm.isSpeaking, sm.emotion, t);
    const a = getArmTargetAngles(isAbah, g, t, phase);
    sh += a.shoulderDeg;
    el += a.elbowDeg;
    hd += a.handDeg;
    speak += sm.isSpeaking ? 1 : 0;
    weights[a.pose] = (weights[a.pose] ?? 0) + 1;
    n += 1;
  }
  (Object.keys(weights) as ArmPose[]).forEach((p) => {
    weights[p] = (weights[p] ?? 0) / n;
  });
  const dominant = (Object.keys(weights) as ArmPose[]).sort(
    (a, b) => (weights[b] ?? 0) - (weights[a] ?? 0)
  )[0];
  return {
    arm: {
      shoulderDeg: sh / n,
      elbowDeg: el / n,
      handDeg: hd / n,
      pose: dominant,
      poseWeights: weights,
    },
    speakWeight: speak / n,
  };
}

/** Kedipan halus: menutup cepat, membuka sedikit lebih lambat (0.92 = hampir tertutup). */
export function blinkScaleY(tSec: number, period: number, offset: number): number {
  const dur = 0.2;
  const ph = (tSec + offset) % period;
  if (ph >= dur) return 1;
  return 1 - 0.92 * Math.sin((ph / dur) * Math.PI);
}

const OUTLINE = '#2B1D12';

const OpenHand: React.FC<{ skin: string }> = ({ skin }) => {
  // Telapak terbuka santai: jari mengarah ke +x
  const fingers = [
    { x1: 17, y1: -9, x2: 36, y2: -15 },
    { x1: 19, y1: -3, x2: 40, y2: -5 },
    { x1: 19, y1: 3, x2: 39, y2: 5 },
    { x1: 17, y1: 9, x2: 33, y2: 14 },
  ];
  return (
    <g>
      <path d="M 6 -13 L 24 -27" stroke={OUTLINE} strokeWidth={10} strokeLinecap="round" />
      {fingers.map((f, i) => (
        <line key={`o${i}`} x1={f.x1} y1={f.y1} x2={f.x2} y2={f.y2} stroke={OUTLINE} strokeWidth={10.5} strokeLinecap="round" />
      ))}
      <ellipse cx={8} cy={0} rx={16} ry={14} fill={skin} stroke={OUTLINE} strokeWidth={2.6} />
      <path d="M 6 -13 L 24 -27" stroke={skin} strokeWidth={5.6} strokeLinecap="round" />
      {fingers.map((f, i) => (
        <line key={`f${i}`} x1={f.x1} y1={f.y1} x2={f.x2} y2={f.y2} stroke={skin} strokeWidth={5.8} strokeLinecap="round" />
      ))}
      <ellipse cx={8} cy={0} rx={13.5} ry={11.5} fill={skin} />
    </g>
  );
};

const RestHand: React.FC<{ skin: string }> = ({ skin }) => (
  <g>
    <path
      d="M -6 -11 C 10 -14, 30 -8, 29 4 C 28 15, 8 18, -8 13 Z"
      fill={skin}
      stroke={OUTLINE}
      strokeWidth={2.8}
      strokeLinejoin="round"
    />
    <path d="M 18 -4 Q 24 0 18 6 M 11 -5 Q 17 0 11 7" fill="none" stroke={OUTLINE} strokeWidth={1.8} strokeLinecap="round" />
  </g>
);

const ThumbsUpHand: React.FC<{ skin: string }> = ({ skin }) => (
  <g>
    <rect x={-6} y={-9} width={28} height={25} rx={10} fill={skin} stroke={OUTLINE} strokeWidth={2.8} />
    <path
      d="M 2 -8 L 3 -25 C 4 -31, 14 -31, 14 -24 L 13 -8"
      fill={skin}
      stroke={OUTLINE}
      strokeWidth={2.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <rect x={-3} y={-8} width={14} height={6} fill={skin} />
    <path d="M 8 0 L 21 0 M 8 6 L 21 6 M 8 12 L 20 12" stroke={OUTLINE} strokeWidth={1.8} strokeLinecap="round" />
  </g>
);

export const ArticulatedArmSvg: React.FC<{
  isAbah: boolean;
  arm: ArmPoseAngles;
}> = ({ isAbah, arm }) => {
  const sx = isAbah ? -78 : 78;
  const sy = 62;
  const upperLen = 68;
  const foreLen = 72;

  const foreDeg = arm.shoulderDeg + arm.elbowDeg;
  const rad1 = (arm.shoulderDeg * Math.PI) / 180;
  const rad2 = (foreDeg * Math.PI) / 180;

  const ex = sx + upperLen * Math.cos(rad1);
  const ey = sy + upperLen * Math.sin(rad1);
  const wx = ex + foreLen * Math.cos(rad2);
  const wy = ey + foreLen * Math.sin(rad2);
  // Akhiri cap lengan 6px sebelum pergelangan agar ujung bulat tertutup manset & pangkal tangan
  const wxSleeve = ex + (foreLen - 6) * Math.cos(rad2);
  const wySleeve = ey + (foreLen - 6) * Math.sin(rad2);

  const sleeveColor = isAbah ? '#E8DCC4' : '#4C7C93';
  const cuffColor = isAbah ? '#BFA77E' : '#3B6377';
  const skinColor = isAbah ? '#E5B087' : '#ECC09C';
  const dir = isAbah ? 1 : -1;
  const mugBody = isAbah ? '#EFE4D2' : '#A65A34';

  const weights = arm.poseWeights ?? { [arm.pose]: 1 };
  const poseOpacity = (p: ArmPose) => weights[p] ?? 0;

  return (
    <g>
      {/* Lengan: outline dulu (kontinu), baru isi — tanpa garis sambungan di siku */}
      <g strokeLinecap="round" strokeLinejoin="round">
        <line x1={sx} y1={sy} x2={ex} y2={ey} stroke={OUTLINE} strokeWidth={33} />
        <line x1={ex} y1={ey} x2={wxSleeve} y2={wySleeve} stroke={OUTLINE} strokeWidth={28} />
        <line x1={sx} y1={sy} x2={ex} y2={ey} stroke={sleeveColor} strokeWidth={27} />
        <line x1={ex} y1={ey} x2={wxSleeve} y2={wySleeve} stroke={sleeveColor} strokeWidth={22} />
        <circle cx={ex} cy={ey} r={12.5} fill={sleeveColor} />
        {/* Lipatan siku halus */}
        <path
          d={`M ${ex - 6 * dir} ${ey + 4} Q ${ex} ${ey + 9} ${ex + 6 * dir} ${ey + 4}`}
          fill="none"
          stroke={OUTLINE}
          strokeWidth={1.6}
          opacity={0.35}
        />
      </g>
      {/* Bahu: tutup pangkal lengan dengan warna baju agar menyatu ke badan */}
      <circle cx={sx + dir * 5} cy={sy + 10} r={15} fill={sleeveColor} />

      {/* Manset memanjang searah lengan bawah */}
      <g transform={`translate(${wx}, ${wy}) rotate(${foreDeg})`}>
        <rect x={-15} y={-12} width={16} height={24} rx={5} fill={cuffColor} stroke={OUTLINE} strokeWidth={2.4} />
      </g>

      {/* Tangan: tiap pose crossfade sesuai bobot */}
      {poseOpacity('hold_mug') > 0.01 && (
        <g opacity={poseOpacity('hold_mug')} transform={`translate(${wx}, ${wy}) rotate(${arm.handDeg})`}>
          <g transform={`translate(${dir * 16}, -8)`}>
            <path
              d={isAbah ? 'M -18 -14 C -34 -14, -34 14, -18 14' : 'M 18 -14 C 34 -14, 34 14, 18 14'}
              fill="none"
              stroke={mugBody}
              strokeWidth={6}
              strokeLinecap="round"
            />
            <path
              d={isAbah ? 'M -18 -14 C -34 -14, -34 14, -18 14' : 'M 18 -14 C 34 -14, 34 14, 18 14'}
              fill="none"
              stroke={OUTLINE}
              strokeWidth={2.4}
              strokeLinecap="round"
            />
            <rect x={-20} y={-22} width={40} height={44} rx={6} fill={mugBody} stroke={OUTLINE} strokeWidth={2.8} />
            <ellipse cx={0} cy={-22} rx={20} ry={5} fill="#4E2A14" stroke={OUTLINE} strokeWidth={2} />
          </g>
          <rect
            x={dir > 0 ? -4 : -18}
            y={-12}
            width={22}
            height={24}
            rx={9}
            fill={skinColor}
            stroke={OUTLINE}
            strokeWidth={2.6}
          />
        </g>
      )}
      {(['explain', 'wave'] as ArmPose[]).map((p) =>
        poseOpacity(p) > 0.01 ? (
          <g
            key={p}
            opacity={poseOpacity(p)}
            transform={`translate(${wx}, ${wy}) rotate(${foreDeg + arm.handDeg}) scale(1, ${dir})`}
          >
            <OpenHand skin={skinColor} />
          </g>
        ) : null
      )}
      {poseOpacity('thumbs_up') > 0.01 && (
        <g
          opacity={poseOpacity('thumbs_up')}
          transform={`translate(${wx}, ${wy}) rotate(${foreDeg + arm.handDeg}) scale(1, ${dir})`}
        >
          <ThumbsUpHand skin={skinColor} />
        </g>
      )}
      {poseOpacity('rest') > 0.01 && (
        <g
          opacity={poseOpacity('rest')}
          transform={`translate(${wx}, ${wy}) rotate(${foreDeg}) scale(1, ${dir})`}
        >
          <RestHand skin={skinColor} />
        </g>
      )}
    </g>
  );
};

export const MouthVisemeSvg: React.FC<{
  viseme: VisemeCode;
  isAbah: boolean;
}> = ({ viseme, isAbah }) => {
  const skinStroke = '#2B1D12';
  const cavity = '#4A1919';
  const tongue = '#D96B6B';
  const teeth = '#FFFDF9';

  switch (viseme) {
    case 'A':
      return (
        <path
          d="M -14 0 Q 0 3 14 0"
          fill="none"
          stroke={skinStroke}
          strokeWidth={3}
          strokeLinecap="round"
        />
      );
    case 'B':
      return (
        <g>
          <rect
            x={-15}
            y={-5}
            width={30}
            height={10}
            rx={4}
            fill={teeth}
            stroke={skinStroke}
            strokeWidth={2.4}
          />
          <line x1={-14} y1={0} x2={14} y2={0} stroke={skinStroke} strokeWidth={1.6} />
        </g>
      );
    case 'C':
      return (
        <g>
          <path
            d="M -16 -5 Q 0 -7 16 -5 Q 14 8 0 8 Q -14 8 -16 -5 Z"
            fill={cavity}
            stroke={skinStroke}
            strokeWidth={2.4}
          />
          <path d="M -12 -4 L 12 -4 L 10 0 L -10 0 Z" fill={teeth} />
          <ellipse cx={0} cy={5} rx={8} ry={3} fill={tongue} />
        </g>
      );
    case 'D':
      return (
        <g>
          <path
            d="M -18 -6 Q 0 -9 18 -6 Q 16 15 0 15 Q -16 15 -18 -6 Z"
            fill={cavity}
            stroke={skinStroke}
            strokeWidth={2.4}
          />
          <path d="M -13 -5 L 13 -5 L 11 0 L -11 0 Z" fill={teeth} />
          <path
            d="M -10 9 Q 0 4 10 9 Q 6 14 0 14 Q -6 14 -10 9 Z"
            fill={tongue}
          />
        </g>
      );
    case 'E':
      return (
        <g>
          <ellipse
            cx={0}
            cy={2}
            rx={11}
            ry={10}
            fill={cavity}
            stroke={skinStroke}
            strokeWidth={2.4}
          />
          <ellipse cx={0} cy={7} rx={6} ry={3.5} fill={tongue} />
        </g>
      );
    case 'F':
      return (
        <g>
          <path
            d="M -14 -3 L 14 -3 L 11 3 L -11 3 Z"
            fill={teeth}
            stroke={skinStroke}
            strokeWidth={2}
          />
          <path
            d="M -13 4 Q 0 8 13 4"
            fill="none"
            stroke={skinStroke}
            strokeWidth={2.5}
            strokeLinecap="round"
          />
        </g>
      );
    case 'G':
      return (
        <g>
          <path
            d="M -15 -4 Q 0 -6 15 -4 Q 13 10 0 10 Q -13 10 -15 -4 Z"
            fill={cavity}
            stroke={skinStroke}
            strokeWidth={2.3}
          />
          <path
            d="M -8 5 Q 0 -1 8 5"
            fill="none"
            stroke={tongue}
            strokeWidth={4}
            strokeLinecap="round"
          />
        </g>
      );
    case 'H':
      return (
        <ellipse
          cx={0}
          cy={2}
          rx={7.5}
          ry={7.5}
          fill={cavity}
          stroke={skinStroke}
          strokeWidth={2.4}
        />
      );
    case 'X':
    default:
      return isAbah ? (
        <path
          d="M -12 -1 Q 0 6 12 -1"
          fill="none"
          stroke={skinStroke}
          strokeWidth={2.8}
          strokeLinecap="round"
        />
      ) : (
        <path
          d="M -15 -2 Q 0 8 15 -2"
          fill="none"
          stroke={skinStroke}
          strokeWidth={3}
          strokeLinecap="round"
        />
      );
  }
};
