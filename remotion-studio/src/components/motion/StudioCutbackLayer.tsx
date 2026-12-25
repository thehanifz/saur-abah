import React from 'react';
import type { SceneDialogueSegment, VisemeCode } from '../../types';
import { SaungStudioSvg } from '../studio/SaungStudioSvg';
import { getVisemeAt } from './motionPrimitives';

interface StudioCutbackLayerProps {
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
        abahViseme={abahViseme}
        cucuViseme={cucuViseme}
        segments={segments}
        idPrefix="cutback"
      />
    </div>
  );
};
