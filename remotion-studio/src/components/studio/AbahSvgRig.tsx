import React from 'react';
import type { ArmGimmick, VisemeCode } from '../../types';
import {
  ArticulatedArmSvg,
  blinkScaleY,
  getArmTargetAngles,
  getSipPhase,
  MouthVisemeSvg,
  resolveArmGimmick,
  type ArmPoseAngles,
} from './articulatedArm';

export interface CharacterSvgRigProps {
  frame: number;
  fps: number;
  isSpeaking: boolean;
  viseme: VisemeCode;
  emotion?: string;
  gimmick?: ArmGimmick;
  /** Pose lengan hasil blending (dari SaungStudioSvg). Jika kosong dihitung langsung (tanpa blending). */
  arm?: ArmPoseAngles;
  /** 0..1 seberapa "sedang bicara" (blending angguk kepala). */
  speakWeight?: number;
  includeChair?: boolean;
  idPrefix?: string;
}

function getAbahBrowPaths(emotion: string): { left: string; right: string } {
  const emo = emotion.trim().toLowerCase();
  if (emo === 'laughing') {
    return {
      left: 'M -16 -113 Q 2 -124 18 -113',
      right: 'M 42 -113 Q 58 -124 74 -112',
    };
  }
  if (emo === 'curious') {
    return {
      left: 'M -16 -114 Q 2 -122 18 -110',
      right: 'M 42 -106 Q 58 -111 74 -105',
    };
  }
  if (emo === 'complaining') {
    return {
      left: 'M -16 -111 Q 2 -108 18 -102',
      right: 'M 42 -102 Q 58 -108 74 -111',
    };
  }
  return {
    left: 'M -16 -108 Q 2 -116 18 -108',
    right: 'M 42 -108 Q 58 -116 74 -107',
  };
}

export const AbahChairLeftSvg: React.FC<{ idPrefix?: string }> = ({ idPrefix = 'saung' }) => (
  <g>
    <path
      d="M 345 760 L 332 580 C 328 505, 530 495, 550 572 L 568 760 Z"
      fill={`url(#${idPrefix}-rattanPattern)`}
      stroke="#2B1D12"
      strokeWidth={3}
    />
    <path
      d="M 345 765 L 326 580 C 322 490, 540 480, 560 572 L 578 765"
      fill="none"
      stroke="#C58B47"
      strokeWidth={14}
      strokeLinecap="round"
    />
    <path
      d="M 345 765 L 326 580 C 322 490, 540 480, 560 572 L 578 765"
      fill="none"
      stroke="#2B1D12"
      strokeWidth={3}
      strokeLinecap="round"
    />
  </g>
);

