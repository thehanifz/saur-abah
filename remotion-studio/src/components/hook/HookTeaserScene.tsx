import React from 'react';
import { AbsoluteFill, Sequence, useCurrentFrame, useVideoConfig } from 'remotion';
import type { HookTeaserClip, SceneRenderProps } from '../../types';

const DRAMATIC_EMOTIONS = new Set([
  'surprised',
  'punchline',
  'complaining',
  'mischievous',
  'laughing',
  'curious',
]);

export const MAX_HOOK_TOTAL_SEC = 10.0;
const MAX_HOOK_CLIP_SEC = 5.5;
const MIN_HOOK_CLIP_SEC = 1.5;
const MAX_HOOK_CLIPS = 2;

interface HookCandidate {
  sceneIndex: number;
  scene: SceneRenderProps;
  startSec: number;
  durationSec: number;
  score: number;
}

/**
 * Pilih otomatis 1–2 potongan dialog inti cerita (climax/story) untuk cold-open B&W.
 * Total durasi dijamin <= 10.0 detik. Mengembalikan [] jika episode hanya 1 scene
 * atau sudah memiliki scene hook eksplisit dengan hook_source_scene_id.
 */
export function selectAutoHookClips(
  scenes: readonly SceneRenderProps[],
  maxTotalSec = MAX_HOOK_TOTAL_SEC
): HookTeaserClip[] {
  if (scenes.length < 2) return [];
  const hasExplicitHook = scenes.some(
    (s) => s.scene_role === 'hook' && Boolean(s.hook_source_scene_id)
  );
  if (hasExplicitHook) return [];

  const candidates: HookCandidate[] = [];
  scenes.forEach((scene, sceneIndex) => {
    if (sceneIndex === 0 || scene.scene_role === 'closing' || scene.scene_role === 'intro') {
      return;
    }
    const segs = scene.segments || [];
    segs.forEach((seg, segIndex) => {
      const startSec = Math.max(0, Number(seg.startSec) || 0);
      const rawDur = Number(seg.endSec) - startSec;
      if (!Number.isFinite(rawDur) || rawDur < MIN_HOOK_CLIP_SEC) return;

      const emo = String(seg.emotion || '').trim().toLowerCase();
      let score = 0;
      if (scene.scene_role === 'climax') score += 4;
      if (DRAMATIC_EMOTIONS.has(emo)) score += 3;
      if (scene.type === 'motion_graphic') score += 1;
      if (rawDur >= 2.0 && rawDur <= MAX_HOOK_CLIP_SEC) score += 1;
      // Tie-breaker: prefer middle/later dramatic beats slightly without mutating order unfairly
      score += Math.min(0.4, segIndex * 0.02 + sceneIndex * 0.05);

      candidates.push({
        sceneIndex,
        scene,
        startSec,
        durationSec: Math.min(rawDur, MAX_HOOK_CLIP_SEC),
        score,
      });
    });
  });

  if (candidates.length === 0) return [];
  candidates.sort((a, b) => b.score - a.score || a.sceneIndex - b.sceneIndex || a.startSec - b.startSec);

  const chosen: HookCandidate[] = [];
  let remaining = Math.max(MIN_HOOK_CLIP_SEC, maxTotalSec);

  const tryPick = (cand: HookCandidate) => {
    if (chosen.length >= MAX_HOOK_CLIPS || remaining < MIN_HOOK_CLIP_SEC) return;
    const dur = Math.min(cand.durationSec, remaining);
    if (dur < MIN_HOOK_CLIP_SEC) return;
    chosen.push({ ...cand, durationSec: Number(dur.toFixed(3)) });
    remaining = Number((remaining - dur).toFixed(3));
  };

  // Utamakan 2 klip dari scene berbeda dulu agar teaser lebih dinamis.
  tryPick(candidates[0]);
  const diffScene = candidates.find((c) => c.scene.scene_id !== chosen[0]?.scene.scene_id);
  if (diffScene) {
    tryPick(diffScene);
  } else {
    const second = candidates.find(
      (c) =>
        !(c.scene.scene_id === chosen[0]?.scene.scene_id && Math.abs(c.startSec - chosen[0].startSec) < 0.1)
    );
    if (second) tryPick(second);
  }

  return chosen.map((c) => ({
    sourceSceneId: c.scene.scene_id,
    startSec: c.startSec,
    durationSec: c.durationSec,
    scene: c.scene,
  }));
}

