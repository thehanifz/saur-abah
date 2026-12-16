import React from 'react';
import { interpolate, spring } from 'remotion';
import type { SecondaryMotionType, VisemeCode, VisemeCue } from '../../types';

export const TRANSITION_OVERLAP_FRAMES = 9;
export const STAGGER_STEP_FRAMES = 4;

export function getVisemeAt(cues: VisemeCue[], localSec: number): VisemeCode {
  for (const c of cues) {
    if (localSec >= c.start && localSec <= c.end) return c.value;
  }
  return 'X';
}

export function snappySpring(frame: number, fps: number, delayFrames = 0): number {
  return spring({
    frame: Math.max(0, frame - delayFrames),
    fps,
    config: { damping: 18, stiffness: 200, mass: 0.9 },
  });
}

export function popSpring(frame: number, fps: number, delayFrames = 0): number {
  return spring({
    frame: Math.max(0, frame - delayFrames),
    fps,
    config: { damping: 14, stiffness: 240, mass: 0.85 },
  });
}

export function getSecondaryMotionStyle(
  globalFrame: number,
  beatFrame: number,
  motionType: SecondaryMotionType | undefined,
  pivot = '50% 80%',
  lagFrames = 0
): React.CSSProperties {
  const f = Math.max(0, globalFrame - lagFrames);
  const bf = Math.max(0, beatFrame - lagFrames);
  if (!motionType || motionType === 'none') {
    return { transformOrigin: pivot };
  }
  if (motionType === 'bob') {
    const dy = Math.sin(f * 0.14) * 5;
    return {
      transformOrigin: pivot,
      transform: `translateY(${dy.toFixed(2)}px)`,
    };
  }
  if (motionType === 'pendulum') {
    const deg = Math.sin(f * 0.12) * 2.6;
    return {
      transformOrigin: pivot,
      transform: `rotate(${deg.toFixed(2)}deg)`,
    };
  }
  if (motionType === 'tilt_idle') {
    const deg = Math.sin(f * 0.09) * 1.8;
    const sc = 1 + Math.sin(f * 0.06) * 0.015;
    return {
      transformOrigin: pivot,
      transform: `rotate(${deg.toFixed(2)}deg) scale(${sc.toFixed(4)})`,
    };
  }
  if (motionType === 'steam') {
    const dy = -((bf * 0.9) % 16);
    const dx = Math.sin(f * 0.18) * 3.5;
    return {
      transformOrigin: pivot,
      transform: `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px)`,
    };
  }
  if (motionType === 'drive_bounce') {
    const dx = Math.sin(bf * 0.25) * 10;
    const dy = Math.abs(Math.sin(bf * 0.5)) * -6;
    return {
      transformOrigin: pivot,
      transform: `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px)`,
    };
  }
  return { transformOrigin: pivot };
}

export function getTransitionLayerStyle(
  transitionName: string | undefined,
  progress: number,
  isOutgoing: boolean,
  width: number,
  height: number
): React.CSSProperties {
  const p = Math.max(0, Math.min(1, progress));
  const kind = transitionName || 'paper_wipe';

  if (kind === 'zoom_through') {
    if (isOutgoing) {
      const sc = interpolate(p, [0, 1], [1, 1.12]);
      const op = interpolate(p, [0, 0.85, 1], [1, 0.2, 0]);
      return {
        transform: `scale(${sc.toFixed(4)})`,
        opacity: op,
      };
    }
    const sc = interpolate(p, [0, 1], [0.91, 1]);
    const op = interpolate(p, [0, 0.7, 1], [0, 0.95, 1]);
    return {
      transform: `scale(${sc.toFixed(4)})`,
      opacity: op,
    };
  }

  if (kind === 'card_flip_slide') {
    if (isOutgoing) {
      const tx = interpolate(p, [0, 1], [0, -width * 0.28]);
      const rot = interpolate(p, [0, 1], [0, -2.5]);
      const op = interpolate(p, [0, 0.9, 1], [1, 0.15, 0]);
      return {
        transform: `translateX(${tx.toFixed(1)}px) rotate(${rot.toFixed(2)}deg)`,
        opacity: op,
      };
    }
    const tx = interpolate(p, [0, 1], [width * 0.32, 0]);
    const rot = interpolate(p, [0, 1], [2.4, 0]);
    const op = interpolate(p, [0, 0.35, 1], [0, 0.9, 1]);
    return {
      transform: `translateX(${tx.toFixed(1)}px) rotate(${rot.toFixed(2)}deg)`,
      opacity: op,
    };
  }

  if (kind === 'iris_ink') {
    if (isOutgoing) {
      return {
        opacity: interpolate(p, [0, 0.85, 1], [1, 0.95, 0]),
      };
    }
    const maxR = Math.hypot(width, height) * 0.62;
    const r = interpolate(p, [0, 1], [36, maxR]);
    return {
      clipPath: `circle(${r.toFixed(1)}px at 50% 50%)`,
    };
  }

  if (kind === 'curtain_split') {
    if (isOutgoing) {
      return {
        opacity: interpolate(p, [0, 0.75, 1], [1, 0.4, 0]),
      };
    }
    const insetX = interpolate(p, [0, 1], [48, 0]);
    return {
      clipPath: `inset(0% ${insetX.toFixed(1)}% 0% ${insetX.toFixed(1)}%)`,
    };
  }

  if (kind === 'pop_snap') {
    if (isOutgoing) {
      return {
        transform: `scale(${interpolate(p, [0, 1], [1, 0.96]).toFixed(4)})`,
        opacity: interpolate(p, [0, 0.8, 1], [1, 0.2, 0]),
      };
    }
    return {
      transform: `scale(${interpolate(p, [0, 1], [0.94, 1]).toFixed(4)})`,
      opacity: interpolate(p, [0, 0.5, 1], [0, 0.9, 1]),
    };
  }

  if (kind === 'slide_up_snappy') {
    if (isOutgoing) {
      return {
        transform: `translateY(${interpolate(p, [0, 1], [0, -height * 0.14]).toFixed(1)}px)`,
        opacity: interpolate(p, [0, 0.8, 1], [1, 0.25, 0]),
      };
    }
    return {
      transform: `translateY(${interpolate(p, [0, 1], [height * 0.12, 0]).toFixed(1)}px)`,
      opacity: interpolate(p, [0, 0.5, 1], [0, 0.95, 1]),
    };
  }

  // Default: paper_wipe (horizontal editorial wipe + subtle slide)
  if (isOutgoing) {
    return {
      transform: `translateX(${interpolate(p, [0, 1], [0, -width * 0.08]).toFixed(1)}px)`,
      opacity: interpolate(p, [0, 0.9, 1], [1, 0.65, 0]),
    };
  }
  const rightInset = interpolate(p, [0, 1], [100, 0]);
  return {
    clipPath: `inset(0% ${rightInset.toFixed(1)}% 0% 0%)`,
  };
}
