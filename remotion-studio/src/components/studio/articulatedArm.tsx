import React from 'react';
import type { ArmGimmick, VisemeCode } from '../../types';

export interface ArmPoseAngles {
  shoulderDeg: number;
  elbowDeg: number;
  handDeg: number;
  pose: 'rest' | 'explain' | 'hold_mug' | 'wave' | 'thumbs_up';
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

export function getArmTargetAngles(
  isAbah: boolean,
  gimmick: ArmGimmick,
  t: number
): ArmPoseAngles {
  if (isAbah) {
    switch (gimmick) {
      case 'explain':
        return {
          shoulderDeg: 76 + Math.sin(t * 5.2) * 8,
          elbowDeg: -24 + Math.cos(t * 5.2) * 14,
          handDeg: -18 + Math.sin(t * 6.5) * 12,
          pose: 'explain',
        };
      case 'sip_tea': {
        const cycle = (t * 0.42) % 1;
        const lift = Math.sin(cycle * Math.PI);
        return {
          shoulderDeg: 96 - lift * 34,
          elbowDeg: -6 - lift * 76,
          handDeg: -lift * 18,
          pose: lift > 0.25 ? 'hold_mug' : 'rest',
        };
      }
      case 'wave':
        return {
          shoulderDeg: 66 + Math.sin(t * 6.0) * 6,
          elbowDeg: -56 + Math.sin(t * 8.5) * 18,
          handDeg: -25 + Math.cos(t * 8.5) * 24,
          pose: 'wave',
        };
      case 'thumbs_up':
        return {
          shoulderDeg: 74 + Math.sin(t * 3.5) * 4,
          elbowDeg: -34 + Math.sin(t * 4.5) * 7,
          handDeg: -14 + Math.sin(t * 4.5) * 6,
          pose: 'thumbs_up',
        };
      case 'rest':
      default:
        return {
          shoulderDeg: 102 + Math.sin(t * 1.9) * 1.2,
          elbowDeg: 8 - Math.sin(t * 1.9) * 1.5,
          handDeg: 0,
          pose: 'rest',
        };
    }
  }

  switch (gimmick) {
    case 'explain':
      return {
        shoulderDeg: 104 - Math.sin(t * 5.6) * 9,
        elbowDeg: 24 - Math.cos(t * 5.6) * 15,
        handDeg: 18 - Math.sin(t * 6.8) * 12,
        pose: 'explain',
      };
    case 'sip_tea': {
      const cycle = (t * 0.42) % 1;
      const lift = Math.sin(cycle * Math.PI);
      return {
        shoulderDeg: 84 + lift * 34,
        elbowDeg: 6 + lift * 76,
        handDeg: lift * 18,
        pose: lift > 0.25 ? 'hold_mug' : 'rest',
      };
    }
    case 'wave':
      return {
        shoulderDeg: 114 - Math.sin(t * 6.2) * 6,
        elbowDeg: 56 - Math.sin(t * 8.8) * 18,
        handDeg: 25 - Math.cos(t * 8.8) * 24,
        pose: 'wave',
      };
    case 'thumbs_up':
      return {
        shoulderDeg: 106 - Math.sin(t * 3.8) * 4,
        elbowDeg: 34 - Math.sin(t * 4.8) * 7,
        handDeg: 14 - Math.sin(t * 4.8) * 6,
        pose: 'thumbs_up',
      };
    case 'rest':
    default:
      return {
        shoulderDeg: 78 - Math.sin(t * 2.1 + 1.2) * 1.2,
        elbowDeg: -8 + Math.sin(t * 2.1 + 1.2) * 1.5,
        handDeg: 0,
        pose: 'rest',
      };
  }
}

export const ArticulatedArmSvg: React.FC<{
  isAbah: boolean;
  arm: ArmPoseAngles;
}> = ({ isAbah, arm }) => {
  const sx = isAbah ? -78 : 78;
  const sy = 62;
  const upperLen = 68;
  const foreLen = 72;

  const rad1 = (arm.shoulderDeg * Math.PI) / 180;
  const rad2 = ((arm.shoulderDeg + arm.elbowDeg) * Math.PI) / 180;

  const ex = sx + upperLen * Math.cos(rad1);
  const ey = sy + upperLen * Math.sin(rad1);
  const wx = ex + foreLen * Math.cos(rad2);
  const wy = ey + foreLen * Math.sin(rad2);

  const sleeveColor = isAbah ? '#7A5032' : '#C48654';
  const cuffColor = isAbah ? '#EFE3D3' : '#3D6B52';
  const skinColor = isAbah ? '#E5B087' : '#ECC09C';
  const dir = isAbah ? 1 : -1;
  const mugBody = isAbah ? '#EFE4D2' : '#A65A34';

  return (
    <g>
      <line
        x1={sx}
        y1={sy}
        x2={ex}
        y2={ey}
        stroke="#2B1D12"
        strokeWidth={32}
        strokeLinecap="round"
      />
      <line
        x1={sx}
        y1={sy}
        x2={ex}
        y2={ey}
        stroke={sleeveColor}
        strokeWidth={25}
        strokeLinecap="round"
      />
      <line
        x1={ex}
        y1={ey}
        x2={wx}
        y2={wy}
        stroke="#2B1D12"
        strokeWidth={28}
        strokeLinecap="round"
      />
      <line
        x1={ex}
        y1={ey}
        x2={wx}
        y2={wy}
        stroke={sleeveColor}
        strokeWidth={21}
        strokeLinecap="round"
      />
      <circle
        cx={wx}
        cy={wy}
        r={11.5}
        fill={cuffColor}
        stroke="#2B1D12"
        strokeWidth={2.5}
      />

      <g transform={`translate(${wx}, ${wy}) rotate(${arm.handDeg})`}>
        {arm.pose === 'hold_mug' && (
          <>
            <g transform={`translate(${dir * 16}, -8)`}>
              <path
                d={
                  isAbah
                    ? 'M -18 -14 C -34 -14, -34 14, -18 14'
                    : 'M 18 -14 C 34 -14, 34 14, 18 14'
                }
                fill="none"
                stroke={mugBody}
                strokeWidth={6}
                strokeLinecap="round"
              />
              <path
                d={
                  isAbah
                    ? 'M -18 -14 C -34 -14, -34 14, -18 14'
                    : 'M 18 -14 C 34 -14, 34 14, 18 14'
                }
                fill="none"
                stroke="#2B1D12"
                strokeWidth={2.4}
                strokeLinecap="round"
              />
              <rect
                x={-20}
                y={-22}
                width={40}
                height={44}
                rx={6}
                fill={mugBody}
                stroke="#2B1D12"
                strokeWidth={2.8}
              />
              <ellipse
                cx={0}
                cy={-22}
                rx={20}
                ry={5}
                fill="#4E2A14"
                stroke="#2B1D12"
                strokeWidth={2}
              />
            </g>
            <rect
              x={dir > 0 ? -4 : -18}
              y={-12}
              width={22}
              height={24}
              rx={9}
              fill={skinColor}
              stroke="#2B1D12"
              strokeWidth={2.6}
            />
          </>
        )}

        {(arm.pose === 'explain' || arm.pose === 'wave') && (
          <g transform={`scale(${dir}, 1)`}>
            <path
              d="M -6 -10 C 8 -18, 26 -14, 30 -6 C 32 -2, 24 2, 16 1 L 26 6 C 28 10, 22 14, 12 11 L 20 15 C 21 19, 15 21, 4 17 C -6 14, -10 4, -6 -10 Z"
              fill={skinColor}
              stroke="#2B1D12"
              strokeWidth={2.6}
              strokeLinejoin="round"
            />
            <path
              d="M 10 -11 L 32 -20 C 36 -21, 38 -15, 33 -12 L 15 -4"
              fill={skinColor}
              stroke="#2B1D12"
              strokeWidth={2.6}
              strokeLinecap="round"
            />
          </g>
        )}

        {arm.pose === 'thumbs_up' && (
          <g transform={`scale(${dir}, 1)`}>
            <rect
              x={-8}
              y={-8}
              width={26}
              height={24}
              rx={9}
              fill={skinColor}
              stroke="#2B1D12"
              strokeWidth={2.6}
            />
            <path
              d="M 2 -8 L 4 -24 C 5 -29, 13 -29, 13 -23 L 12 -8"
              fill={skinColor}
              stroke="#2B1D12"
              strokeWidth={2.6}
              strokeLinecap="round"
            />
            <line x1={6} y1={-1} x2={17} y2={-1} stroke="#2B1D12" strokeWidth={2} />
            <line x1={6} y1={6} x2={17} y2={6} stroke="#2B1D12" strokeWidth={2} />
          </g>
        )}

        {arm.pose === 'rest' && (
          <g transform={`scale(${dir}, 1)`}>
            <path
              d="M -8 -10 C 12 -12, 32 -6, 30 7 C 28 17, 6 19, -10 14 Z"
              fill={skinColor}
              stroke="#2B1D12"
              strokeWidth={2.8}
              strokeLinejoin="round"
            />
          </g>
        )}
      </g>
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
