import React from 'react';
import { Easing, interpolate } from 'remotion';
import type { ArmGimmick, VisemeCode } from '../../types';
import { AbahSvgRig } from './AbahSvgRig';
import { resolveArmGimmick } from './articulatedArm';
import { CucuSvgRig } from './CucuSvgRig';
import {
  SaungFarSceneryLayer,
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

interface SaungStudioSvgProps {
  frame: number;
  fps: number;
  isVertical: boolean;
  cameraPreset: StudioCameraPreset;
  prevCameraPreset?: StudioCameraPreset;
  cameraTransitionProg?: number;
  abah: SaungCharacterInput;
  cucu: SaungCharacterInput;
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

  const abahGimmick = resolveArmGimmick(abah.gimmick, abah.isSpeaking, abah.emotion, tSec);
  const cucuGimmick = resolveArmGimmick(cucu.gimmick, cucu.isSpeaking, cucu.emotion, tSec);
  const hideAbahMug = abahGimmick === 'sip_tea' && Math.sin(((tSec * 0.42) % 1) * Math.PI) > 0.25;
  const hideCucuMug = cucuGimmick === 'sip_tea' && Math.sin(((tSec * 0.42) % 1) * Math.PI) > 0.25;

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
      </g>

      {/* Layer 3: Karakter & Kursi Rotan (1.00x main anchor) */}
      <g transform={layerTransform(1.0)}>
        <AbahSvgRig
          frame={frame}
          fps={fps}
          isSpeaking={abah.isSpeaking}
          viseme={abah.viseme}
          emotion={abah.emotion}
          gimmick={abahGimmick}
          idPrefix={idPrefix}
        />
        <CucuSvgRig
          frame={frame}
          fps={fps}
          isSpeaking={cucu.isSpeaking}
          viseme={cucu.viseme}
          emotion={cucu.emotion}
          gimmick={cucuGimmick}
          idPrefix={idPrefix}
        />
      </g>

      {/* Layer 4: Meja Kayu, Mic, Gorengan, Teh (1.07x foreground parallax) */}
      <g transform={layerTransform(1.07)}>
        <SaungForegroundLayer
          tSec={tSec}
          hideAbahMug={hideAbahMug}
          hideCucuMug={hideCucuMug}
          idPrefix={idPrefix}
        />
      </g>
    </svg>
  );
};
