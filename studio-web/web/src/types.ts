import type { SceneRenderProps } from '../../../remotion-studio/src/types';

export type PipelineStageTarget = 'manifest' | 'audio' | 'kaggle' | 'render' | 'mix' | 'full';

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
  manifest: Record<string, unknown>;
  scenes: Array<SceneRenderProps & { fps?: number }>;
  totalDurationSec: number;
  hasTimings: boolean;
  hasWordTimings: boolean;
  hasVideo: boolean;
  assets: Array<{ assetId: string; url: string }>;
  pipeline: PipelineJobState;
}
