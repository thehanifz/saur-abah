import React, { useMemo } from 'react';
import {
  AbsoluteFill,
  Audio,
  Sequence,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { computeSipReactions, getSipReactionAt } from '../components/studio/hostPose';
import {
  SaungStudioSvg,
  type StudioCameraPreset,
} from '../components/studio/SaungStudioSvg';
import { resolveMediaSrc } from '../media';
import { getActiveSubtitleText } from '../subtitles';
import { buildSubtitleBoxStyle, DESIGN_RADII, FONT_STACK, SAFE_AREA } from '../theme';
import type { SceneDialogueSegment, SceneRenderProps, VisemeCode, VisemeCue } from '../types';

const EMPHASIS_EMOTIONS = new Set([
  'complaining',
  'surprised',
  'mischievous',
  'punchline',
  'closing',
]);

function getTargetCameraAt(
  segments: SceneDialogueSegment[],
  tSec: number,
  camera: string,
  cameraMode?: string
): StudioCameraPreset {
  if (cameraMode === 'fixed') {
    return camera === 'closeup_abah' || camera === 'closeup_cucu' ? camera : 'wide';
  }

  const active = segments.find((s) => tSec >= s.startSec && tSec <= s.endSec);
  const nearest =
    active ??
    segments.reduce<SceneDialogueSegment | undefined>((best, segment) => {
      if (!best) return segment;
      const distance = (candidate: SceneDialogueSegment) =>
        tSec < candidate.startSec
          ? candidate.startSec - tSec
          : tSec > candidate.endSec
            ? tSec - candidate.endSec
            : 0;
      return distance(segment) < distance(best) ? segment : best;
    }, undefined);

  // Explicit per-line framing always wins over automatic speaker locking.
  if (active?.camera_focus === 'wide') return 'wide';
  if (active?.camera_focus === 'closeup_abah' || active?.camera_focus === 'closeup_cucu') {
    return active.camera_focus;
  }

  // Follow the active speaker and hold the nearest speaker during dialogue gaps.
  if (cameraMode === 'speaker_locked' || camera === 'speaker_locked') {
    if (!nearest) return 'wide';
    return nearest.speaker === 'abah' ? 'closeup_abah' : 'closeup_cucu';
  }

  if (!active) return 'wide';
  const emotion = (active.emotion || 'neutral').trim().toLowerCase();
  if (EMPHASIS_EMOTIONS.has(emotion)) {
    return active.speaker === 'abah' ? 'closeup_abah' : 'closeup_cucu';
  }
  return 'wide';
}

function getActiveViseme(cues: VisemeCue[], localSec: number): VisemeCode {
  for (const cue of cues) {
    if (localSec >= cue.start && localSec <= cue.end) {
      return cue.value;
    }
  }
  return 'X';
}

export const StudioPodcastScene: React.FC<SceneRenderProps> = ({
  episode_title,
  camera,
  camera_mode,
  durationSec,
  sfxInPublicPath,
  segments,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const isVertical = width < height;
  const currentSec = frame / fps;

  const activeSegment = segments.find(
    (s) => currentSec >= s.startSec && currentSec <= s.endSec
  );

  const sipReactions = useMemo(() => computeSipReactions(segments), [segments]);
  const followsSpeaker =
    isVertical || (camera_mode !== 'fixed' && (camera_mode === 'speaker_locked' || camera === 'speaker_locked'));

  const effectiveDefaultPreset = (tSec: number): StudioCameraPreset => {
    // Selingan reaksi: kamera pindah sebentar ke pendengar yang sedang menyeruput teh.
    const sip = followsSpeaker ? getSipReactionAt(sipReactions, tSec) : undefined;
    if (sip) return sip.host === 'abah' ? 'closeup_abah' : 'closeup_cucu';
    if (isVertical) {
      const active = segments.find((s) => tSec >= s.startSec && tSec <= s.endSec);
      if (active) return active.speaker === 'abah' ? 'closeup_abah' : 'closeup_cucu';
      const upcomingOrPrev =
        segments.find((s) => s.startSec >= tSec) ?? segments[segments.length - 1];
      if (upcomingOrPrev) {
        return upcomingOrPrev.speaker === 'abah' ? 'closeup_abah' : 'closeup_cucu';
      }
      return 'wide';
    }
    return getTargetCameraAt(segments, tSec, camera, camera_mode);
  };

  // Deterministic camera tracking: hard cut antar close-up, ease 9 frame dari/ke wide
  const transitionFrames = 9;
  let activePreset = effectiveDefaultPreset(0);
  let prevPreset = activePreset;
  let transFrame = transitionFrames;
  let shotStartFrame = 0;
  for (let fi = 0; fi <= frame; fi += 1) {
    const preset = effectiveDefaultPreset(fi / fps);
    if (preset !== activePreset) {
      prevPreset = activePreset;
      activePreset = preset;
      transFrame = prevPreset !== 'wide' && preset !== 'wide' ? transitionFrames : 0;
      shotStartFrame = fi;
    }
    if (transFrame < transitionFrames) {
      transFrame += 1;
    }
  }
  const cameraTransitionProg = Math.min(1, transFrame / transitionFrames);

  const abahViseme: VisemeCode =
    activeSegment?.speaker === 'abah'
      ? getActiveViseme(activeSegment.visemes, currentSec - activeSegment.startSec)
      : 'X';

  const cucuViseme: VisemeCode =
    activeSegment?.speaker === 'cucu'
      ? getActiveViseme(activeSegment.visemes, currentSec - activeSegment.startSec)
      : 'X';

  return (
    <AbsoluteFill style={{ backgroundColor: '#1d1410', overflow: 'hidden' }}>
      {/* Soft intro bridge SFX when returning to Saung */}
      {sfxInPublicPath && (
        <Sequence from={0} durationInFrames={Math.round(1.6 * fps)}>
          <Audio src={resolveMediaSrc(sfxInPublicPath)} volume={0.14} />
        </Sequence>
      )}
      {/* Audio tracks */}
      {(() => {
        const isSharedSceneAudio =
          segments.length > 1 &&
          segments.every((s, i) => (i === 0 ? s.playAudio !== false : s.playAudio === false));
        const sharedDurFrames = Math.max(
          1,
          Math.round((durationSec || segments[segments.length - 1]?.endSec || durationInFrames / fps) * fps)
        );
        return segments
          .filter((seg) => seg.playAudio !== false && Boolean(seg.audioPublicPath))
          .map((seg) => {
            const fromFrame = Math.max(0, Math.round(seg.startSec * fps));
            const durFrames = isSharedSceneAudio
              ? sharedDurFrames
              : Math.max(1, Math.round((seg.endSec - seg.startSec) * fps));
            return (
              <Sequence key={seg.line_id} from={fromFrame} durationInFrames={durFrames}>
                <Audio
                  src={resolveMediaSrc(seg.audioPublicPath)}
                  startFrom={Math.max(0, Math.round((seg.audioOffsetSec ?? 0) * fps))}
                />
              </Sequence>
            );
          });
      })()}

      {/* 4-Layer Parallax Saung Studio & Illustrated Abah/Cucu Stage */}
      <div style={{ position: 'absolute', inset: 0 }}>
        <SaungStudioSvg
          frame={frame}
          fps={fps}
          isVertical={isVertical}
          cameraPreset={activePreset}
          prevCameraPreset={prevPreset}
          cameraTransitionProg={cameraTransitionProg}
          abahViseme={abahViseme}
          cucuViseme={cucuViseme}
          segments={segments}
          shotSec={(frame - shotStartFrame) / fps}
          idPrefix="studio"
        />
      </div>

      {/* Subtle episode badge top-left inside 5% safe area */}
      <div
        style={{
          position: 'absolute',
          top: isVertical ? 60 : SAFE_AREA.marginY,
          left: isVertical ? 48 : SAFE_AREA.marginX,
          backgroundColor: 'rgba(24, 16, 12, 0.78)',
          border: '1.5px solid rgba(246, 213, 159, 0.34)',
          borderRadius: DESIGN_RADII.sm,
          padding: '10px 20px',
          color: '#F6D59F',
          fontFamily: FONT_STACK,
          fontSize: 20,
          fontWeight: 700,
          letterSpacing: '0.02em',
        }}
      >
        {episode_title}
      </div>

      {/* Active dialogue subtitle (DESIGN.md typography & safe area) */}
      {(() => {
        const subText = getActiveSubtitleText(activeSegment, currentSec);
        if (!subText) return null;
        return <div style={buildSubtitleBoxStyle(isVertical)}>{subText}</div>;
      })()}
    </AbsoluteFill>
  );
};
