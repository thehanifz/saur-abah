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

export const MAX_HOOK_TOTAL_SEC = 20.0;
const MAX_HOOK_CLIP_SEC = 10.0;
const MIN_HOOK_CLIP_SEC = 1.5;
const MAX_HOOK_CLIPS = 2;
export const HOOK_GAP_SEC = 1.0;
export const HOOK_OUTRO_PAD_SEC = 1.0;

interface HookCandidate {
  sceneIndex: number;
  scene: SceneRenderProps;
  startSec: number;
  durationSec: number;
  score: number;
}

/** Ambil baris `hookLineIds` utuh sesuai urutan manifest; baris yang tak muat dilewati. */
function selectManualHookClips(
  scenes: readonly SceneRenderProps[],
  hookLineIds: readonly string[],
  maxTotalSec: number
): HookTeaserClip[] {
  const clips: HookTeaserClip[] = [];
  for (const lineId of hookLineIds.slice(0, MAX_HOOK_CLIPS)) {
    const scene = scenes.find((s) => s.segments.some((seg) => seg.line_id === lineId));
    const seg = scene?.segments.find((s) => s.line_id === lineId);
    if (!scene || !seg) continue;
    const startSec = Math.max(0, Number(seg.startSec) || 0);
    const clip: HookTeaserClip = {
      sourceSceneId: scene.scene_id,
      startSec: Number(startSec.toFixed(3)),
      durationSec: Number((Number(seg.endSec) - startSec).toFixed(3)),
      scene,
    };
    if (clip.durationSec > 0 && computeHookTotalDurationSec([...clips, clip]) <= maxTotalSec) {
      clips.push(clip);
    }
  }
  return clips;
}

/**
 * Pilih otomatis 1–2 baris dialog UTUH inti cerita (climax/story) untuk cold-open B&W.
 * Tidak pernah memotong kalimat di tengah; menambahkan jeda 1.0s antar-klip dan 1.0s
 * sebelum masuk ke s01. Total durasi (termasuk jeda) dijamin <= 20.0 detik.
 * `hookLineIds` dari manifest menggantikan pemilihan otomatis.
 */
export function selectAutoHookClips(
  scenes: readonly SceneRenderProps[],
  hookLineIds: readonly string[] = [],
  maxTotalSec = MAX_HOOK_TOTAL_SEC
): HookTeaserClip[] {
  if (scenes.length < 2) return [];
  const hasExplicitHook = scenes.some(
    (s) => s.scene_role === 'hook' && Boolean(s.hook_source_scene_id)
  );
  if (hasExplicitHook) return [];
  if (hookLineIds.length > 0) return selectManualHookClips(scenes, hookLineIds, maxTotalSec);

  const candidates: HookCandidate[] = [];
  scenes.forEach((scene, sceneIndex) => {
    if (sceneIndex === 0 || scene.scene_role === 'closing' || scene.scene_role === 'intro') {
      return;
    }
    const segs = scene.segments || [];
    segs.forEach((seg, segIndex) => {
      const startSec = Math.max(0, Number(seg.startSec) || 0);
      const rawDur = Number(seg.endSec) - startSec;
      // Hanya ambil baris dialog UTUH yang muat <= MAX_HOOK_CLIP_SEC (anti-potong kalimat).
      if (!Number.isFinite(rawDur) || rawDur < MIN_HOOK_CLIP_SEC || rawDur > MAX_HOOK_CLIP_SEC) {
        return;
      }

      const emo = String(seg.emotion || '').trim().toLowerCase();
      let score = 0;
      if (DRAMATIC_EMOTIONS.has(emo)) score += 5;
      if (scene.scene_role === 'climax') score += 2;
      if (scene.type === 'motion_graphic') score += 1;
      if (rawDur <= 6.5) score += 2;
      else if (rawDur <= 8.0) score += 1;
      score += Math.min(0.4, segIndex * 0.02 + sceneIndex * 0.05);

      candidates.push({
        sceneIndex,
        scene,
        startSec: Number(startSec.toFixed(3)),
        durationSec: Number(rawDur.toFixed(3)),
        score,
      });
    });
  });

  if (candidates.length === 0) return [];
  candidates.sort((a, b) => b.score - a.score || a.sceneIndex - b.sceneIndex || a.startSec - b.startSec);

  const chosen: HookCandidate[] = [];
  let speechBudget = Math.max(MIN_HOOK_CLIP_SEC, maxTotalSec - HOOK_OUTRO_PAD_SEC);

  const tryPick = (cand: HookCandidate) => {
    if (chosen.length >= MAX_HOOK_CLIPS) return;
    const needed = cand.durationSec + (chosen.length > 0 ? HOOK_GAP_SEC : 0);
    if (needed > speechBudget) return;
    chosen.push(cand);
    speechBudget = Number((speechBudget - needed).toFixed(3));
  };

  // Pilih kandidat terbaik yang muat utuh, lalu cari kandidat kedua dari scene berbeda (jika muat).
  for (const cand of candidates) {
    if (chosen.length === 0) {
      tryPick(cand);
      continue;
    }
    if (cand.scene.scene_id !== chosen[0].scene.scene_id) {
      tryPick(cand);
      if (chosen.length >= MAX_HOOK_CLIPS) break;
    }
  }
  if (chosen.length === 1) {
    for (const cand of candidates) {
      const same =
        cand.scene.scene_id === chosen[0].scene.scene_id &&
        Math.abs(cand.startSec - chosen[0].startSec) < 0.1;
      if (!same) {
        tryPick(cand);
        if (chosen.length >= MAX_HOOK_CLIPS) break;
      }
    }
  }

  // Urutkan kronologis agar alur konflik muncul sebelum klimaks/reaksi.
  chosen.sort((a, b) => a.sceneIndex - b.sceneIndex || a.startSec - b.startSec);

  return chosen.map((c) => ({
    sourceSceneId: c.scene.scene_id,
    startSec: c.startSec,
    durationSec: c.durationSec,
    scene: c.scene,
  }));
}

