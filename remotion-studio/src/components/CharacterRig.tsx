import React from 'react';
import { interpolate } from 'remotion';
import type { SpeakerId, VisemeCode } from '../types';

interface CharacterRigProps {
  speaker: SpeakerId;
  viseme: VisemeCode;
  frame: number;
  fps: number;
  isSpeaking: boolean;
  emotion?: string;
  scale?: number;
  seated?: boolean;
  facing?: 'left' | 'right';
}

const MouthShape: React.FC<{ viseme: VisemeCode; lipColor: string }> = ({
  viseme,
  lipColor,
}) => {
  switch (viseme) {
    case 'A': // Closed lips (P, B, M)
    case 'X': // Idle / rest
      return (
        <path
          d="M -22 0 Q 0 5 22 0"
          stroke={lipColor}
          strokeWidth={5}
          strokeLinecap="round"
          fill="none"
        />
      );
    case 'B': // Slightly open / clenched teeth (K, S, T)
      return (
        <g>
          <rect x={-20} y={-5} width={40} height={11} rx={5} fill="#3d1414" />
          <rect x={-17} y={-4} width={34} height={4} rx={2} fill="#f8f5ef" />
          <rect x={-16} y={2} width={32} height={3} rx={1.5} fill="#efe9dc" />
        </g>
      );
    case 'C': // Open mid (E, AE)
      return (
        <g>
          <path
            d="M -22 -4 Q 0 -8 22 -4 Q 20 14 0 16 Q -20 14 -22 -4 Z"
            fill="#4d1818"
            stroke={lipColor}
            strokeWidth={3}
          />
          <path d="M -16 -3 Q 0 -5 16 -3 L 14 2 Q 0 1 -14 2 Z" fill="#faf6ee" />
          <ellipse cx={0} cy={11} rx={11} ry={4} fill="#c45c5c" />
        </g>
      );
    case 'D': // Wide open (AA)
      return (
        <g>
          <path
            d="M -21 -6 Q 0 -10 21 -6 Q 22 22 0 24 Q -22 22 -21 -6 Z"
            fill="#421212"
            stroke={lipColor}
            strokeWidth={3}
          />
          <path d="M -15 -5 Q 0 -7 15 -5 L 13 1 Q 0 0 -13 1 Z" fill="#faf6ee" />
          <ellipse cx={0} cy={16} rx={12} ry={5} fill="#c96060" />
        </g>
      );
    case 'E': // Rounded mid (AO, ER)
      return (
        <g>
          <ellipse
            cx={0}
            cy={4}
            rx={14}
            ry={11}
            fill="#491616"
            stroke={lipColor}
            strokeWidth={3.5}
          />
          <ellipse cx={0} cy={10} rx={8} ry={3.5} fill="#c45c5c" />
        </g>
      );
    case 'F': // Puckered (UW, OW, W)
      return (
        <ellipse
          cx={0}
          cy={3}
          rx={9}
          ry={8}
          fill="#491616"
          stroke={lipColor}
          strokeWidth={4}
        />
      );
    case 'G': // Upper teeth on lower lip (F, V)
      return (
        <g>
          <path
            d="M -20 -2 Q 0 -4 20 -2 Q 16 8 0 9 Q -16 8 -20 -2 Z"
            fill="#4d1818"
            stroke={lipColor}
            strokeWidth={3}
          />
          <rect x={-14} y={-2} width={28} height={5} rx={2} fill="#faf6ee" />
        </g>
      );
    case 'H': // Tongue up / L
      return (
        <g>
          <path
            d="M -20 -4 Q 0 -7 20 -4 Q 18 14 0 15 Q -18 14 -20 -4 Z"
            fill="#491616"
            stroke={lipColor}
            strokeWidth={3}
          />
          <path d="M -12 9 Q 0 -1 12 9 Z" fill="#d97272" />
        </g>
      );
  }
};

