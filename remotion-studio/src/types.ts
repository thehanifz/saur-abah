export type VisemeCode = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'X';

export type SpeakerId = 'abah' | 'cucu';

export type CameraAngle = 'wide' | 'closeup_abah' | 'closeup_cucu' | 'speaker_locked';

export type ArmGimmick = 'rest' | 'explain' | 'sip_tea' | 'wave' | 'thumbs_up';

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
  displayText?: string;
  ttsText?: string;
  emotion: string;
  emotionStyle?: string;
  camera_focus?: 'auto' | 'wide' | 'closeup_abah' | 'closeup_cucu' | null;
  gimmick?: ArmGimmick;
  /** Pembicara menatap kamera selama baris ini. */
  look_at_camera?: boolean;
  startSec: number;
  endSec: number;
  audioPublicPath: string;
  audioOffsetSec?: number;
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

export type SecondaryMotionType =
  | 'none'
  | 'bob'
  | 'pendulum'
  | 'steam'
  | 'tilt_idle'
  | 'drive_bounce';

export type BeatFrameStyle = 'pedestal' | 'cutout' | 'minimal';

export interface BeatCallout {
  label: string;
  anchor_x: number;
  anchor_y: number;
  side?: 'left' | 'right';
  appear_at_sec?: number;
}

export interface FlowNodeItem {
  title: string;
  subtitle?: string;
  icon?: string;
  appear_at_sec?: number;
}

export interface RouteStopItem {
  label: string;
  x: number;
  y: number;
  note?: string;
}

export interface TimelineMilestoneItem {
  marker: string;
  title: string;
  detail?: string;
  active?: boolean;
}

export interface BeatElement {
  asset_id?: string;
  assetPublicPath?: string;
  x: number;
  y: number;
  scale?: number;
  enter_anim?: string;
  callout?: string;
  label?: string;
  widget?: string;
  sync_keyword?: string;
  appear_at_sec?: number;
  pivot?: string;
  secondary_motion?: SecondaryMotionType;
  frame_style?: BeatFrameStyle;
}

export interface ActionFxSpec {
  type:
    | 'draw_circle'
    | 'cross_out'
    | 'signal_cut'
    | 'rain_drops'
    | 'coin_drop'
    | 'highlight_arrow'
    | 'highlighter_swipe';
  sync_keyword?: string;
  trigger_sec?: number;
  label?: string;
  highlight_day?: number;
}

export interface StampBadge {
  text: string;
  appear_at_sec: number;
}

export interface ContrastColumn {
  title: string;
  items?: string[];
  asset_id?: string;
  assetPublicPath?: string;
}

export interface SfxEvent {
  sfx_id: string;
  sfxPublicPath: string;
  at_sec: number;
  volume?: number;
  kind?: 'transition' | 'action' | 'highlight' | 'stamp' | 'custom';
}

/** Benda yang tersedia untuk beat 3D. */
export type Object3DModel = 'koin' | 'teko';

export interface VisualBeat {
  beat_id?: string;
  line_id?: string;
  start_sec: number;
  end_sec: number;
  transition?: string;
  sfx?: string;
  sfxPublicPath?: string;
  sfxEvents?: SfxEvent[];
  kicker?: string;
  headline?: string;
  sub_label?: string;
  keyword?: string;
  note?: string;
  card_points?: string[];
  layout?: string;
  /** Pilihan 2D/3D per beat; kosong = ikut `layout`. */
  render_mode?: '2d' | '3d' | null;
  model_3d?: Object3DModel | null;
  theme?: string;
  pip_speaker?: boolean;
  asset_id?: string;
  assetPublicPath?: string;
  motion?: string;
  sync_keyword?: string;
  highlight_word?: string;
  highlight_at_sec?: number;
  frame_style?: BeatFrameStyle;
  elements?: BeatElement[];
  callouts?: BeatCallout[];
  flow_nodes?: FlowNodeItem[];
  route_stops?: RouteStopItem[];
  milestones?: TimelineMilestoneItem[];
  bars?: ScaleBarItem[];
  points?: DiagramPoint[];
  contrast_left?: ContrastColumn;
  contrast_right?: ContrastColumn;
  active_index?: number;
  action_fx?: ActionFxSpec | null;
  stamp_badge?: StampBadge | null;
}

export interface MotionVisualProps {
  headline?: string;
  subheadline?: string;
  asset_id?: string;
  assetPublicPath?: string;
  bars?: ScaleBarItem[];
  points?: DiagramPoint[];
  highlight_note?: string;
  beats?: VisualBeat[];
}

export interface HookTeaserClip {
  sourceSceneId: string;
  startSec: number;
  durationSec: number;
  scene: SceneRenderProps;
}

export interface SceneRenderProps extends Record<string, unknown> {
  episode_id: string;
  episode_title: string;
  resolution?: [number, number];
  scene_id: string;
  type: 'studio_podcast' | 'motion_graphic';
  scene_role?: 'hook' | 'intro' | 'story' | 'climax' | 'closing';
  hook_source_scene_id?: string | null;
  isHookTeaser?: boolean;
  hookClips?: HookTeaserClip[];
  camera: CameraAngle;
  camera_mode?: 'speaker_locked' | 'fixed';
  bg_theme?: 'paper_warm' | 'dark_editorial' | 'sage_nostalgia' | 'sunset_sepia';
  template?: string;
  durationSec: number;
  sfxInPublicPath?: string;
  visual_props: MotionVisualProps;
  beats?: VisualBeat[];
  segments: SceneDialogueSegment[];
}
