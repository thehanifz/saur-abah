import React from 'react';
import { Easing, interpolate } from 'remotion';
import type { ArmGimmick, SceneDialogueSegment, VisemeCode } from '../../types';
import { AbahSvgRig } from './AbahSvgRig';
import { getBlendedArm, type ArmPose } from './articulatedArm';
import { CucuSvgRig } from './CucuSvgRig';
import {
  SaungFarSceneryLayer,
  SaungLightShafts,
  SaungVignette,
  SaungForegroundLayer,
  SaungStructureLayer,
  SaungSvgDefs,
} from './SaungBackdropLayers';

export type StudioCameraPreset = 'wide' | 'closeup_abah' | 'closeup_cucu';

export interface SaungCharacterInput {
  isSpeaking: boolean;
  viseme: VisemeCode;
  emotion?: string;
  gimmick?: ArmGimmick;
}

type SaungSegmentSample = Pick<
  SceneDialogueSegment,
  'speaker' | 'startSec' | 'endSec' | 'emotion' | 'gimmick'
>;

/** Bangun sampler input Abah/Cucu pada waktu tSec untuk blending gerakan lintas segmen. */
export function buildSaungInputAt(
  segments: readonly SaungSegmentSample[]
): (tSec: number) => { abah: SaungCharacterInput; cucu: SaungCharacterInput } {
  return (tSec: number) => {
    const seg = segments.find((x) => tSec >= x.startSec && tSec <= x.endSec);
    const pick = (who: 'abah' | 'cucu'): SaungCharacterInput => ({
      isSpeaking: seg?.speaker === who,
      viseme: 'X',
      emotion: seg?.speaker === who ? seg.emotion : 'warm',
      gimmick: seg?.speaker === who ? seg.gimmick : undefined,
    });
    return { abah: pick('abah'), cucu: pick('cucu') };
  };
}

interface SaungStudioSvgProps {
  frame: number;
  fps: number;
  isVertical: boolean;
  cameraPreset: StudioCameraPreset;
  prevCameraPreset?: StudioCameraPreset;
  cameraTransitionProg?: number;
  abah: SaungCharacterInput;
  cucu: SaungCharacterInput;
  /** Input karakter pada waktu tSec (untuk blending gerakan ~10 frame ke belakang). */
  inputAt?: (tSec: number) => { abah: SaungCharacterInput; cucu: SaungCharacterInput };
  idPrefix?: string;
}

function getCoordsForPreset(
  preset: StudioCameraPreset,
  isVertical: boolean
): { x: number; y: number; zoom: number } {
  if (isVertical) {
    // 1080x1920 slice framing: center Abah (~480) or Cucu (~1445) cleanly above bottom subtitle
    if (preset === 'closeup_abah') return { x: 660, y: 12, zoom: 1.38 };
    if (preset === 'closeup_cucu') return { x: -660, y: 12, zoom: 1.38 };
    return { x: 0, y: 0, zoom: 1.0 };
  }
  if (preset === 'closeup_abah') return { x: 430, y: 35, zoom: 1.85 };
  if (preset === 'closeup_cucu') return { x: -430, y: 35, zoom: 1.85 };
  return { x: 0, y: 0, zoom: 1.0 };
}

export const SaungStudioSvg: React.FC<SaungStudioSvgProps> = ({
  frame,
  fps,
  isVertical,
  cameraPreset,
  prevCameraPreset,
  cameraTransitionProg = 1,
  abah,
  cucu,
  inputAt,
  idPrefix = 'saung',
}) => {
  const tSec = frame / Math.max(1, fps);
  const fromCoords = getCoordsForPreset(prevCameraPreset ?? cameraPreset, isVertical);
  const toCoords = getCoordsForPreset(cameraPreset, isVertical);
  const eased = interpolate(cameraTransitionProg, [0, 1], [0, 1], {
    easing: Easing.inOut(Easing.cubic),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const panX = interpolate(eased, [0, 1], [fromCoords.x, toCoords.x]);
  const panY = interpolate(eased, [0, 1], [fromCoords.y, toCoords.y]);
  const zoom = interpolate(eased, [0, 1], [fromCoords.zoom, toCoords.zoom]);

  const layerTransform = (factor: number) =>
    `translate(${(960 + panX * factor).toFixed(2)}, ${(540 + panY * factor).toFixed(2)}) scale(${zoom.toFixed(4)}) translate(-960, -540)`;

  const abahBlend = getBlendedArm(true, frame, fps, (t) => (inputAt ? inputAt(t).abah : abah));
  const cucuBlend = getBlendedArm(false, frame, fps, (t) => (inputAt ? inputAt(t).cucu : cucu));
  const holdW = (w?: Partial<Record<ArmPose, number>>) => w?.hold_mug ?? 0;
  const abahMugOpacity = 1 - holdW(abahBlend.arm.poseWeights);
  const cucuMugOpacity = 1 - holdW(cucuBlend.arm.poseWeights);

  return (
    <svg
      viewBox="0 0 1920 1080"
      width="100%"
      height="100%"
      preserveAspectRatio={isVertical ? 'xMidYMid slice' : 'xMidYMid meet'}
      style={{ overflow: 'hidden', display: 'block' }}
    >
      <SaungSvgDefs idPrefix={idPrefix} />

      {/* Layer 1: Sunset & Sawah Terasering (0.28x parallax) */}
      <g transform={layerTransform(0.28)}>
        <SaungFarSceneryLayer tSec={tSec} idPrefix={idPrefix} />
      </g>

      {/* Layer 2: Saung Bambu 1-Point Perspective (0.94x parallax) */}
      <g transform={layerTransform(0.94)}>
        <SaungStructureLayer tSec={tSec} idPrefix={idPrefix} />
        <SaungLightShafts tSec={tSec} idPrefix={idPrefix} />
      </g>

      {/* Layer 3: Karakter & Kursi Rotan (1.00x main anchor) */}
      <g transform={layerTransform(1.0)}>
        <AbahSvgRig
          frame={frame}
          fps={fps}
          isSpeaking={abah.isSpeaking}
          viseme={abah.viseme}
          emotion={abah.emotion}
          gimmick={abah.gimmick}
          arm={abahBlend.arm}
          speakWeight={abahBlend.speakWeight}
          idPrefix={idPrefix}
        />
        <CucuSvgRig
          frame={frame}
          fps={fps}
          isSpeaking={cucu.isSpeaking}
          viseme={cucu.viseme}
          emotion={cucu.emotion}
          gimmick={cucu.gimmick}
          arm={cucuBlend.arm}
          speakWeight={cucuBlend.speakWeight}
          idPrefix={idPrefix}
        />
      </g>

      {/* Layer 4: Meja Kayu, Mic, Gorengan, Teh (1.07x foreground parallax) */}
      <g transform={layerTransform(1.07)}>
        <SaungForegroundLayer
          tSec={tSec}
          abahMugOpacity={abahMugOpacity}
          cucuMugOpacity={cucuMugOpacity}
          idPrefix={idPrefix}
        />
      </g>

      <SaungVignette idPrefix={idPrefix} />
    </svg>
  );
};
