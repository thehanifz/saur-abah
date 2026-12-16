import React from 'react';
import { interpolate } from 'remotion';
import type { ThemePalette } from '../../theme';

interface BackgroundAtmosphereProps {
  palette: ThemePalette;
  frame: number;
  beatProg: number;
  width: number;
  height: number;
}

/**
 * Lightweight editorial backdrop with minimal SVG <pattern> grain (zero feTurbulence).
 */
export const BackgroundAtmosphere: React.FC<BackgroundAtmosphereProps> = ({
  palette,
  frame,
  beatProg,
  width,
  height,
}) => {
  const bgDriftScale = interpolate(beatProg, [0, 1], [1.0, 1.035]);
  const floatA = Math.sin(frame * 0.028) * 14;
  const floatB = Math.cos(frame * 0.022) * 18;
  const grainColor = palette.isDark
    ? 'rgba(247, 239, 226, 0.045)'
    : 'rgba(68, 44, 24, 0.055)';

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        transform: `scale(${bgDriftScale})`,
        background: palette.bgGradient,
        overflow: 'hidden',
      }}
    >
      {/* Editorial subtle dot / drafting grid */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage:
            palette.id === 'dark_editorial'
              ? `linear-gradient(${palette.gridColor} 1px, transparent 1px), linear-gradient(90deg, ${palette.gridColor} 1px, transparent 1px)`
              : `radial-gradient(${palette.gridColor} 1.6px, transparent 1.6px)`,
          backgroundSize: palette.id === 'dark_editorial' ? '48px 48px' : '28px 28px',
        }}
      />

      {/* Lightweight static SVG paper-grain pattern (zero feTurbulence filter) */}
      <svg
        width="100%"
        height="100%"
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
      >
        <defs>
          <pattern
            id={`paper-grain-${palette.id}`}
            width="24"
            height="24"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="5" cy="7" r="0.85" fill={grainColor} />
            <circle cx="17" cy="4" r="0.65" fill={grainColor} />
            <circle cx="11" cy="18" r="0.8" fill={grainColor} />
            <circle cx="21" cy="15" r="0.6" fill={grainColor} />
            <line
              x1="2"
              y1="21"
              x2="6"
              y2="20"
              stroke={grainColor}
              strokeWidth="0.6"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#paper-grain-${palette.id})`} />
      </svg>

      {/* Warm notebook margin lines on paper_warm */}
      {palette.id === 'paper_warm' && (
        <div
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: Math.round(width * 0.052),
            width: 3,
            borderLeft: '2px solid rgba(181, 82, 51, 0.14)',
            borderRight: '1px solid rgba(181, 82, 51, 0.08)',
          }}
        />
      )}

      {/* Atmospheric layered hills / horizon silhouette on sage & sunset */}
      {(palette.id === 'sage_nostalgia' || palette.id === 'sunset_sepia') && (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
          preserveAspectRatio="none"
        >
          {palette.id === 'sunset_sepia' && (
            <circle
              cx={width * 0.78}
              cy={height * 0.24 + floatA * 0.3}
              r={Math.min(width, height) * 0.14}
              fill="rgba(255, 224, 168, 0.45)"
            />
          )}
          <path
            d={`M 0 ${height * 0.8} Q ${width * 0.26} ${height * 0.7}, ${width * 0.56} ${height * 0.79} T ${width} ${height * 0.74} L ${width} ${height} L 0 ${height} Z`}
            fill={
              palette.id === 'sage_nostalgia'
                ? 'rgba(130, 158, 122, 0.16)'
                : 'rgba(196, 132, 86, 0.16)'
            }
          />
          <path
            d={`M 0 ${height * 0.88} Q ${width * 0.34} ${height * 0.82}, ${width * 0.68} ${height * 0.89} T ${width} ${height * 0.85} L ${width} ${height} L 0 ${height} Z`}
            fill={
              palette.id === 'sage_nostalgia'
                ? 'rgba(92, 122, 89, 0.15)'
                : 'rgba(166, 98, 56, 0.18)'
            }
          />
        </svg>
      )}

      {/* Soft ambient bokeh & warm window light */}
      <div
        style={{
          position: 'absolute',
          top: -120 + floatA,
          left: -80 + floatB,
          width: 480,
          height: 480,
          borderRadius: '50%',
          background: palette.isDark
            ? 'radial-gradient(circle, rgba(224,145,77,0.14) 0%, transparent 70%)'
            : 'radial-gradient(circle, rgba(255,246,214,0.65) 0%, transparent 70%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          bottom: -140 - floatB * 0.5,
          right: -90 - floatA * 0.5,
          width: 520,
          height: 520,
          borderRadius: '50%',
          background: palette.isDark
            ? 'radial-gradient(circle, rgba(53,102,89,0.22) 0%, transparent 72%)'
            : 'radial-gradient(circle, rgba(181,82,51,0.10) 0%, transparent 72%)',
        }}
      />

      {/* Editorial inset frame */}
      <div
        style={{
          position: 'absolute',
          inset: 20,
          borderRadius: 24,
          border: `1.5px solid ${palette.cardBorder}`,
          pointerEvents: 'none',
        }}
      />
    </div>
  );
};
