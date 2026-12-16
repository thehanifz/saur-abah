import React from 'react';
import { Easing, interpolate } from 'remotion';
import type { ThemePalette } from '../../theme';
import type { RouteStopItem } from '../../types';
import { popSpring } from '../motion/motionPrimitives';

interface MapRouteWidgetProps {
  stops: RouteStopItem[];
  beatFrame: number;
  beatProg: number;
  fps: number;
  palette: ThemePalette;
  isVertical: boolean;
}

/**
 * Lightweight 2D SVG editorial map route (no WebGL/Mapbox): draws dashed route
 * between stops with compass accent and bouncing pins.
 */
export const MapRouteWidget: React.FC<MapRouteWidgetProps> = ({
  stops,
  beatFrame,
  beatProg,
  fps,
  palette,
  isVertical,
}) => {
  const safeStops: RouteStopItem[] =
    stops.length >= 2
      ? stops.slice(0, 5)
      : [
          { label: 'Rumah Abah', x: 24, y: 66, note: 'Berangkat Pagi' },
          { label: 'Pos Ronda', x: 52, y: 38, note: 'Titik Ketemu' },
          { label: 'Pasar Desa', x: 78, y: 58, note: 'Tujuan Akhir' },
        ];

  const boxW = isVertical ? 960 : 1480;
  const boxH = isVertical ? 820 : 580;

  const coords = safeStops.map((s) => ({
    ...s,
    px: (Math.max(12, Math.min(88, s.x)) / 100) * boxW,
    py: (Math.max(18, Math.min(82, s.y)) / 100) * boxH,
  }));

  let pathD = `M ${coords[0].px} ${coords[0].py}`;
  for (let i = 1; i < coords.length; i++) {
    const prev = coords[i - 1];
    const curr = coords[i];
    const midX = (prev.px + curr.px) / 2;
    const ctrlY = Math.min(prev.py, curr.py) - (i % 2 === 1 ? 65 : -45);
    pathD += ` Q ${midX} ${ctrlY}, ${curr.px} ${curr.py}`;
  }

  const drawProg = interpolate(beatProg, [0.05, 0.78], [0, 1], {
    easing: Easing.inOut(Easing.cubic),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const totalLen = 2200;

  return (
    <div
      style={{
        position: 'absolute',
        top: isVertical ? 305 : 238,
        left: isVertical ? 56 : 96,
        right: isVertical ? 56 : 96,
        bottom: isVertical ? 265 : 155,
        borderRadius: 28,
        backgroundColor: palette.isDark ? '#1F2C27' : '#F8EFE0',
        border: `3px solid ${palette.cardBorder}`,
        boxShadow: '0 20px 40px rgba(34, 20, 10, 0.14)',
        overflow: 'hidden',
      }}
    >
      <svg
        viewBox={`0 0 ${boxW} ${boxH}`}
        style={{ width: '100%', height: '100%' }}
        preserveAspectRatio="xMidYMid meet"
      >
        {/* Subtle map grid & topographic contour curves */}
        <g stroke={palette.gridColor} strokeWidth="1.5" fill="none">
          {[0.25, 0.5, 0.75].map((r) => (
            <line key={`h-${r}`} x1={0} y1={boxH * r} x2={boxW} y2={boxH * r} />
          ))}
          {[0.2, 0.4, 0.6, 0.8].map((r) => (
            <line key={`v-${r}`} x1={boxW * r} y1={0} x2={boxW * r} y2={boxH} />
          ))}
          <ellipse cx={boxW * 0.35} cy={boxH * 0.52} rx={210} ry={120} strokeDasharray="6 6" />
          <ellipse cx={boxW * 0.68} cy={boxH * 0.45} rx={190} ry={130} strokeDasharray="6 6" />
        </g>

        {/* Compass badge top-right */}
        <g transform={`translate(${boxW - 76}, 64)`} opacity={0.75}>
          <circle cx="0" cy="0" r="28" fill={palette.cardBg} stroke={palette.accent} strokeWidth="2.5" />
          <polygon points="0,-19 6,2 0,-3 -6,2" fill={palette.accent} />
          <polygon points="0,19 6,-2 0,3 -6,-2" fill={palette.muted} />
          <text x="0" y="-33" textAnchor="middle" fontSize="13" fontWeight="800" fill={palette.text}>
            U
          </text>
        </g>

        {/* Animated route shadow + dashed red/accent yarn */}
        <path
          d={pathD}
          fill="none"
          stroke={palette.isDark ? 'rgba(0,0,0,0.4)' : 'rgba(110,50,20,0.16)'}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={totalLen}
          strokeDashoffset={totalLen * (1 - drawProg)}
          transform="translate(0, 6)"
        />
        <path
          d={pathD}
          fill="none"
          stroke="#C92A2A"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray="16 12"
          opacity={drawProg > 0.02 ? 1 : 0}
        />
        <path
          d={pathD}
          fill="none"
          stroke={palette.accent}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={totalLen}
          strokeDashoffset={totalLen * (1 - drawProg)}
        />

        {/* Stop pins & labels */}
        {coords.map((pt, idx) => {
          const triggerAt = idx / Math.max(1, coords.length - 1);
          const reached = drawProg >= triggerAt * 0.85;
          const pinSpring = reached ? popSpring(beatFrame, fps, idx * 6) : 0;

          return (
            <g
              key={idx}
              transform={`translate(${pt.px}, ${pt.py}) scale(${pinSpring.toFixed(3)})`}
              opacity={pinSpring}
            >
              <circle cx="0" cy="0" r="24" fill={palette.accentSoft} />
              <circle cx="0" cy="0" r="13" fill="#C92A2A" stroke="#FFF9EF" strokeWidth="4" />
              <g transform="translate(0, 38)">
                <rect
                  x="-118"
                  y="-16"
                  width="236"
                  height={pt.note ? 60 : 38}
                  rx="12"
                  fill={palette.cardBg}
                  stroke={palette.accent}
                  strokeWidth="2.5"
                />
                <text
                  x="0"
                  y="9"
                  textAnchor="middle"
                  fontSize="21"
                  fontWeight="800"
                  fill={palette.text}
                  fontFamily="sans-serif"
                >
                  {pt.label}
                </text>
                {pt.note && (
                  <text
                    x="0"
                    y="33"
                    textAnchor="middle"
                    fontSize="16"
                    fontWeight="600"
                    fill={palette.muted}
                    fontFamily="sans-serif"
                  >
                    {pt.note}
                  </text>
                )}
              </g>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
