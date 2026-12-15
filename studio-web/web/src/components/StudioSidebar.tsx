import React from 'react';
import type {
  EpisodeStageSummary,
  EpisodeSummary,
  PipelineJobState,
  StudioStep,
} from '../types';

export type UtilityPanelMode = 'logs' | 'manifest' | null;

interface StudioSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  episodes: EpisodeSummary[];
  selectedEpisodeId: string;
  isDraft: boolean;
  sceneCount: number;
  totalDurationSec: number;
  ratioLabel: string;
  activeStep: StudioStep;
  onSelectStep: (step: StudioStep) => void;
  onSelectEpisode: (episodeId: string) => void;
  onStartNewDraft: () => void;
  stageStates: EpisodeStageSummary;
  pipelineState: PipelineJobState | null;
  onCancelPipeline: () => void;
  utilityModal: UtilityPanelMode;
  onOpenUtility: (mode: UtilityPanelMode) => void;
}

const STEPS: Array<{
  key: keyof EpisodeStageSummary;
  stepNum: StudioStep;
  shortTag: string;
  label: string;
}> = [
  { key: 'manifest', stepNum: 1, shortTag: '1', label: 'Naskah' },
  { key: 'audio', stepNum: 2, shortTag: '2', label: 'Suara' },
  { key: 'kaggle', stepNum: 3, shortTag: '3', label: 'Aset Kaggle' },
  { key: 'render', stepNum: 4, shortTag: '4', label: 'Rakit Video' },
  { key: 'mix', stepNum: 5, shortTag: '5', label: 'Final Mix & Unduh' },
];

function isStageRunning(stageStr: string | undefined, key: keyof EpisodeStageSummary): boolean {
  if (!stageStr) return false;
  if (key === 'manifest') return stageStr.includes('01_manifest');
  if (key === 'audio') return stageStr.includes('02_audio_base');
  if (key === 'kaggle') return stageStr.includes('03_kaggle_burst');
  if (key === 'render') return stageStr.includes('04_render_scenes');
  if (key === 'mix') return stageStr.includes('05_final_mix');
  return false;
}

function isStageFailed(
  pipelineState: PipelineJobState | null,
  key: keyof EpisodeStageSummary
): boolean {
  if (!pipelineState || pipelineState.running || pipelineState.stage !== 'error') return false;
  const target = pipelineState.target;
  if (key === 'manifest') return target === 'manifest';
  if (key === 'audio') return target === 'audio' || target === 'scene_audio';
  if (key === 'kaggle') return target === 'kaggle';
  if (key === 'render') return target === 'render' || target === 'scene_render' || target === 'scene_full';
  if (key === 'mix') return target === 'mix';
  return false;
}

