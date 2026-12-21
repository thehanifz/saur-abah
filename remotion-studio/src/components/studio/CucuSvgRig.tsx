import React from 'react';
import type { CharacterSvgRigProps } from './AbahSvgRig';
import {
  ArticulatedArmSvg,
  blinkScaleY,
  getArmTargetAngles,
  getSipPhase,
  MouthVisemeSvg,
  resolveArmGimmick,
} from './articulatedArm';

function getCucuBrowPaths(emotion: string): { left: string; right: string } {
  const emo = emotion.trim().toLowerCase();
  if (emo === 'laughing') {
    return {
      left: 'M -70 -111 Q -54 -123 -38 -112',
      right: 'M -14 -112 Q 2 -123 18 -111',
    };
  }
  if (emo === 'curious') {
    return {
      left: 'M -70 -113 Q -54 -122 -38 -109',
      right: 'M -14 -105 Q 2 -110 18 -104',
    };
  }
  if (emo === 'complaining') {
    return {
      left: 'M -70 -110 Q -54 -107 -38 -101',
      right: 'M -14 -101 Q 2 -107 18 -110',
    };
  }
  return {
    left: 'M -70 -106 Q -54 -115 -38 -107',
    right: 'M -14 -107 Q 2 -115 18 -106',
  };
}

export const CucuChairRightSvg: React.FC<{ idPrefix?: string }> = ({ idPrefix = 'saung' }) => (
  <g>
    <path
      d="M 1575 760 L 1588 580 C 1592 505, 1390 495, 1370 572 L 1352 760 Z"
      fill={`url(#${idPrefix}-rattanPattern)`}
      stroke="#2B1D12"
      strokeWidth={3}
    />
    <path
      d="M 1575 765 L 1594 580 C 1598 490, 1380 480, 1360 572 L 1342 765"
      fill="none"
      stroke="#C58B47"
      strokeWidth={14}
      strokeLinecap="round"
    />
    <path
      d="M 1575 765 L 1594 580 C 1598 490, 1380 480, 1360 572 L 1342 765"
      fill="none"
      stroke="#2B1D12"
      strokeWidth={3}
      strokeLinecap="round"
    />
  </g>
);

