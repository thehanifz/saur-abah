import React from 'react';
import { interpolate } from 'remotion';
import type { ThemePalette } from '../../theme';
import type { BeatCallout } from '../../types';
import { snappySpring, STAGGER_STEP_FRAMES } from '../motion/motionPrimitives';

interface LeaderCalloutDiagramProps {
  callouts: BeatCallout[];
  beatFrame: number;
  beatStartSec: number;
  currentSec: number;
  fps: number;
  palette: ThemePalette;
  isVertical: boolean;
  width: number;
  height: number;
  centerContent: React.ReactNode;
}

/**
 * Blueprint-style editorial assembly: places main object cleanly without a rigid box
 * and draws animated SVG elbow leader lines out to labeled pills.
 */
export const LeaderCalloutDiagram: React.FC<LeaderCalloutDiagramProps> = ({
  callouts,
  beatFrame,
  beatStartSec,
  currentSec,
  fps,
  palette,
  isVertical,
  width,
  height,
  centerContent,
}) => {
  const cx = width * 0.5;
  const cy = isVertical ? height * 0.46 : height * 0.54;

  const fallbackCallouts: BeatCallout[] =
    callouts.length > 0
      ? callouts
      : [
          { label: 'Komponen Utama', anchor_x: cx - 70, anchor_y: cy - 30, side: 'left' },
          { label: 'Detail Struktur', anchor_x: cx + 70, anchor_y: cy + 35, side: 'right' },
        ];

  const resolvePoints = (c: BeatCallout, idx: number) => {
    const side = c.side ?? (idx % 2 === 0 ? 'left' : 'right');
    let ax: number;
    let ay: number;
    if (isVertical) {
      // Normalize landscape-authored coordinates (1920x1080) cleanly around vertical center
      const rawX = c.anchor_x > 1 ? cx + (c.anchor_x - 960) * 0.9 : cx + (side === 'left' ? -75 : 75);
      const rawY = c.anchor_y > 1 ? cy + (c.anchor_y - 540) * 1.54 : cy + (idx - 1) * 55;
      ax = Math.max(250, Math.min(width - 250, rawX));
      ay = Math.max(330, Math.min(height - 420, rawY));
    } else {
      ax = c.anchor_x > 1 && c.anchor_x < width ? c.anchor_x : cx + (side === 'left' ? -75 : 75);
      ay = c.anchor_y > 1 && c.anchor_y < height ? c.anchor_y : cy + (idx - 1) * 55;
    }
    if (isVertical) {
      // Label di atas/bawah objek agar gambar bisa memenuhi lebar layar 9:16
      const above = idx % 2 === 0;
      const row = Math.floor(idx / 2) * 110;
      const pillX = side === 'left' ? 300 : width - 300;
      const pillY = above ? cy - 430 - row : cy + 430 + row;
      return { side, ax, ay, elbowX: pillX, endX: pillX, endY: pillY };
    }
    const elbowX = side === 'left' ? ax - (isVertical ? 48 : 110) : ax + (isVertical ? 48 : 110);
    const endX = Math.max(
      isVertical ? 230 : 290,
      Math.min(
        width - (isVertical ? 230 : 290),
        side === 'left' ? elbowX - (isVertical ? 56 : 140) : elbowX + (isVertical ? 56 : 140)
      )
    );
    const endY = Math.max(320, Math.min(height - (isVertical ? 400 : 190), ay + (idx % 2 === 0 ? -36 : 36)));
    return { side, ax, ay, elbowX, endX, endY };
  };

  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      {/* Center visual object */}
      <div
        style={{
          position: 'absolute',
          left: cx,
          top: cy,
          transform: 'translate(-50%, -50%)',
          width: isVertical ? 680 : 400,
          height: isVertical ? 680 : 400,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {centerContent}
      </div>

      {/* Animated SVG leader lines */}
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
      >
        {fallbackCallouts.slice(0, 4).map((c, idx) => {
          const delayFrames =
            typeof c.appear_at_sec === 'number'
              ? Math.max(0, Math.round((c.appear_at_sec - beatStartSec) * fps))
              : idx * STAGGER_STEP_FRAMES + 4;
          const prog = snappySpring(beatFrame, fps, delayFrames);
          const { ax, ay, elbowX, endX, endY } = resolvePoints(c, idx);
          const pathLen = isVertical ? 1100 : 420;
          const dashOffset = pathLen * (1 - prog);

          return (
            <g key={idx} opacity={prog}>
              <circle cx={ax} cy={ay} r={isVertical ? 11 : 6} fill={palette.accent} />
              <polyline
                points={`${ax},${ay} ${elbowX},${endY} ${endX},${endY}`}
                fill="none"
                stroke={palette.accent}
                strokeWidth={isVertical ? 6 : 3.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={pathLen}
                strokeDashoffset={dashOffset}
              />
            </g>
          );
        })}
      </svg>

      {/* Callout pills */}
      {fallbackCallouts.slice(0, 4).map((c, idx) => {
        const delayFrames =
          typeof c.appear_at_sec === 'number'
            ? Math.max(0, Math.round((c.appear_at_sec - beatStartSec) * fps))
            : idx * STAGGER_STEP_FRAMES + 4;
        const prog = snappySpring(beatFrame, fps, delayFrames);
        const { side, endX, endY } = resolvePoints(c, idx);
        const pillMaxW = isVertical ? 500 : 280;
        const visible = typeof c.appear_at_sec === 'number' ? currentSec >= c.appear_at_sec - 0.1 : true;

        return (
          <div
            key={idx}
            style={{
              position: 'absolute',
              left: isVertical
                ? endX
                : Math.max(36, Math.min(width - pillMaxW - 36, side === 'left' ? endX - pillMaxW : endX + 10)),
              width: isVertical ? 'max-content' : undefined,
              top: endY,
              transform: `translate(${isVertical ? '-50%' : '0'}, -50%) scale(${interpolate(prog, [0, 1], [0.85, 1]).toFixed(3)})`,
              opacity: visible ? prog : 0,
              maxWidth: pillMaxW,
              padding: '9px 18px',
              borderRadius: 14,
              backgroundColor: palette.cardBg,
              border: `2.5px solid ${palette.accent}`,
              color: palette.text,
              fontSize: isVertical ? 38 : 22,
              fontWeight: 700,
              boxShadow: '0 8px 20px rgba(24, 14, 8, 0.14)',
            }}
          >
            {c.label}
          </div>
        );
      })}
    </div>
  );
};
