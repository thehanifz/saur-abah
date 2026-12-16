import React from 'react';
import { Easing, interpolate } from 'remotion';
import type { VisualBeat } from '../../types';
import {
  getTransitionLayerStyle,
  TRANSITION_OVERLAP_FRAMES,
} from './motionPrimitives';

interface BeatTransitionLayerProps {
  activeBeat: VisualBeat;
  activeBeatIndex: number;
  prevBeat?: VisualBeat;
  prevBeatIndex?: number;
  beatFrame: number;
  fps: number;
  width: number;
  height: number;
  overlapFrames?: number;
  renderBeat: (beat: VisualBeat, beatIndex: number, localBeatFrame: number) => React.ReactNode;
}

/**
 * Wraps visual beat layers only (never Audio or Subtitle) to cross-transition
 * over a lightweight 9-frame window without hard cuts.
 */
export const BeatTransitionLayer: React.FC<BeatTransitionLayerProps> = ({
  activeBeat,
  activeBeatIndex,
  prevBeat,
  prevBeatIndex,
  beatFrame,
  fps,
  width,
  height,
  overlapFrames = TRANSITION_OVERLAP_FRAMES,
  renderBeat,
}) => {
  const inOverlap =
    Boolean(prevBeat) &&
    typeof prevBeatIndex === 'number' &&
    activeBeatIndex > 0 &&
    beatFrame >= 0 &&
    beatFrame < overlapFrames;

  if (!inOverlap || !prevBeat || typeof prevBeatIndex !== 'number') {
    return (
      <div style={{ position: 'absolute', inset: 0 }}>
        {renderBeat(activeBeat, activeBeatIndex, beatFrame)}
      </div>
    );
  }

  const rawProg = beatFrame / Math.max(1, overlapFrames);
  const easedProg = interpolate(rawProg, [0, 1], [0, 1], {
    easing: Easing.out(Easing.cubic),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const prevDurFrames = Math.max(
    1,
    Math.round(((prevBeat.end_sec ?? 4) - (prevBeat.start_sec ?? 0)) * fps)
  );
  const prevLocalFrame = Math.max(0, prevDurFrames - overlapFrames + beatFrame);

  const outStyle = getTransitionLayerStyle(
    activeBeat.transition,
    easedProg,
    true,
    width,
    height
  );
  const inStyle = getTransitionLayerStyle(
    activeBeat.transition,
    easedProg,
    false,
    width,
    height
  );

  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, ...outStyle }}>
        {renderBeat(prevBeat, prevBeatIndex, prevLocalFrame)}
      </div>
      <div style={{ position: 'absolute', inset: 0, ...inStyle }}>
        {renderBeat(activeBeat, activeBeatIndex, beatFrame)}
      </div>
    </div>
  );
};
