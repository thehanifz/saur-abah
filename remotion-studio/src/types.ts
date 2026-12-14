export type VisemeCode = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'X';

export type SpeakerId = 'abah' | 'cucu';

export type CameraAngle = 'wide' | 'closeup_abah' | 'closeup_cucu';

export interface VisemeCue {
  start: number;
  end: number;
  value: VisemeCode;
}

export interface WordTiming {
  word: string;
  startSec: number;
  endSec: number;
}

export interface SceneDialogueSegment {
  line_id: string;
  speaker: SpeakerId;
  text: string;
  emotion: string;
  startSec: number;
  endSec: number;
  audioPublicPath: string;
  playAudio?: boolean;
  visemes: VisemeCue[];
  words: WordTiming[];
}

export interface ScaleBarItem {
  label: string;
  pct: number;
  color?: string;
}

export interface DiagramPoint {
  title: string;
  detail: string;
}

export interface MotionVisualProps {
  headline?: string;
  subheadline?: string;
  asset_id?: string;
  assetPublicPath?: string;
  bars?: ScaleBarItem[];
  points?: DiagramPoint[];
  highlight_note?: string;
}

export interface SceneRenderProps extends Record<string, unknown> {
  episode_id: string;
  episode_title: string;
  scene_id: string;
  type: 'studio_podcast' | 'motion_graphic';
  camera: CameraAngle;
  template?: string;
  durationSec: number;
  sfxInPublicPath?: string;
  visual_props: MotionVisualProps;
  segments: SceneDialogueSegment[];
}