export const AbahSvgRig: React.FC<CharacterSvgRigProps> = ({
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
    getArmTargetAngles(true, resolvedGimmick, tSec, getSipPhase(gimmick, isSpeaking, emotion, tSec));
  const sw = speakWeight ?? (isSpeaking ? 1 : 0);

  const breathY = Math.sin(tSec * 1.9) * 2.0;
  const emo = emotion.trim().toLowerCase();
  const emotionTilt = emo === 'curious' ? -2.4 : emo === 'complaining' ? 1.8 : 0;
  const idleNod = Math.sin(tSec * 1.3) * 0.7;
  const speakNod = Math.sin(tSec * 4.6) * 1.8 + Math.sin(tSec * 2.1) * 0.8 + emotionTilt;
  const headNod = idleNod * (1 - sw) + speakNod * sw;
  const eyeScaleY = blinkScaleY(tSec, 4.1, 0);
  const brows = getAbahBrowPaths(emotion);

  return (
    <g>
      {includeChair && <AbahChairLeftSvg idPrefix={idPrefix} />}

      <g transform="translate(465, 595)">
        <g transform={`translate(0, ${breathY.toFixed(2)})`}>
          {/* Lengan Belakang Sisi Kanan (di belakang torso) */}
          <path
            d="M 68 58 C 94 98, 102 152, 92 204 L 64 204 C 70 158, 66 112, 54 78 Z"
            fill="#CDBFA5"
            stroke="#2B1D12"
            strokeWidth={2.6}
            strokeLinejoin="round"
          />

          {/* Siluet Badan Proporsional: Baju Pangsi / Koko Cokelat Tanah */}
          <path
            d="M -92 238 L -98 112 C -98 58, -66 32, -20 26 L 34 26 C 68 34, 86 64, 92 114 L 88 238 Z"
            fill="#E8DCC4"
            stroke="#2B1D12"
            strokeWidth={3}
            strokeLinejoin="round"
          />
          {/* Lipatan bahu kiri halus */}
          <path
            d="M -78 44 Q -62 60 -58 84"
            fill="none"
            stroke="#B9A98A"
            strokeWidth={2.2}
            strokeLinecap="round"
          />

          {/* Kerah Baju Koko & Kancing */}
          <path
            d="M -16 26 L 26 82 L 46 30"
            fill="#9C7B52"
            stroke="#2B1D12"
            strokeWidth={2.5}
            strokeLinejoin="round"
          />
          <path d="M 26 82 L 30 222" stroke="#2B1D12" strokeWidth={2.4} />
          <circle cx={23} cy={108} r={3.1} fill="#2B1D12" />
          <circle cx={24} cy={140} r={3.1} fill="#2B1D12" />
          <circle cx={26} cy={172} r={3.1} fill="#2B1D12" />

          {/* Artikulasi Lengan Depan (FK) */}
          <ArticulatedArmSvg isAbah arm={arm} />
        </g>

        {/* Sandaran Tangan Kursi Rotan Depan Kiri */}
        {includeChair && (
          <>
            <path
              d="M -134 152 C -106 138, -62 154, -50 225"
              fill="none"
              stroke="#C58B47"
              strokeWidth={13}
              strokeLinecap="round"
            />
            <path
              d="M -134 152 C -106 138, -62 154, -50 225"
              fill="none"
              stroke="#2B1D12"
              strokeWidth={3}
              strokeLinecap="round"
            />
          </>
        )}

        {/* Kepala Abah (Pivot di Pangkal Leher) */}
        <g transform={`rotate(${headNod.toFixed(2)} 12 24)`}>
          <path
            d="M -14 -16 L 34 -16 L 38 34 C 20 44, -2 44, -18 32 Z"
            fill="#D69C72"
            stroke="#2B1D12"
            strokeWidth={3}
          />
          <path
            d="M -56 -96 C -74 -98, -78 -62, -56 -56"
            fill="#DFA57B"
            stroke="#2B1D12"
            strokeWidth={3}
            strokeLinecap="round"
          />
          <path
            d="M -60 -84 C -68 -82, -68 -68, -60 -66"
            fill="none"
            stroke="#2B1D12"
            strokeWidth={1.8}
            strokeLinecap="round"
          />

          {/* Wajah Abah */}
          <path
            d="M -54 -132 C -54 -195, 76 -195, 82 -128 L 84 -68 C 84 -24, 52 -4, 18 -4 C -22 -4, -54 -28, -54 -72 Z"
            fill="#E5B087"
            stroke="#2B1D12"
            strokeWidth={3}
          />
          {/* Rambut Putih Samping */}
          <path
            d="M -56 -128 C -64 -108, -62 -86, -54 -74 L -46 -116 Z"
            fill="#EDE6DC"
            stroke="#2B1D12"
            strokeWidth={2.4}
          />

          {/* Iket Sunda / Makutawangsa */}
          <g>
            {/* Simpul / Ekor Iket Belakang Kiri */}
            <path
              d="M -56 -144 L -82 -154 L -70 -128 L -54 -124 Z"
              fill="#2B231F"
              stroke="#141110"
              strokeWidth={2.6}
              strokeLinejoin="round"
            />
            <path
              d="M -56 -134 L -76 -122 L -60 -114 L -52 -122 Z"
              fill="#3A2F29"
              stroke="#141110"
              strokeWidth={2.4}
              strokeLinejoin="round"
            />
            {/* Mahkota Lipatan Iket Makutawangsa */}
            <path
              d="M -58 -134 C -62 -178, -28 -204, 14 -206 C 56 -204, 82 -176, 84 -132 C 56 -144, -20 -144, -58 -134 Z"
              fill="#26201D"
              stroke="#141110"
              strokeWidth={3}
              strokeLinejoin="round"
            />
            {/* Puncak Lipatan Silang Tengah Makutawangsa */}
            <path
              d="M -20 -196 L 14 -168 L 48 -195"
              fill="none"
              stroke="#52463E"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M -42 -166 Q 14 -180 72 -164"
              fill="none"
              stroke="#463B34"
              strokeWidth={2}
              strokeLinecap="round"
            />
            {/* Wangkis / Lipatan Iket Dahi Depan */}
            <path
              d="M -60 -138 Q 14 -154 85 -134 L 83 -118 Q 14 -136 -58 -120 Z"
              fill="#3B302A"
              stroke="#141110"
              strokeWidth={2.8}
              strokeLinejoin="round"
            />
            {/* Lis Batik Emas Tipis di Pinggir Wangkis */}
            <path
              d="M -56 -125 Q 14 -141 81 -123"
              fill="none"
              stroke="#C99B52"
              strokeWidth={2.2}
              strokeDasharray="6 4"
            />
          </g>

          {/* Kerutan Halus */}
          <path
            d="M -10 -116 Q 16 -120 42 -115"
            fill="none"
            stroke="#B67C54"
            strokeWidth={1.8}
            strokeLinecap="round"
          />
          <path
            d="M -28 -52 Q -20 -42 -14 -32"
            fill="none"
            stroke="#B67C54"
            strokeWidth={1.8}
            strokeLinecap="round"
          />

          {/* Alis Putih Tebal */}
          <g>
            <path
              d={brows.left}
              fill="none"
              stroke="#F4EFE8"
              strokeWidth={5.5}
              strokeLinecap="round"
            />
            <path
              d={brows.right}
              fill="none"
              stroke="#F4EFE8"
              strokeWidth={5.5}
              strokeLinecap="round"
            />
          </g>

          {/* Mata & Kedip */}
          <g transform={`translate(28, -88) scale(1, ${eyeScaleY}) translate(-28, 88)`}>
            <circle cx={2} cy={-88} r={6.5} fill="#231812" />
            <circle cx={4} cy={-90} r={2.2} fill="#FFFFFF" />
            <circle cx={56} cy={-88} r={6.5} fill="#231812" />
            <circle cx={58} cy={-90} r={2.2} fill="#FFFFFF" />
          </g>

          {/* Hidung */}
          <path
            d="M 32 -90 L 42 -64 C 44 -58, 34 -54, 24 -57"
            fill="none"
            stroke="#2B1D12"
            strokeWidth={2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Kacamata Bundar + Kilau Lensa */}
          <g>
            <circle cx={2} cy={-88} r={21} fill="#FFFDF9" fillOpacity={0.18} stroke="#2B1D12" strokeWidth={3} />
            <line x1={-8} y1={-98} x2={2} y2={-80} stroke="#FFFFFF" strokeWidth={2.2} opacity={0.45} strokeLinecap="round" />
            <circle cx={56} cy={-88} r={21} fill="#FFFDF9" fillOpacity={0.18} stroke="#2B1D12" strokeWidth={3} />
            <line x1={46} y1={-98} x2={56} y2={-80} stroke="#FFFFFF" strokeWidth={2.2} opacity={0.45} strokeLinecap="round" />
            <path d="M 23 -90 Q 29 -94 35 -90" fill="none" stroke="#2B1D12" strokeWidth={2.8} />
            <line x1={-54} y1={-92} x2={-19} y2={-88} stroke="#2B1D12" strokeWidth={2.8} />
          </g>

          {/* Mulut Viseme */}
          <g transform="translate(28, -32)">
            <MouthVisemeSvg viseme={viseme} isAbah />
          </g>

          {/* Kumis Putih */}
          <path
            d="M -4 -42 Q 28 -55 60 -41 Q 46 -32 28 -38 Q 10 -32 -4 -42 Z"
            fill="#F5EFE6"
            stroke="#2B1D12"
            strokeWidth={2.2}
            strokeLinejoin="round"
          />
        </g>
      </g>
    </g>
  );
};
