import React, { useMemo } from 'react';
import { Easing, interpolate } from 'remotion';
import type { VisemeCode } from '../../types';
import { AbahSvgRig } from './AbahSvgRig';
import { CucuSvgRig } from './CucuSvgRig';
import {
  computeSipReactions,
  findActiveSegment,
  getHostPose,
  isHoldingCup,
  type HostSegment,
} from './hostPose';
import {
  SaungFarSceneryLayer,
  SaungLightShafts,
  SaungVignette,
  SaungForegroundLayer,
  SaungStructureLayer,
  SaungSvgDefs,
} from './SaungBackdropLayers';

export type StudioCameraPreset = 'wide' | 'closeup_abah' | 'closeup_cucu';

interface SaungStudioSvgProps {
  frame: number;
  fps: number;
  isVertical: boolean;
  cameraPreset: StudioCameraPreset;
  prevCameraPreset?: StudioCameraPreset;
  cameraTransitionProg?: number;
  abahViseme: VisemeCode;
  cucuViseme: VisemeCode;
  /** Seluruh baris dialog scene; menentukan gestur, ekspresi, dan selingan minum teh. */
  segments?: readonly HostSegment[];
  /** Detik sejak shot kamera ini dimulai (untuk dorongan zoom pelan). */
  shotSec?: number;
  idPrefix?: string;
}

function getCoordsForPreset(
  preset: StudioCameraPreset,
  isVertical: boolean
): { x: number; y: number; zoom: number } {
  if (isVertical) {
    // 1080x1920 slice framing: center Abah (~480) or Cucu (~1445) cleanly above bottom subtitle
    if (preset === 'closeup_abah') return { x: 660, y: 12, zoom: 1.38 };
    // Ujang sedikit lebih lebar & digeser agar tangan yang bergestur ke kiri tetap masuk bingkai
    if (preset === 'closeup_cucu') return { x: -494, y: 12, zoom: 1.25 };
    return { x: 0, y: 0, zoom: 1.0 };
  }
  if (preset === 'closeup_abah') return { x: 430, y: 35, zoom: 1.85 };
  if (preset === 'closeup_cucu') return { x: -430, y: 35, zoom: 1.85 };
  return { x: 0, y: 0, zoom: 1.0 };
}

const NO_SEGMENTS: readonly HostSegment[] = [];

export const SaungStudioSvg: React.FC<SaungStudioSvgProps> = ({
  frame,
  fps,
  isVertical,
  cameraPreset,
  prevCameraPreset,
  cameraTransitionProg = 1,
  abahViseme,
  cucuViseme,
  segments = NO_SEGMENTS,
  shotSec = 0,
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
  const push = 1 + 0.01 * Math.min(8, Math.max(0, shotSec));
  const zoom = interpolate(eased, [0, 1], [fromCoords.zoom, toCoords.zoom]) * push;

  const layerTransform = (factor: number) =>
    `translate(${(960 + panX * factor).toFixed(2)}, ${(540 + panY * factor).toFixed(2)}) scale(${zoom.toFixed(4)}) translate(-960, -540)`;

  const reactions = useMemo(() => computeSipReactions(segments), [segments]);
  const activeSegment = findActiveSegment(segments, tSec);
  const abahPose = getHostPose('abah', activeSegment, reactions, tSec, isVertical);
  const cucuPose = getHostPose('cucu', activeSegment, reactions, tSec, isVertical);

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
        <AbahSvgRig frame={frame} fps={fps} viseme={abahViseme} pose={abahPose} idPrefix={idPrefix} />
        <CucuSvgRig frame={frame} fps={fps} viseme={cucuViseme} pose={cucuPose} idPrefix={idPrefix} />
      </g>

      {/* Layer 4: Meja Kayu, Mic, Gorengan, Teh (1.07x foreground parallax) */}
      <g transform={layerTransform(1.07)}>
        <SaungForegroundLayer
          tSec={tSec}
          abahMugOpacity={isHoldingCup(abahPose) ? 0 : 1}
          cucuMugOpacity={isHoldingCup(cucuPose) ? 0 : 1}
          idPrefix={idPrefix}
        />
      </g>

      <SaungVignette idPrefix={idPrefix} />
    </svg>
  );
};
