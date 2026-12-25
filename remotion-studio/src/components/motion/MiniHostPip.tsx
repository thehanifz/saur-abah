import React from 'react';
import type { ThemePalette } from '../../theme';
import type { SceneDialogueSegment } from '../../types';
import { HostIllustration } from '../studio/HostIllustration';
import { getHostPose } from '../studio/hostPose';
import { SaungBackdrop, SaungDefs } from '../studio/SaungIllustration';
import { getVisemeAt } from './motionPrimitives';

interface MiniHostPipProps {
  activeSegment?: SceneDialogueSegment;
  frame: number;
  fps: number;
  currentSec: number;
  palette: ThemePalette;
  isVertical: boolean;
}

export const MiniHostPip: React.FC<MiniHostPipProps> = ({
  activeSegment,
  frame,
  fps,
  currentSec,
  palette,
  isVertical,
}) => {
  const speaker = activeSegment?.speaker === 'cucu' ? 'cucu' : 'abah';
  const viseme = activeSegment
    ? getVisemeAt(activeSegment.visemes ?? [], currentSec - activeSegment.startSec)
    : 'X';
  const size = isVertical ? 148 : 176;
  const tSec = frame / Math.max(1, fps);
  // Center crop around Abah's iket + face or Cucu's face (ruang saung 1920x1080)
  const focusX = speaker === 'abah' ? 498 : 1420;
  const focusY = 482;
  const zoom = 1.32;
  const pose = getHostPose(speaker, activeSegment, [], currentSec, isVertical);
  const viewTransform = `translate(160, 160) scale(${zoom}) translate(${-focusX}, ${-focusY})`;

  return (
    <div
      style={{
        position: 'absolute',
        top: isVertical ? 36 : 46,
        right: isVertical ? 36 : 52,
        width: size,
        height: size,
        borderRadius: 24,
        overflow: 'hidden',
        border: `3px solid ${palette.accent}`,
        backgroundColor: '#2a1c13',
        boxShadow: '0 14px 30px rgba(15, 10, 6, 0.30)',
        zIndex: 5,
      }}
    >
      <svg viewBox="0 0 320 320" width="100%" height="100%">
        <SaungDefs idPrefix="pip" />
        <g transform={viewTransform}>
          <SaungBackdrop tSec={tSec} idPrefix="pip" />
          <HostIllustration who={speaker} frame={frame} fps={fps} viseme={viseme} pose={pose} />
        </g>
      </svg>
      <div
        style={{
          position: 'absolute',
          bottom: 8,
          left: '50%',
          transform: 'translateX(-50%)',
          padding: '2px 10px',
          borderRadius: 999,
          backgroundColor: 'rgba(18, 12, 9, 0.82)',
          color: '#f8ebd4',
          fontSize: 13,
          fontWeight: 700,
          letterSpacing: 0.4,
          whiteSpace: 'nowrap',
        }}
      >
        {speaker === 'abah' ? 'Abah · Saung' : 'Jang · Saung'}
      </div>
    </div>
  );
};