/** Bentuk props virtual scene cold-open hook (dipakai live preview & Remotion render). */
export function buildHookTeaserSceneProps(
  clips: HookTeaserClip[],
  base: Pick<SceneRenderProps, 'episode_id' | 'episode_title' | 'resolution'>
): SceneRenderProps {
  const totalDur = Number(
    clips.reduce((acc, c) => acc + Math.max(0.5, c.durationSec), 0).toFixed(3)
  );
  return {
    episode_id: base.episode_id,
    episode_title: base.episode_title,
    resolution: base.resolution,
    scene_id: 'hook',
    type: 'motion_graphic',
    scene_role: 'hook',
    isHookTeaser: true,
    hookClips: clips,
    camera: 'wide',
    durationSec: Math.min(MAX_HOOK_TOTAL_SEC, totalDur),
    visual_props: {},
    segments: [],
  };
}

export interface HookTeaserSceneProps extends SceneRenderProps {
  renderScene: (props: SceneRenderProps) => React.ReactNode;
}

/**
 * Cold-open teaser hitam-putih polos + flash transisi putih/krem polos antar klip & keluar ke s01.
 * Ringan di LXC 2-core: hanya memakai CSS grayscale, radial vignette, dan overlay opacity.
 */
export const HookTeaserScene: React.FC<HookTeaserSceneProps> = ({
  hookClips = [],
  durationSec,
  renderScene,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const timeline = hookClips.reduce<Array<{ clip: HookTeaserClip; from: number; dur: number; startOffset: number }>>(
    (acc, clip) => {
      const from = acc.length === 0 ? 0 : acc[acc.length - 1].from + acc[acc.length - 1].dur;
      const dur = Math.max(12, Math.round(clip.durationSec * fps));
      const startOffset = Math.max(0, Math.round(clip.startSec * fps));
      acc.push({ clip, from, dur, startOffset });
      return acc;
    },
    []
  );

  const totalFrames =
    timeline.length > 0
      ? timeline[timeline.length - 1].from + timeline[timeline.length - 1].dur
      : Math.max(24, Math.round(durationSec * fps));

  // Hitung opacity flash di batas antar-klip dan saat keluar menuju s01 berwarna.
  let flashOpacity = 0;
  for (let i = 0; i < timeline.length - 1; i += 1) {
    const cut = timeline[i].from + timeline[i].dur;
    const distBefore = cut - frame;
    const distAfter = frame - cut;
    if (distBefore > 0 && distBefore <= 2) {
      flashOpacity = Math.max(flashOpacity, ((3 - distBefore) / 3) * 0.88);
    } else if (distAfter >= 0 && distAfter < 4) {
      flashOpacity = Math.max(flashOpacity, ((4 - distAfter) / 4) * 0.88);
    }
  }
  const endRemain = totalFrames - frame;
  if (endRemain >= 0 && endRemain <= 4) {
    flashOpacity = Math.max(flashOpacity, ((5 - endRemain) / 5) * 0.94);
  }

  // Fade-in singkat dari gelap di awal frame 0..3.
  const openDarkOpacity = frame < 4 ? ((4 - frame) / 4) * 0.55 : 0;

  return (
    <AbsoluteFill style={{ backgroundColor: '#11100f', overflow: 'hidden' }}>
      <AbsoluteFill
        style={{
          filter: 'grayscale(1) contrast(1.14) brightness(0.94)',
        }}
      >
        {timeline.map(({ clip, from, dur, startOffset }, idx) => (
          <Sequence key={`${clip.sourceSceneId}-${idx}`} from={from} durationInFrames={dur}>
            <Sequence from={-startOffset} durationInFrames={startOffset + dur}>
              {renderScene({
                ...clip.scene,
                isHookTeaser: false,
                hookClips: undefined,
              })}
            </Sequence>
          </Sequence>
        ))}
      </AbsoluteFill>

      {/* Vignette gelap halus agar fokus teaser B&W lebih dramatis */}
      <AbsoluteFill
        style={{
          pointerEvents: 'none',
          background:
            'radial-gradient(ellipse at center, rgba(0,0,0,0) 52%, rgba(0,0,0,0.48) 100%)',
        }}
      />

      {openDarkOpacity > 0.01 && (
        <AbsoluteFill
          style={{
            pointerEvents: 'none',
            backgroundColor: '#0f0b08',
            opacity: openDarkOpacity,
          }}
        />
      )}

      {flashOpacity > 0.01 && (
        <AbsoluteFill
          style={{
            pointerEvents: 'none',
            backgroundColor: '#FAF4EA',
            opacity: flashOpacity,
          }}
        />
      )}
    </AbsoluteFill>
  );
};
