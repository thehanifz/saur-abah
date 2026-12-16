import React from 'react';
import type { ThemePalette } from '../../theme';

interface PaperCutoutFrameProps {
  palette: ThemePalette;
  tiltDeg?: number;
  width?: number | string;
  height?: number | string;
  showTape?: boolean;
  children: React.ReactNode;
}

/**
 * Editorial paper-cutout frame with stacked paper offset shadow and masking-tape corner accent.
 */
export const PaperCutoutFrame: React.FC<PaperCutoutFrameProps> = ({
  palette,
  tiltDeg = -1.6,
  width = 360,
  height = 360,
  showTape = true,
  children,
}) => {
  const backingShadow = palette.isDark
    ? '10px 12px 0px rgba(0, 0, 0, 0.45), 0 18px 34px rgba(0, 0, 0, 0.35)'
    : '10px 12px 0px rgba(153, 61, 34, 0.18), 0 16px 32px rgba(48, 28, 14, 0.14)';

  return (
    <div
      style={{
        position: 'relative',
        width,
        height,
        transform: `rotate(${tiltDeg}deg)`,
        borderRadius: 18,
        backgroundColor: palette.isDark ? '#24312C' : '#FFF9EF',
        border: `6px solid ${palette.isDark ? '#E9DFCF' : '#FAF4EA'}`,
        outline: `2px solid ${palette.cardBorder}`,
        boxShadow: backingShadow,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 18,
      }}
    >
      {showTape && (
        <div
          style={{
            position: 'absolute',
            top: -15,
            left: '50%',
            transform: 'translateX(-50%) rotate(-3deg)',
            width: 86,
            height: 24,
            backgroundColor: palette.isDark
              ? 'rgba(224, 145, 77, 0.72)'
              : 'rgba(232, 189, 120, 0.78)',
            border: '1px solid rgba(110, 74, 34, 0.25)',
            borderRadius: 3,
            pointerEvents: 'none',
          }}
        />
      )}
      {children}
    </div>
  );
};
