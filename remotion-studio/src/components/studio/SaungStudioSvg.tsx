import React, { useMemo } from 'react';
import { Easing, interpolate } from 'remotion';
import type { VisemeCode } from '../../types';
import { HostIllustration } from './HostIllustration';
import {
  computeSipReactions,
  findActiveSegment,
  getHostPose,
  isHoldingCup,
  type HostSegment,
} from './hostPose';
import {
  SaungAir,
  SaungBackdrop,
  SaungDefs,
  SaungMics,
  SaungTableCups,
  SaungVignette,
} from './SaungIllustration';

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
  // Bingkai lebar 16:9: dekat sedikit agar ujung bawah ilustrasi karakter berada di luar layar
  return { x: 0, y: 52, zoom: 1.12 };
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

  const worldTransform = `translate(${(960 + panX).toFixed(2)}, ${(540 + panY).toFixed(2)}) scale(${zoom.toFixed(4)}) translate(-960, -540)`;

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
      <SaungDefs idPrefix={idPrefix} />
      <g transform={worldTransform}>
        <SaungBackdrop tSec={tSec} idPrefix={idPrefix} />
        <SaungTableCups tSec={tSec} abah={!isHoldingCup(abahPose)} cucu={!isHoldingCup(cucuPose)} />
        <HostIllustration who="abah" frame={frame} fps={fps} viseme={abahViseme} pose={abahPose} />
        <HostIllustration who="cucu" frame={frame} fps={fps} viseme={cucuViseme} pose={cucuPose} />
        <SaungMics idPrefix={idPrefix} />
        <SaungAir tSec={tSec} />
      </g>
      <SaungVignette idPrefix={idPrefix} />
    </svg>
  );
};
