import type { SceneRenderProps } from '../../../remotion-studio/src/types';

export type StudioStep = 1 | 2 | 3 | 4 | 5;

export type PipelineStageTarget =
  | 'manifest'
  | 'audio'
  | 'kaggle'
  | 'render'
  | 'mix'
  | 'full'
  | 'scene_audio'
  | 'scene_render'
  | 'scene_full';

export type AcpTaskMode = 'script' | 'visual' | 'scene_revision';

export interface AcpHistoryMessage {
  role: 'user' | 'assistant' | 'system';
  text: string;
  ts: number;
  mode?: AcpTaskMode;
}

export interface EpisodeStageSummary {
  manifest: 'done' | 'pending';
  audio: 'done' | 'pending';
  kaggle: 'done' | 'pending';
  render: 'done' | 'pending';
  mix: 'done' | 'pending';
}

export interface EpisodeSummary {
  episodeId: string;
  title: string;
  fps: number;
  sceneCount: number;
  hasManifest: boolean;
  hasTimings: boolean;
  hasWordTimings: boolean;
  hasVideo: boolean;
  assetCount: number;
  durationSec: number;
}

export interface PipelineJobState {
  episodeId: string;
  running: boolean;
  stage: string;
  target: PipelineStageTarget | null;
  progress: number;
  statusMessage: string;
  error: string | null;
  logs: string[];
  updatedAt: string;
}

export interface EpisodePreviewResponse {
  manifest: Record<string, unknown> & { hook_line_ids?: string[] };
  scenes: Array<SceneRenderProps & { fps?: number }>;
  totalDurationSec: number;
  hasTimings: boolean;
  hasWordTimings: boolean;
  hasVideo: boolean;
  stageStates: EpisodeStageSummary;
  kaggleKernel: string;
  assets: Array<{ assetId: string; url: string }>;
  pipeline: PipelineJobState;
}
