import React, { useState } from 'react';
import type { EpisodePreviewResponse } from '../types';
import { EpisodePreviewPlayer } from './EpisodePreviewPlayer';

interface StageFinalMixPanelProps {
  episodeId: string;
  previewData: EpisodePreviewResponse | null;
  resolution: [number, number];
  selectedSceneId: string;
  onSelectScene: (sceneId: string) => void;
  refreshNonce: number;
  isBusy: boolean;
  onRunMix: (options: { bgmDb: number; roomToneDb: number }) => void;
}

export const StageFinalMixPanel: React.FC<StageFinalMixPanelProps> = ({
  episodeId,
  previewData,
  resolution,
  selectedSceneId,
  onSelectScene,
  refreshNonce,
  isBusy,
  onRunMix,
}) => {
  const [bgmDb, setBgmDb] = useState(-28);
  const [roomToneDb, setRoomToneDb] = useState(-40);
  const [viewMode, setViewMode] = useState<'live' | 'video'>(
    previewData?.hasVideo ? 'video' : 'live'
  );

  const hasVideo = Boolean(previewData?.hasVideo);

  return (
    <div className="stage-center-panel">
      <div className="stage-panel-head">
        <div>
          <div className="panel-heading">Tahap 5 · Final Mix &amp; Unduh Video (.mp4)</div>
          <div className="muted-note">
            Gabungan seluruh scene + mastering suara dialog, BGM, room tone, dan SFX.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {hasVideo && (
            <a
              className="btn btn-primary"
              href={`/api/episodes/${encodeURIComponent(episodeId)}/video?download=1`}
            >
              Unduh Video Final (.mp4)
            </a>
          )}
        </div>
      </div>

      <EpisodePreviewPlayer
        episodeId={episodeId}
        scenes={previewData?.scenes || []}
        hookLineIds={previewData?.manifest?.hook_line_ids}
        resolution={resolution}
        selectedSceneId={selectedSceneId}
        onSelectScene={onSelectScene}
        viewMode={hasVideo ? viewMode : 'live'}
        onChangeViewMode={setViewMode}
        hasVideo={hasVideo}
        refreshNonce={refreshNonce}
      />

      <div className="inspector-card master-controls-bar">
        <div className="subrow-grid">
          <div>
            <label className="field-label">Volume Musik Latar BGM ({bgmDb} dB)</label>
            <input
              type="range"
              min={-40}
              max={-16}
              step={1}
              value={bgmDb}
              onChange={(e) => setBgmDb(Number(e.target.value))}
            />
          </div>
          <div>
            <label className="field-label">Suasana Ruangan / Room Tone ({roomToneDb} dB)</label>
            <input
              type="range"
              min={-55}
              max={-25}
              step={1}
              value={roomToneDb}
              onChange={(e) => setRoomToneDb(Number(e.target.value))}
            />
          </div>
        </div>

        <div className="card-meta-row" style={{ marginTop: 4 }}>
          <span className="muted-note">
            {hasVideo
              ? 'Video final tersedia. Ubah slider lalu render ulang jika ingin menyesuaikan audio.'
              : 'Pastikan seluruh scene Tahap 4 sudah selesai, lalu jalankan Final Mix.'}
          </span>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!previewData || isBusy}
            onClick={() => onRunMix({ bgmDb, roomToneDb })}
          >
            Jalankan Final Mix &amp; Render MP4
          </button>
        </div>
      </div>
    </div>
  );
};
