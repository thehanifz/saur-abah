import React from 'react';
import type {
  EpisodeStageSummary,
  PipelineJobState,
  PipelineStageTarget,
  StudioStep,
} from '../types';

interface PipelineStepperProps {
  episodeId: string;
  isDraft: boolean;
  activeStep: StudioStep;
  onSelectStep: (step: StudioStep) => void;
  stageStates: EpisodeStageSummary;
  pipelineState: PipelineJobState | null;
  hasVideo: boolean;
  onRunStage: (target: PipelineStageTarget) => void;
  onCancel: () => void;
}

const STEPS: Array<{
  key: keyof EpisodeStageSummary;
  stepNum: StudioStep;
  label: string;
  hint: string;
}> = [
  { key: 'manifest', stepNum: 1, label: 'Naskah', hint: 'Ide & dialog' },
  { key: 'audio', stepNum: 2, label: 'Suara', hint: 'Isi suara & jeda' },
  { key: 'kaggle', stepNum: 3, label: 'Aset Kaggle', hint: 'Upload / GPU aset' },
  { key: 'render', stepNum: 4, label: 'Rakit Video', hint: 'Pratinjau & scene' },
  { key: 'mix', stepNum: 5, label: 'Final Mix & Unduh', hint: 'Audio master & MP4' },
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

export const PipelineStepper: React.FC<PipelineStepperProps> = ({
  isDraft,
  activeStep,
  onSelectStep,
  stageStates,
  pipelineState,
  onRunStage,
  onCancel,
}) => {
  const isBusy = Boolean(pipelineState?.running);

  return (
    <section className="stepper-bar">
      <div className="stepper-track">
        {STEPS.map((step) => {
          const activeNow = isBusy && isStageRunning(pipelineState?.stage, step.key);
          const done = !isDraft && stageStates[step.key] === 'done';
          const statusClass = activeNow ? 'running' : done ? 'done' : 'pending';
          const isCurrentTab = activeStep === step.stepNum;
          const lockedForDraft = isDraft && step.stepNum > 1;

          return (
            <button
              key={step.key}
              type="button"
              disabled={lockedForDraft}
              title={
                lockedForDraft
                  ? 'Approve naskah terlebih dahulu di langkah 1 untuk membuka tahap ini'
                  : `Buka ruang kerja ${step.stepNum}. ${step.label}`
              }
              className={`step-card step-tab-btn ${statusClass} ${isCurrentTab ? 'current-tab' : ''}`}
              onClick={() => onSelectStep(step.stepNum)}
            >
              <div className="step-head">
                <span className="step-num">{step.stepNum}</span>
                <span className="step-title">{step.label}</span>
                <span className={`step-badge ${statusClass}`}>
                  {activeNow ? 'Berjalan' : done ? 'Siap' : 'Menunggu'}
                </span>
              </div>
              <div className="step-subhint">{step.hint}</div>
            </button>
          );
        })}

        <div className="step-master-cta">
          {isBusy ? (
            <button type="button" className="btn btn-cancel" onClick={onCancel}>
              Hentikan ({pipelineState?.progress ?? 0}%)
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              disabled={isDraft}
              title={
                isDraft
                  ? 'Approve draf naskah terlebih dahulu'
                  : 'Jalankan seluruh tahap produksi 1 sampai 5'
              }
              onClick={() => onRunStage('full')}
            >
              Produksi Penuh (1–5)
            </button>
          )}
          <div className="step-micro-note">
            {isDraft
              ? 'Mode draf episode baru'
              : pipelineState?.statusMessage || 'Siap produksi'}
          </div>
        </div>
      </div>

      {pipelineState && (pipelineState.running || pipelineState.progress > 0) && (
        <div className="progress-bar-wrap">
          <div
            className="progress-bar-fill"
            style={{ width: `${pipelineState.progress}%` }}
          />
        </div>
      )}
    </section>
  );
};
