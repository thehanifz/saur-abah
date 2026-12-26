import React, { useMemo, useState } from 'react';
import { Player, type PlayerRef } from '@remotion/player';
import { AbsoluteFill, Sequence } from 'remotion';
import {
  buildHookTeaserSceneProps,
  selectAutoHookClips,
} from '../../../../remotion-studio/src/components/hook/HookTeaserScene';
import { SceneRouter } from '../../../../remotion-studio/src/SceneRouter';
import type { SceneRenderProps } from '../../../../remotion-studio/src/types';
import { useScreenWakeLock } from '../hooks/useScreenWakeLock';

interface FullEpisodeCompositionProps extends Record<string, unknown> {
  scenes: SceneRenderProps[];
  fps: number;
}

const FullEpisodeComposition: React.FC<FullEpisodeCompositionProps> = ({ scenes, fps }) => {
  let cursorFrame = 0;
  return (
    <AbsoluteFill style={{ backgroundColor: '#140f0c' }}>
      {scenes.map((scene, idx) => {
        const from = cursorFrame;
        const durationInFrames = Math.max(24, Math.round(scene.durationSec * fps));
        cursorFrame += durationInFrames;
        return (
          <Sequence key={`${scene.scene_id}-${idx}`} from={from} durationInFrames={durationInFrames}>
            <SceneRouter {...scene} />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};

interface EpisodePreviewPlayerProps {
  /** `hook_line_ids` dari manifest; kosong = cold-open dipilih otomatis. */
  hookLineIds?: readonly string[];
  episodeId: string;
  scenes: Array<SceneRenderProps & { fps?: number }>;
  resolution?: [number, number];
  selectedSceneId: string;
  onSelectScene: (sceneId: string) => void;
  viewMode: 'live' | 'video';
  onChangeViewMode: (mode: 'live' | 'video') => void;
  hasVideo: boolean;
  refreshNonce: number;
  expanded?: boolean;
}

export const EpisodePreviewPlayer: React.FC<EpisodePreviewPlayerProps> = ({
  episodeId,
  scenes,
  resolution,
  selectedSceneId,
  onSelectScene,
  viewMode,
  onChangeViewMode,
  hasVideo,
  refreshNonce,
  expanded = false,
  hookLineIds,
}) => {
  const [player, setPlayer] = useState<PlayerRef | null>(null);
  useScreenWakeLock(player);

  const fps = scenes[0]?.fps || 24;
  const compW =
    Array.isArray(resolution) && Number(resolution[0]) > 0 ? Number(resolution[0]) : 1920;
  const compH =
    Array.isArray(resolution) && Number(resolution[1]) > 0 ? Number(resolution[1]) : 1080;
  const isVertical = compW < compH;

  const displayScenes = useMemo(() => {
    const autoClips = selectAutoHookClips(scenes, hookLineIds);
    if (autoClips.length === 0) return scenes;
    const hookScene = buildHookTeaserSceneProps(autoClips, {
      episode_id: episodeId,
      episode_title: scenes[0]?.episode_title || '',
      resolution: [compW, compH],
    });
    return [hookScene, ...scenes];
  }, [scenes, episodeId, compW, compH, hookLineIds]);

  const activeScene = useMemo(() => {
    if (selectedSceneId === 'all') return null;
    return displayScenes.find((s) => s.scene_id === selectedSceneId) ?? displayScenes[0] ?? null;
  }, [displayScenes, selectedSceneId]);

  const totalFrames = useMemo(() => {
    if (selectedSceneId !== 'all' && activeScene) {
      return Math.max(24, Math.round(activeScene.durationSec * fps));
    }
    const sum = displayScenes.reduce(
      (acc, s) => acc + Math.max(24, Math.round(s.durationSec * fps)),
      0
    );
    return Math.max(24, sum);
  }, [displayScenes, activeScene, selectedSceneId, fps]);

  return (
    <div className="preview-section">
      <div className="preview-toolbar">
        <div className="scene-pills-row">
          <button
            type="button"
            className={`pill-btn ${viewMode === 'live' ? 'active' : ''}`}
            onClick={() => onChangeViewMode('live')}
          >
            Pratinjau Langsung
          </button>
          <button
            type="button"
            className={`pill-btn ${viewMode === 'video' ? 'active' : ''}`}
            disabled={!hasVideo}
            onClick={() => onChangeViewMode('video')}
          >
            Video Final (.mp4) {hasVideo ? '' : '· Belum Ada'}
          </button>
        </div>

        {viewMode === 'live' && scenes.length > 0 && (
          <div className="scene-selector-strip" aria-label="Navigasi Scene">
            <button
              type="button"
              className={`pill-btn ${selectedSceneId === 'all' ? 'active' : ''}`}
              onClick={() => onSelectScene('all')}
            >
              Semua ({displayScenes.length})
            </button>
            {displayScenes.map((sc) => (
              <button
                key={sc.scene_id}
                type="button"
                className={`pill-btn ${selectedSceneId === sc.scene_id ? 'active' : ''}`}
                onClick={() => onSelectScene(sc.scene_id)}
              >
                {sc.isHookTeaser
                  ? `hook · B&W (${sc.durationSec.toFixed(0)}d)`
                  : `${sc.scene_id} · ${sc.type === 'studio_podcast' ? 'Studio' : 'Motion'} (${sc.durationSec.toFixed(0)}d)`}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="player-stage-wrap">
        <div
          className={`player-frame-bounded ${isVertical ? 'vertical' : 'landscape'} ${expanded ? 'expanded' : ''}`}
        >
          {viewMode === 'video' && hasVideo ? (
            <video
              key={`mp4-${episodeId}-${refreshNonce}`}
              src={`/api/episodes/${encodeURIComponent(episodeId)}/video?v=${refreshNonce}`}
              controls
              style={{ width: '100%', height: '100%', backgroundColor: '#000' }}
            />
          ) : scenes.length === 0 ? (
            <div className="empty-player">Belum ada scene di naskah episode ini.</div>
          ) : selectedSceneId === 'all' ? (
            <Player
              ref={setPlayer}
              key={`all-${episodeId}-${compW}x${compH}-${totalFrames}-${refreshNonce}`}
              component={FullEpisodeComposition}
              inputProps={{ scenes: displayScenes, fps }}
              durationInFrames={totalFrames}
              fps={fps}
              compositionWidth={compW}
              compositionHeight={compH}
              controls
              style={{ width: '100%', height: '100%' }}
            />
          ) : activeScene ? (
            <Player
              ref={setPlayer}
              key={`sc-${episodeId}-${compW}x${compH}-${activeScene.scene_id}-${totalFrames}-${refreshNonce}`}
              component={SceneRouter}
              inputProps={{ ...activeScene, resolution: [compW, compH] }}
              durationInFrames={totalFrames}
              fps={fps}
              compositionWidth={compW}
              compositionHeight={compH}
              controls
              style={{ width: '100%', height: '100%' }}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
};