/** Hitung total durasi hook termasuk jeda antar-klip (1.0s) dan jeda keluar ke s01 (1.0s). */
export function computeHookTotalDurationSec(clips: readonly HookTeaserClip[]): number {
  if (clips.length === 0) return 0;
  const speech = clips.reduce((acc, c) => acc + Math.max(0.5, c.durationSec), 0);
  const gaps = Math.max(0, clips.length - 1) * HOOK_GAP_SEC;
  return Number((speech + gaps + HOOK_OUTRO_PAD_SEC).toFixed(3));
}

/** Bentuk props virtual scene cold-open hook (dipakai live preview & Remotion render). */
export function buildHookTeaserSceneProps(
  clips: HookTeaserClip[],
  base: Pick<SceneRenderProps, 'episode_id' | 'episode_title' | 'resolution'>
): SceneRenderProps {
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
    durationSec: Math.min(MAX_HOOK_TOTAL_SEC, computeHookTotalDurationSec(clips)),
    visual_props: {},
    segments: [],
  };
}

export interface HookTeaserSceneProps extends SceneRenderProps {
  renderScene: (props: SceneRenderProps) => React.ReactNode;
}

/**
 * Cold-open teaser hitam-putih polos + jeda hening 1.0s antar-klip & sebelum s01 + flash #FAF4EA.
 * Ringan di LXC 2-core: hanya memakai CSS grayscale, radial vignette, dan overlay opacity.
 */
export const HookTeaserScene: React.FC<HookTeaserSceneProps> = ({
  hookClips = [],
  durationSec,
  renderScene,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const gapFrames = Math.round(HOOK_GAP_SEC * fps);
  const outroPadFrames = Math.round(HOOK_OUTRO_PAD_SEC * fps);

  const timeline = hookClips.reduce<
    Array<{ clip: HookTeaserClip; from: number; dur: number; startOffset: number }>
  >((acc, clip, idx) => {
    const prev = acc[acc.length - 1];
    const from = idx === 0 ? 0 : prev.from + prev.dur + gapFrames;
    const dur = Math.max(12, Math.round(clip.durationSec * fps));
    const startOffset = Math.max(0, Math.round(clip.startSec * fps));
    acc.push({ clip, from, dur, startOffset });
    return acc;
  }, []);

  const totalFrames =
    timeline.length > 0
      ? timeline[timeline.length - 1].from + timeline[timeline.length - 1].dur + outroPadFrames
      : Math.max(24, Math.round(durationSec * fps));

  // Hitung flash polos di akhir tiap klip (masuk ke jeda gelap 1.0s) dan saat keluar ke s01.
  let flashOpacity = 0;
  for (let i = 0; i < timeline.length; i += 1) {
    const clipEnd = timeline[i].from + timeline[i].dur;
    const afterClip = frame - clipEnd;
    if (afterClip >= 0 && afterClip < 5) {
      flashOpacity = Math.max(flashOpacity, ((5 - afterClip) / 5) * 0.9);
    }
    if (i < timeline.length - 1) {
      const nextStart = timeline[i + 1].from;
      const beforeNext = nextStart - frame;
      if (beforeNext > 0 && beforeNext <= 4) {
        flashOpacity = Math.max(flashOpacity, ((5 - beforeNext) / 5) * 0.85);
      }
    }
  }
  const endRemain = totalFrames - frame;
  if (endRemain >= 0 && endRemain <= 5) {
    flashOpacity = Math.max(flashOpacity, ((6 - endRemain) / 6) * 0.94);
  }

  // Fade-in singkat dari gelap di frame 0..3.
  const openDarkOpacity = frame < 4 ? ((4 - frame) / 4) * 0.55 : 0;

  return (
    <AbsoluteFill style={{ backgroundColor: '#0f0b08', overflow: 'hidden' }}>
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
