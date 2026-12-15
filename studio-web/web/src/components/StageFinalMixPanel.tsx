import React, { useState } from 'react';
import type { EpisodePreviewResponse, PipelineJobState } from '../types';

interface StageFinalMixPanelProps {
  episodeId: string;
  previewData: EpisodePreviewResponse | null;
  pipelineState: PipelineJobState | null;
  refreshNonce: number;
  isBusy: boolean;
  onRunMix: (options: { bgmDb: number; roomToneDb: number }) => void;
}

export const StageFinalMixPanel: React.FC<StageFinalMixPanelProps> = ({
  episodeId,
  previewData,
  pipelineState,
  refreshNonce,
  isBusy,
  onRunMix,
}) => {
  const [bgmDb, setBgmDb] = useState(-28);
  const [roomToneDb, setRoomToneDb] = useState(-40);

  const res = previewData?.manifest?.resolution as number[] | undefined;
  const isVertical = Array.isArray(res) && res.length === 2 && res[0] < res[1];
  const hasVideo = Boolean(previewData?.hasVideo);

  return (
    <div className="final-mix-grid">
      <div className="col-panel">
        <div className="stage-panel-head">
          <div>
            <div className="panel-heading">Tahap 5 · Video Final & Unduh (.mp4)</div>
            <div className="muted-note">
              Gabungan seluruh scene + mastering suara dialog, musik latar, dan efek ruangan.
            </div>
          </div>
          {hasVideo && (
            <a
              className="btn btn-primary"
              href={`/api/episodes/${encodeURIComponent(episodeId)}/video?download=1`}
            >
              Unduh Video Final (.mp4)
            </a>
          )}
        </div>

        <div className="player-stage-wrap" style={{ marginTop: 10 }}>
          <div className={`player-frame-bounded ${isVertical ? 'vertical' : 'landscape'}`}>
            {hasVideo ? (
              <video
                key={`final-${episodeId}-${refreshNonce}`}
                src={`/api/episodes/${encodeURIComponent(episodeId)}/video?v=${refreshNonce}`}
                controls
                style={{ width: '100%', height: '100%', backgroundColor: '#000' }}
              />
            ) : (
              <div className="empty-player">
                Video final belum dirakit. Pastikan tahap Rakit Video selesai lalu tekan tombol
                &quot;Jalankan Final Mix&quot; di kanan.
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="col-panel">
        <div className="panel-heading">Pengaturan Audio Master</div>
        <div className="muted-note" style={{ marginBottom: 10 }}>
          Atur keseimbangan musik latar & suasana studio sebelum menggabungkan episode.
        </div>

        <div className="inspector-card">
          <label className="field-label">Volume Musik Latar BGM ({bgmDb} dB)</label>
          <input
            type="range"
            min={-40}
            max={-16}
            step={1}
            value={bgmDb}
            onChange={(e) => setBgmDb(Number(e.target.value))}
          />

          <label className="field-label">Suasana Ruangan / Room Tone ({roomToneDb} dB)</label>
          <input
            type="range"
            min={-55}
            max={-25}
            step={1}
            value={roomToneDb}
            onChange={(e) => setRoomToneDb(Number(e.target.value))}
          />

          <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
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

        <div className="section-label" style={{ marginTop: 10 }}>
          Log Proses Produksi ({pipelineState?.logs.length ?? 0})
        </div>
        <div className="logs-box" style={{ flex: 1, minHeight: 140 }}>
          {(pipelineState?.logs || []).length === 0 ? (
            <div className="muted-note">Belum ada log proses di sesi ini.</div>
          ) : (
            pipelineState!.logs.slice(-40).map((l, i) => <div key={i}>{l}</div>)
          )}
        </div>
      </div>
    </div>
  );
};