export const CucuSvgRig: React.FC<CharacterSvgRigProps> = ({
  frame,
  fps,
  isSpeaking,
  viseme,
  emotion = 'warm',
  gimmick,
  arm: armProp,
  speakWeight,
  includeChair = true,
  idPrefix = 'saung',
}) => {
  const tSec = frame / Math.max(1, fps);
  const resolvedGimmick = resolveArmGimmick(gimmick, isSpeaking, emotion, tSec);
  const arm =
    armProp ??
    getArmTargetAngles(false, resolvedGimmick, tSec, getSipPhase(gimmick, isSpeaking, emotion, tSec));
  const sw = speakWeight ?? (isSpeaking ? 1 : 0);

  const breathY = Math.sin(tSec * 2.1 + 1.2) * 2.0;
  const emo = emotion.trim().toLowerCase();
  const emotionTilt = emo === 'curious' ? -2.4 : emo === 'complaining' ? 1.8 : 0;
  const idleNod = Math.sin(tSec * 1.5 + 0.8) * 0.7;
  const speakNod = Math.sin(tSec * 5.0) * 2.0 + Math.sin(tSec * 2.4 + 1) * 0.8 - emotionTilt;
  const headNod = idleNod * (1 - sw) + speakNod * sw;
  const eyeScaleY = blinkScaleY(tSec, 3.7, 1.9);
  const brows = getCucuBrowPaths(emotion);

  return (
    <g>
      {includeChair && <CucuChairRightSvg idPrefix={idPrefix} />}

      <g transform="translate(1455, 600)">
        <g transform={`translate(0, ${breathY.toFixed(2)})`}>
          {/* Lengan Belakang Sisi Kiri (di belakang torso) */}
          <path
            d="M -64 56 C -88 98, -96 152, -86 204 L -58 204 C -64 158, -60 112, -48 76 Z"
            fill="#3F6679"
            stroke="#2B1D12"
            strokeWidth={2.6}
            strokeLinejoin="round"
          />

          {/* Siluet Badan Proporsional: Kaos Dalam Hijau Sage */}
          <path
            d="M -84 236 L -88 108 C -82 56, -54 28, -16 24 L 30 24 C 72 28, 96 56, 98 112 L 92 236 Z"
            fill="#F1E6D0"
            stroke="#2B1D12"
            strokeWidth={3}
            strokeLinejoin="round"
          />

          {/* Kemeja Luar Warm Ochre Terbuka (Proporsional mengikuti bahu) */}
          <path
            d="M -86 236 L -90 110 C -84 56, -56 28, -20 24 L -38 236 Z"
            fill="#4C7C93"
            stroke="#2B1D12"
            strokeWidth={3}
            strokeLinejoin="round"
          />
          <path
            d="M 94 236 L 98 112 C 94 56, 70 28, 28 24 L 16 236 Z"
            fill="#4C7C93"
            stroke="#2B1D12"
            strokeWidth={3}
            strokeLinejoin="round"
          />
          <path d="M -20 24 Q 4 44 28 24" fill="none" stroke="#2B1D12" strokeWidth={2.8} />

          {/* Artikulasi Lengan Depan (FK) */}
          <ArticulatedArmSvg isAbah={false} arm={arm} />
        </g>

        {/* Sandaran Tangan Kursi Rotan Depan Kanan */}
        {includeChair && (
          <>
            <path
              d="M 134 148 C 106 134, 62 150, 50 222"
              fill="none"
              stroke="#C58B47"
              strokeWidth={13}
              strokeLinecap="round"
            />
            <path
              d="M 134 148 C 106 134, 62 150, 50 222"
              fill="none"
              stroke="#2B1D12"
              strokeWidth={3}
              strokeLinecap="round"
            />
          </>
        )}

        {/* Kepala Cucu (Pivot di Pangkal Leher) */}
        <g transform={`rotate(${headNod.toFixed(2)} -10 22)`}>
          <path
            d="M -32 -16 L 14 -16 L 18 32 C 0 42, -20 42, -36 30 Z"
            fill="#DFB08A"
            stroke="#2B1D12"
            strokeWidth={3}
          />
          <path
            d="M 52 -96 C 70 -98, 74 -62, 52 -56"
            fill="#E8B994"
            stroke="#2B1D12"
            strokeWidth={3}
            strokeLinecap="round"
          />
          <path
            d="M 56 -84 C 64 -82, 64 -68, 56 -66"
            fill="none"
            stroke="#2B1D12"
            strokeWidth={1.8}
            strokeLinecap="round"
          />

          {/* Wajah Cucu */}
          <path
            d="M -78 -126 C -74 -192, 52 -192, 52 -128 L 52 -72 C 52 -28, 22 -6, -16 -6 C -52 -6, -80 -28, -80 -70 Z"
            fill="#ECC09C"
            stroke="#2B1D12"
            strokeWidth={3}
          />

          {/* Rambut Modern + Jambul */}
          <path
            d="M -82 -124 C -94 -158, -68 -204, -14 -202 C 38 -202, 66 -166, 56 -112 L 46 -78 L 40 -124 C 16 -136, -34 -144, -68 -122 C -74 -116, -80 -116, -82 -124 Z"
            fill="#231D1A"
            stroke="#141110"
            strokeWidth={3}
            strokeLinejoin="round"
          />
          <path
            d="M -46 -182 Q -12 -190 22 -178"
            fill="none"
            stroke="#4A3E38"
            strokeWidth={2.2}
            strokeLinecap="round"
          />

          {/* Alis Cucu */}
          <g>
            <path
              d={brows.left}
              fill="none"
              stroke="#231D1A"
              strokeWidth={5}
              strokeLinecap="round"
            />
            <path
              d={brows.right}
              fill="none"
              stroke="#231D1A"
              strokeWidth={5}
              strokeLinecap="round"
            />
          </g>

          {/* Mata & Kedip */}
          <g transform={`translate(-26, -88) scale(1, ${eyeScaleY}) translate(26, 88)`}>
            <circle cx={-54} cy={-88} r={7} fill="#1F1713" />
            <circle cx={-52} cy={-90} r={2.4} fill="#FFFFFF" />
            <circle cx={2} cy={-88} r={7} fill="#1F1713" />
            <circle cx={4} cy={-90} r={2.4} fill="#FFFFFF" />
          </g>

          {/* Hidung */}
          <path
            d="M -30 -90 L -40 -64 C -42 -58, -32 -54, -22 -57"
            fill="none"
            stroke="#2B1D12"
            strokeWidth={2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Mulut Viseme */}
          <g transform="translate(-26, -34)">
            <MouthVisemeSvg viseme={viseme} isAbah={false} />
          </g>
        </g>
      </g>
    </g>
  );
};
