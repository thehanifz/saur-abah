import type { VisualBeat } from './types';

type BeatModeFields = Pick<VisualBeat, 'layout' | 'render_mode'>;

/**
 * `render_mode` menentukan 2D/3D tanpa mengubah `layout` 2D yang tersimpan.
 * Tanpa `render_mode`, hanya layout `object_3d` yang 3D. Cutback saung selalu 2D.
 * Aturan yang sama ada di `effective_beat_layout()` (scripts/pipeline_common.py).
 */
export function effectiveBeatLayout(beat: BeatModeFields): string {
  const layout = beat.layout || 'center_callout';
  if (layout === 'studio_cutback') return layout;
  if (beat.render_mode === '3d') return 'object_3d';
  if (beat.render_mode === '2d' && layout === 'object_3d') return 'center_callout';
  return layout;
}