export const CharacterRig: React.FC<CharacterRigProps> = ({
  speaker,
  viseme,
  frame,
  fps,
  isSpeaking,
  scale = 1,
  seated = false,
  facing,
}) => {
  const isAbah = speaker === 'abah';
  // 3/4 turn toward the other chair: Abah faces right, Cucu faces left
  const dir = facing === 'right' ? 1 : facing === 'left' ? -1 : 0;

  // Deterministic procedural auto-blink: 4 frames closed every 105f (Abah) & 90f (Cucu)
  const blinkCycle = isAbah ? 105 : 90;
  const offset = isAbah ? 0 : 45;
  const cyclePos = (frame + offset) % blinkCycle;
  const eyeScaleY =
    cyclePos < 4
      ? interpolate(cyclePos, [0, 1, 2, 3], [0.15, 0.05, 0.05, 0.45])
      : 1;

  // Procedural breathing when listening & neck-pivot nod when speaking
  const breatheY = isSpeaking ? 0 : Math.sin(frame * 0.12) * 2.5;
  const speakNod = isSpeaking ? Math.sin(frame * 0.42) * 1.2 : 0;
  const headRotate = isSpeaking ? Math.sin(frame * 0.42) * 2.0 : 0;
  // Hand gestures while speaking: near hand rises/falls, far hand counter-phase
  // Gestures come in bursts while speaking, then hands rest on the lap
  const burstPhase = frame % 115;
  const gestureEnv = !isSpeaking ? 0
    : burstPhase < 42 ? Math.sin((burstPhase / 42) * Math.PI)
    : 0;
  const gesture = Math.sin(frame * 0.32) * gestureEnv;
  const gestureFar = Math.sin(frame * 0.32 + Math.PI) * gestureEnv;
  // Whole arm gestures from the shoulder, elbow bends along
  const rot = (pt: {x: number; y: number}, c: {x: number; y: number}, a: number) => ({
    x: c.x + (pt.x - c.x) * Math.cos(a) - (pt.y - c.y) * Math.sin(a),
    y: c.y + (pt.x - c.x) * Math.sin(a) + (pt.y - c.y) * Math.cos(a),
  });
  const shoulderNear = {x: -dir * 72, y: 126};
  const elbowNear = rot({x: -dir * 82, y: 222}, shoulderNear, -Math.abs(gesture) * 0.45 * dir);
  const handNear = rot(
    rot({x: dir * 48, y: 254}, {x: -dir * 82, y: 222}, -Math.abs(gesture) * 0.55 * dir),
    shoulderNear, -Math.abs(gesture) * 0.45 * dir);
  const shoulderFar = {x: dir * 64, y: 126};
  const elbowFar = rot({x: dir * 82, y: 214}, shoulderFar, -Math.abs(gestureFar) * 0.4 * dir);
  const handFar = rot(
    rot({x: dir * 118, y: 244}, {x: dir * 82, y: 214}, -Math.abs(gestureFar) * 0.45 * dir),
    shoulderFar, -Math.abs(gestureFar) * 0.4 * dir);

  // Colors
  const skin = isAbah ? '#eab994' : '#f1c7a4';
  const skinShadow = isAbah ? '#d8a27b' : '#dfae88';
  const shirt = isAbah ? '#8b4a2b' : '#355e53';
  const shirtShadow = isAbah ? '#6f381f' : '#26463d';
  const collar = isAbah ? '#b56e45' : '#4a7a6d';
  const lipColor = isAbah ? '#7d4537' : '#8a4c42';

  return (
    <g transform={`scale(${scale}) translate(0, ${breatheY}) rotate(${dir * 2.5}, 0, 320) skewX(${-dir * 4}) scale(${dir === 0 ? 1 : 0.95}, 1)`}>
      {seated && dir !== 0 ? (
        <g>
          {/* Proper seated figure, 3/4 toward the other chair */}
          {/* Far arm rendered BEHIND torso with solid shadow color (no chest overlap) */}
          <path d={`M ${shoulderFar.x} ${shoulderFar.y} Q ${elbowFar.x + dir * 8} ${(shoulderFar.y + elbowFar.y) / 2}, ${elbowFar.x} ${elbowFar.y}`} stroke={shirtShadow} strokeWidth={34} strokeLinecap="round" fill="none" />
          <path d={`M ${elbowFar.x} ${elbowFar.y} L ${handFar.x} ${handFar.y}`} stroke={shirtShadow} strokeWidth={30} strokeLinecap="round" fill="none" />
          <circle cx={handFar.x} cy={handFar.y} r={16} fill={skinShadow} />

          {/* Far leg tucked cleanly inside chair seat */}
          <path d={`M ${-dir * 28} 252 Q ${dir * 45} 254, ${dir * 78} 266 L ${dir * 76} 388`} stroke={isAbah ? '#463020' : '#1b312a'} strokeWidth={40} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <ellipse cx={dir * 94} cy={396} rx={28} ry={11} fill={skinShadow} />

          {/* Near leg cleanly contoured without wide trapezoid overhang */}
          <path d={`M ${-dir * 42} 254 Q ${dir * 38} 258, ${dir * 92} 270 L ${dir * 90} 394`} stroke={isAbah ? '#5a3d28' : '#23423a'} strokeWidth={44} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <ellipse cx={dir * 110} cy={402} rx={32} ry={12} fill={skin} />

          {/* Torso leaning toward facing direction with curved hem */}
          <path
            d={`M ${-dir * 108} 260 C ${-dir * 120} 176, ${-dir * 102} 114, ${-dir * 54} 92 C ${-dir * 14} 76, ${dir * 52} 78, ${dir * 82} 102 C ${dir * 108} 142, ${dir * 104} 206, ${dir * 82} 260 Q ${dir * 0} 276, ${-dir * 108} 260 Z`}
            fill={shirt}
          />

          {/* Near arm anchored on outer shoulder edge (zero chest bump) */}
          <path d={`M ${shoulderNear.x} ${shoulderNear.y} Q ${elbowNear.x - dir * 10} ${(shoulderNear.y + elbowNear.y) / 2}, ${elbowNear.x} ${elbowNear.y}`} stroke={shirt} strokeWidth={38} strokeLinecap="round" fill="none" />
          <path d={`M ${elbowNear.x} ${elbowNear.y} L ${handNear.x} ${handNear.y}`} stroke={shirt} strokeWidth={34} strokeLinecap="round" fill="none" />
          <circle cx={handNear.x} cy={handNear.y} r={18} fill={skin} />
        </g>
      ) : (
        <path
          d="M -145 240 C -145 125, -95 95, 0 95 C 95 95, 145 125, 145 240 Z"
          fill={shirt}
        />
      )}
      {/* Shirt collar / placket */}
      <path d={`M ${dir * 14 - 34} 94 L ${dir * 14} 140 L ${dir * 14 + 34} 94 Z`} fill={collar} />
      {isAbah ? (
        <path
          d="M -18 142 L -18 240 M 18 142 L 18 240"
          stroke="#6b341b"
          strokeWidth={3}
          opacity={0.5}
        />
      ) : (
        <path
          d="M -42 98 Q 0 124 42 98"
          stroke="#e8dfd1"
          strokeWidth={5}
          fill="none"
          opacity={0.7}
        />
      )}

      {/* Neck */}
      <rect x={-26} y={54} width={52} height={54} rx={20} fill={skinShadow} />

      {/* Head group with neck-pivot rotation (50% 85% equivalent around y=70) */}
      <g transform={`translate(${dir * 14}, ${speakNod}) rotate(${headRotate + dir * 3}, 0, 70)`}>
        {/* Ears */}
        <ellipse cx={dir === 1 ? -74 : -82} cy={-10} rx={dir === 1 ? 9 : 14} ry={22} fill={skinShadow} />
        <ellipse cx={dir === -1 ? 74 : 82} cy={-10} rx={dir === -1 ? 9 : 14} ry={22} fill={skinShadow} />

        {/* Head shape */}
        <rect x={-78} y={-105} width={156} height={175} rx={72} fill={skin} />

        {isAbah ? (
          /* Abah: Hair sides + warm peci / kopiah */
          <g>
            <path
              d="M -78 -35 C -82 -70, -64 -92, -45 -96 L -45 -45 Z"
              fill="#c9ccd1"
            />
            <path
              d="M 78 -35 C 82 -70, 64 -92, 45 -96 L 45 -45 Z"
              fill="#c9ccd1"
            />
            {/* Peci / Kopiah */}
            <path
              d="M -76 -58 C -72 -118, -45 -134, 0 -134 C 45 -134, 72 -118, 76 -58 Z"
              fill="#2f2521"
            />
            <path
              d="M -76 -58 Q 0 -48 76 -58"
              stroke="#c99b52"
              strokeWidth={4}
              fill="none"
            />
          </g>
        ) : (
          /* Cucu: Modern warm hair */
          <path
            d="M -80 -38 C -84 -102, -45 -128, 8 -124 C 58 -121, 86 -90, 80 -36 C 64 -68, 28 -78, -8 -74 C -42 -70, -68 -58, -80 -38 Z"
            fill="#2b2625"
          />
        )}

        <g transform={`translate(${dir * 10}, 0)`}>
        {/* Eyebrows */}
        <path
          d={isAbah ? 'M -48 -38 Q -30 -46 -12 -39' : 'M -46 -36 Q -28 -43 -12 -36'}
          stroke={isAbah ? '#d8dade' : '#2b2625'}
          strokeWidth={isAbah ? 7 : 6}
          strokeLinecap="round"
          fill="none"
        />
        <path
          d={isAbah ? 'M 12 -39 Q 30 -46 48 -38' : 'M 12 -36 Q 28 -43 46 -36'}
          stroke={isAbah ? '#d8dade' : '#2b2625'}
          strokeWidth={isAbah ? 7 : 6}
          strokeLinecap="round"
          fill="none"
        />

        {/* Eyes with procedural blink */}
        <g transform={`translate(-28, -16) scale(1, ${eyeScaleY})`}>
          <ellipse cx={0} cy={0} rx={11} ry={13} fill="#ffffff" />
          <circle cx={isAbah ? 2 : -2} cy={0} r={6} fill="#261f1d" />
          <circle cx={isAbah ? 4 : 0} cy={-2} r={2} fill="#ffffff" />
        </g>
        <g transform={`translate(28, -16) scale(1, ${eyeScaleY})`}>
          <ellipse cx={0} cy={0} rx={11} ry={13} fill="#ffffff" />
          <circle cx={isAbah ? 2 : -2} cy={0} r={6} fill="#261f1d" />
          <circle cx={isAbah ? 4 : 0} cy={-2} r={2} fill="#ffffff" />
        </g>

        {/* Abah's round glasses */}
        {isAbah && (
          <g stroke="#5c4738" strokeWidth={3.5} fill="none">
            <circle cx={-28} cy={-16} r={20} />
            <circle cx={28} cy={-16} r={20} />
            <path d="M -8 -16 Q 0 -20 8 -16" />
          </g>
        )}

        {/* Nose */}
        <path
          d="M 0 -10 Q 8 10 -2 16"
          stroke={skinShadow}
          strokeWidth={4}
          strokeLinecap="round"
          fill="none"
        />

        {/* Abah's warm mustache */}
        {isAbah && (
          <path
            d="M -32 24 Q -15 14 0 21 Q 15 14 32 24 Q 16 32 0 27 Q -16 32 -32 24 Z"
            fill="#d9dce0"
          />
        )}

        {/* Mouth driven by Rhubarb Viseme A-H / X */}
        <g transform={`translate(0, ${isAbah ? 40 : 36})`}>
          <MouthShape viseme={viseme} lipColor={lipColor} />
        </g>
        </g>
      </g>
    </g>
  );
};
