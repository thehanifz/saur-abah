import React from 'react';
import type { ThemePalette } from '../../theme';
import type { SceneDialogueSegment } from '../../types';
import { AbahSvgRig } from '../studio/AbahSvgRig';
import { CucuSvgRig } from '../studio/CucuSvgRig';
import {
  SaungFarSceneryLayer,
  SaungStructureLayer,
  SaungSvgDefs,
} from '../studio/SaungBackdropLayers';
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
  // Center crop cleanly around Abah's Makutawangsa iket + face (478, 500) or Cucu's (1440, 500)
  const focusX = speaker === 'abah' ? 478 : 1440;
  const focusY = 500;
  const zoom = 1.52;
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
        <SaungSvgDefs idPrefix="pip" />
        <g transform={viewTransform}>
          <SaungFarSceneryLayer tSec={tSec} idPrefix="pip" />
          <SaungStructureLayer tSec={tSec} idPrefix="pip" />
          {speaker === 'abah' ? (
            <AbahSvgRig
              frame={frame}
              fps={fps}
              isSpeaking={Boolean(activeSegment)}
              viseme={viseme}
              emotion={activeSegment?.emotion}
              gimmick={activeSegment?.gimmick}
              includeChair
              idPrefix="pip"
            />
          ) : (
            <CucuSvgRig
              frame={frame}
              fps={fps}
              isSpeaking={Boolean(activeSegment)}
              viseme={viseme}
              emotion={activeSegment?.emotion}
              gimmick={activeSegment?.gimmick}
              includeChair
              idPrefix="pip"
            />
          )}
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
