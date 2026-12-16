import React from 'react';
import type { SecondaryMotionType } from '../../types';
import { getSecondaryMotionStyle } from './motionPrimitives';

interface PivotAssemblyProps {
  frame: number;
  beatFrame: number;
  secondaryMotion?: SecondaryMotionType;
  pivot?: string;
  lagFrames?: number;
  showSparkle?: boolean;
  sparkleColor?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

/**
 * Lightweight 2D wrapper giving assets/SVG assemblies explicit hinge pivot,
 * secondary idle motion (bob/pendulum/steam/tilt), and subtle peak sparkles.
 */
export const PivotAssembly: React.FC<PivotAssemblyProps> = ({
  frame,
  beatFrame,
  secondaryMotion = 'tilt_idle',
  pivot = '50% 80%',
  lagFrames = 0,
  showSparkle = false,
  sparkleColor = '#E0914D',
  style,
  children,
}) => {
  const motionStyle = getSecondaryMotionStyle(
    frame,
    beatFrame,
    secondaryMotion,
    pivot,
    lagFrames
  );
  const sparkleScale = showSparkle
    ? 0.65 + 0.35 * Math.abs(Math.sin(beatFrame * 0.18))
    : 0;

  return (
    <div
      style={{
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        ...motionStyle,
        ...style,
      }}
    >
      {children}
      {showSparkle && (
        <svg
          width="36"
          height="36"
          viewBox="0 0 36 36"
          style={{
            position: 'absolute',
            top: -10,
            right: -10,
            transform: `scale(${sparkleScale.toFixed(3)})`,
            pointerEvents: 'none',
          }}
        >
          <path
            d="M18 2 L21 15 L34 18 L21 21 L18 34 L15 21 L2 18 L15 15 Z"
            fill={sparkleColor}
          />
        </svg>
      )}
    </div>
  );
};
