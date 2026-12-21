import React from 'react';
import type { SceneDialogueSegment, VisemeCode } from '../../types';
import { buildSaungInputAt, SaungStudioSvg } from '../studio/SaungStudioSvg';
import { getVisemeAt } from './motionPrimitives';

interface StudioCutbackLayerProps {
  studioBg?: string;
  activeSegment?: SceneDialogueSegment;
  segments?: SceneDialogueSegment[];
  frame: number;
  fps: number;
  currentSec: number;
  isVertical: boolean;
}

export const StudioCutbackLayer: React.FC<StudioCutbackLayerProps> = ({
  activeSegment,
  segments,
  frame,
  fps,
  currentSec,
  isVertical,
}) => {
  const spk = activeSegment?.speaker === 'abah' ? 'abah' : 'cucu';
  const inputAt = segments ? buildSaungInputAt(segments) : undefined;
  const abahViseme: VisemeCode =
    activeSegment && activeSegment.speaker === 'abah'
      ? getVisemeAt(activeSegment.visemes ?? [], currentSec - activeSegment.startSec)
      : 'X';
  const cucuViseme: VisemeCode =
    activeSegment && activeSegment.speaker === 'cucu'
      ? getVisemeAt(activeSegment.visemes ?? [], currentSec - activeSegment.startSec)
      : 'X';

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <SaungStudioSvg
        frame={frame}
        fps={fps}
        isVertical={isVertical}
        cameraPreset={spk === 'abah' ? 'closeup_abah' : 'closeup_cucu'}
        abah={{
          isSpeaking: activeSegment?.speaker === 'abah',
          viseme: abahViseme,
          emotion: activeSegment?.speaker === 'abah' ? activeSegment.emotion : 'warm',
          gimmick: activeSegment?.speaker === 'abah' ? activeSegment.gimmick : undefined,
        }}
        cucu={{
          isSpeaking: activeSegment?.speaker === 'cucu',
          viseme: cucuViseme,
          emotion: activeSegment?.speaker === 'cucu' ? activeSegment.emotion : 'warm',
          gimmick: activeSegment?.speaker === 'cucu' ? activeSegment.gimmick : undefined,
        }}
        inputAt={inputAt}
        idPrefix="cutback"
      />
    </div>
  );
};
