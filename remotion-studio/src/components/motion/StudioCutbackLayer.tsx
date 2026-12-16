import React from 'react';
import { resolveMediaSrc } from '../../media';
import type { SceneDialogueSegment, VisemeCode } from '../../types';
import { CharacterRig } from '../CharacterRig';
import { getVisemeAt } from './motionPrimitives';

interface StudioCutbackLayerProps {
  studioBg: string;
  activeSegment?: SceneDialogueSegment;
  frame: number;
  fps: number;
  currentSec: number;
  isVertical: boolean;
}

export const StudioCutbackLayer: React.FC<StudioCutbackLayerProps> = ({
  studioBg,
  activeSegment,
  frame,
  fps,
  currentSec,
  isVertical,
}) => {
  const spk = activeSegment?.speaker === 'abah' ? 'abah' : 'cucu';
  const abahViseme: VisemeCode =
    activeSegment && activeSegment.speaker === 'abah'
      ? getVisemeAt(activeSegment.visemes ?? [], currentSec - activeSegment.startSec)
      : 'X';
  const cucuViseme: VisemeCode =
    activeSegment && activeSegment.speaker === 'cucu'
      ? getVisemeAt(activeSegment.visemes ?? [], currentSec - activeSegment.startSec)
      : 'X';

  const zoomTransform = isVertical
    ? spk === 'abah'
      ? 'translate(320px, 15px) scale(1.12)'
      : 'translate(-320px, 15px) scale(1.12)'
    : spk === 'abah'
      ? 'translate(420px, -35px) scale(1.38)'
      : 'translate(-420px, -35px) scale(1.38)';

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        transform: zoomTransform,
        transformOrigin: 'center center',
      }}
    >
      <svg
        viewBox="0 0 1920 1080"
        width="100%"
        height="100%"
        preserveAspectRatio={isVertical ? 'xMidYMid slice' : 'xMidYMid meet'}
        style={{ overflow: 'visible' }}
      >
        <image
          href={resolveMediaSrc(studioBg)}
          x={-140}
          y={-79}
          width={2200}
          height={1238}
          preserveAspectRatio="xMidYMid slice"
        />
        <g fill="#1a0f08" opacity={0.32}>
          <ellipse cx={450} cy={918} rx={225} ry={36} />
          <ellipse cx={1470} cy={918} rx={225} ry={36} />
        </g>
        <g transform="translate(450, 560)">
          <CharacterRig
            speaker="abah"
            viseme={abahViseme}
            frame={frame}
            fps={fps}
            isSpeaking={activeSegment?.speaker === 'abah'}
            emotion={activeSegment?.emotion}
            scale={1.18}
            seated
            facing="right"
          />
        </g>
        <g transform="translate(1470, 560)">
          <CharacterRig
            speaker="cucu"
            viseme={cucuViseme}
            frame={frame}
            fps={fps}
            isSpeaking={activeSegment?.speaker === 'cucu'}
            emotion={activeSegment?.emotion}
            scale={1.18}
            seated
            facing="left"
          />
        </g>
      </svg>
    </div>
  );
};
