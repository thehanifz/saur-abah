import React from 'react';
import { resolveMediaSrc } from '../../media';
import type { ThemePalette } from '../../theme';
import type { SceneDialogueSegment } from '../../types';
import { CharacterRig } from '../CharacterRig';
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
        <image
          href={resolveMediaSrc('studio-saung-flat.jpg')}
          x={-160}
          y={-40}
          width={640}
          height={360}
          preserveAspectRatio="xMidYMid slice"
          opacity={0.92}
        />
        <g transform="translate(160, 215)">
          <CharacterRig
            speaker={speaker}
            viseme={viseme}
            frame={frame}
            fps={fps}
            isSpeaking={Boolean(activeSegment)}
            emotion={activeSegment?.emotion}
            scale={0.82}
            seated
            facing={speaker === 'abah' ? 'right' : 'left'}
          />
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