export const StudioSidebar: React.FC<StudioSidebarProps> = ({
  collapsed,
  onToggleCollapse,
  episodes,
  selectedEpisodeId,
  isDraft,
  sceneCount,
  totalDurationSec,
  ratioLabel,
  activeStep,
  onSelectStep,
  onSelectEpisode,
  onStartNewDraft,
  stageStates,
  pipelineState,
  onCancelPipeline,
  utilityModal,
  onOpenUtility,
}) => {
  const isBusy = Boolean(pipelineState?.running);
  const logCount = pipelineState?.logs.length ?? 0;

  return (
    <aside className={`studio-sidebar ${collapsed ? 'collapsed' : ''}`} aria-label="Menu Studio">
      {/* a) Header Brand Ringkas */}
      <div className="sidebar-brand-row">
        {!collapsed && <div className="brand-title">Cerita dari Abah</div>}
        <button
          type="button"
          className="btn-icon"
          title={collapsed ? 'Perluas Sidebar' : 'Ciutkan Sidebar'}
          onClick={onToggleCollapse}
        >
          {collapsed ? '»' : '«'}
        </button>
      </div>

      {/* b) Menu Episode */}
      {!collapsed ? (
        <div className="sidebar-section">
          <div className="sidebar-section-label">Episode</div>
          <select
            className="sidebar-select"
            value={isDraft ? '' : selectedEpisodeId}
            onChange={(e) => {
              if (e.target.value) onSelectEpisode(e.target.value);
            }}
            aria-label="Pilih Episode"
          >
            {isDraft && <option value="">(Draf Episode Baru)</option>}
            {episodes.map((ep) => (
              <option key={ep.episodeId} value={ep.episodeId}>
                {ep.episodeId} — {ep.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="btn btn-primary sidebar-full-btn"
            onClick={onStartNewDraft}
          >
            + Episode Baru
          </button>

          <div className="sidebar-meta-row">
            <span className="meta-pill">
              {isDraft ? 'Draf Baru' : `${sceneCount} Scene · ${totalDurationSec}d`}
            </span>
            <span className="meta-pill">{ratioLabel}</span>
          </div>
        </div>
      ) : (
        <div className="sidebar-collapsed-group">
          <button
            type="button"
            className="btn btn-primary btn-collapsed-sq"
            title="+ Episode Baru"
            onClick={onStartNewDraft}
          >
            +
          </button>
        </div>
      )}

      {/* c) Menu Tahap Pipeline Vertikal (1..5) */}
      <nav className="sidebar-steps-nav" aria-label="Tahap Pipeline">
        {!collapsed && <div className="sidebar-section-label">Tahap Produksi</div>}
        {STEPS.map((step) => {
          const runningNow = !isDraft && isBusy && isStageRunning(pipelineState?.stage, step.key);
          const failedNow = !isDraft && isStageFailed(pipelineState, step.key);
          const done = !isDraft && stageStates[step.key] === 'done';
          const statusClass = runningNow
            ? 'running'
            : failedNow
              ? 'failed'
              : done
                ? 'done'
                : 'pending';
          const statusText = runningNow
            ? 'Jalan'
            : failedNow
              ? 'Gagal'
              : done
                ? 'Siap'
                : 'Tunggu';
          const lockedForDraft = isDraft && step.stepNum > 1;
          const isCurrent = activeStep === step.stepNum;

          return (
            <button
              key={step.key}
              type="button"
              disabled={lockedForDraft}
              title={
                lockedForDraft
                  ? 'Approve naskah terlebih dahulu di Tahap 1'
                  : `${step.stepNum}. ${step.label}`
              }
              className={`sidebar-step-item ${statusClass} ${isCurrent ? 'active' : ''}`}
              onClick={() => onSelectStep(step.stepNum)}
            >
              <span className="step-num">{step.shortTag}</span>
              {!collapsed && (
                <>
                  <span className="sidebar-step-label">{step.label}</span>
                  <span className={`step-badge ${statusClass}`}>{statusText}</span>
                </>
              )}
            </button>
          );
        })}
      </nav>

      {/* d) Status Job Bertahap + Tombol Batalkan (Tanpa Produksi Penuh) */}
      {isBusy && !collapsed && (
        <div className="sidebar-progress-card">
          <div className="sidebar-progress-text">
            {pipelineState?.statusMessage || 'Menjalankan tahap...'}
          </div>
          <div className="progress-bar-wrap">
            <div
              className="progress-bar-fill"
              style={{ width: `${pipelineState?.progress ?? 0}%` }}
            />
          </div>
          <button
            type="button"
            className="btn btn-cancel sidebar-full-btn"
            onClick={onCancelPipeline}
          >
            Batalkan ({pipelineState?.progress ?? 0}%)
          </button>
        </div>
      )}

      {isBusy && collapsed && (
        <button
          type="button"
          className="btn btn-cancel btn-collapsed-sq"
          title={`Batalkan proses (${pipelineState?.progress ?? 0}%)`}
          onClick={onCancelPipeline}
        >
          ✕
        </button>
      )}

      {/* e) Menu Utilitas Bawah */}
      <div className="sidebar-utilities">
        {!collapsed && <div className="sidebar-section-label">Utilitas</div>}
        <button
          type="button"
          className={`sidebar-util-btn ${utilityModal === 'logs' ? 'active' : ''}`}
          title="Buka Log Proses"
          onClick={() => onOpenUtility(utilityModal === 'logs' ? null : 'logs')}
        >
          <span>{collapsed ? 'Log' : 'Log Proses'}</span>
          {!collapsed && (
            <span className={`util-counter ${isBusy ? 'live' : ''}`}>{logCount}</span>
          )}
        </button>

        <button
          type="button"
          className={`sidebar-util-btn ${utilityModal === 'manifest' ? 'active' : ''}`}
          disabled={isDraft || !selectedEpisodeId}
          title="Buka Naskah JSON"
          onClick={() => onOpenUtility(utilityModal === 'manifest' ? null : 'manifest')}
        >
          <span>{collapsed ? 'JSON' : 'Naskah JSON'}</span>
        </button>
      </div>
    </aside>
  );
};
