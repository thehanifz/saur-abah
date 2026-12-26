import React from 'react';
import { interpolate } from 'remotion';
import type { ThemePalette } from '../../theme';
import type { ActionFxSpec } from '../../types';

interface ActionFxOverlayProps {
  fx?: ActionFxSpec | null;
  fxProg: number;
  hasCalendarWidget: boolean;
  palette: ThemePalette;
  isVertical: boolean;
  width: number;
  height: number;
}

export const ActionFxOverlay: React.FC<ActionFxOverlayProps> = ({
  fx,
  fxProg,
  hasCalendarWidget,
  palette,
  isVertical,
  width,
  height,
}) => {
  if (!fx || fxProg <= 0.01) return null;

  if (fx.type === 'rain_drops') {
    const drops = Array.from({ length: 18 }, (_, i) => {
      const rx = ((i * 113 + 70) % (width - 140)) + 70;
      const offset = (fxProg * 260 + i * 67) % (height * 0.65);
      return { x: rx, y: 120 + offset };
    });
    return (
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
          zIndex: 4,
        }}
      >
        {drops.map((d, idx) => (
          <line
            key={idx}
            x1={d.x}
            y1={d.y}
            x2={d.x - 10}
            y2={d.y + 32}
            stroke="rgba(72, 138, 199, 0.48)"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
        ))}
      </svg>
    );
  }

  if (fx.type === 'draw_circle' && hasCalendarWidget) {
    return null;
  }

  const cx = width * 0.5;
  const cy = isVertical ? height * 0.52 : height * 0.54;
  const k = isVertical ? 1.9 : 1;

  if (fx.type === 'draw_circle') {
    const ringLen = 1100 * k;
    return (
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
          zIndex: 6,
        }}
      >
        <ellipse
          cx={cx}
          cy={cy}
          rx={185 * k}
          ry={155 * k}
          fill="none"
          stroke="#c92a2a"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={ringLen}
          strokeDashoffset={ringLen * (1 - fxProg)}
        />
      </svg>
    );
  }

  if (fx.type === 'cross_out') {
    const p1 = Math.min(1, fxProg * 2);
    const p2 = Math.max(0, Math.min(1, (fxProg - 0.5) * 2));
    const lineLen = 340 * k;
    return (
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
          zIndex: 6,
        }}
      >
        <line
          x1={cx - 120 * k}
          y1={cy - 120 * k}
          x2={cx + 120 * k}
          y2={cy + 120 * k}
          stroke="#c92a2a"
          strokeWidth={16 * (isVertical ? 1.6 : 1)}
          strokeLinecap="round"
          strokeDasharray={lineLen}
          strokeDashoffset={lineLen * (1 - p1)}
        />
        <line
          x1={cx + 120 * k}
          y1={cy - 120 * k}
          x2={cx - 120 * k}
          y2={cy + 120 * k}
          stroke="#c92a2a"
          strokeWidth={16 * (isVertical ? 1.6 : 1)}
          strokeLinecap="round"
          strokeDasharray={lineLen}
          strokeDashoffset={lineLen * (1 - p2)}
        />
      </svg>
    );
  }

  if (fx.type === 'signal_cut') {
    return (
      <div
        style={{
          position: 'absolute',
          top: isVertical ? height * 0.44 : 330,
          left: '50%',
          transform: `translateX(-50%) scale(${0.7 + 0.3 * Math.min(1, fxProg * 1.8)})`,
          padding: '10px 26px',
          borderRadius: 16,
          backgroundColor: '#c92a2a',
          color: '#fff9f2',
          fontSize: 30,
          fontWeight: 900,
          border: '3px solid #fff5eb',
          boxShadow: '0 12px 28px rgba(150,20,20,0.35)',
          zIndex: 6,
        }}
      >
        ⚡ {fx.label || 'SAMBUNGAN PUTUS!'}
      </div>
    );
  }

  if (fx.type === 'coin_drop') {
    const dropY = interpolate(Math.min(1, fxProg), [0, 1], [-120, 40]);
    return (
      <div
        style={{
          position: 'absolute',
          top: cy - 200 + dropY,
          left: cx,
          transform: 'translateX(-50%)',
          width: 72,
          height: 72,
          borderRadius: '50%',
          backgroundColor: '#e8b339',
          border: '4px solid #8a5b11',
          color: '#4f3204',
          fontSize: 20,
          fontWeight: 900,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: '0 8px 18px rgba(0,0,0,0.22)',
          zIndex: 6,
        }}
      >
        {fx.label || 'Rp100'}
      </div>
    );
  }

  if (fx.type === 'highlight_arrow') {
    const arrowLen = 220;
    return (
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
          zIndex: 6,
        }}
      >
        <path
          d={`M ${cx - 250} ${cy - 160} Q ${cx - 170} ${cy - 190}, ${cx - 110} ${cy - 105}`}
          fill="none"
          stroke={palette.accent}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={arrowLen}
          strokeDashoffset={arrowLen * (1 - fxProg)}
        />
      </svg>
    );
  }

  return null;
};
