import React, { useEffect, useMemo, useState } from 'react';
import { effectiveBeatLayout } from '../../../../remotion-studio/src/beatMode';
import type { PipelineStageTarget } from '../types';

interface DialogueDraft {
  line_id: string;
  speaker: string;
  emotion: string;
  display_text: string;
  tts_text: string;
}

interface BeatElementDraft {
  asset_id: string;
  callout: string;
  sync_keyword: string;
  pivot?: string;
  secondary_motion?: string;
  frame_style?: string;
}

interface BeatDraft {
  beat_id: string;
  headline: string;
  sub_label: string;
  layout: string;
  render_mode: '2d' | '3d';
  model_3d: string;
  transition: string;
  theme: string;
  frame_style: string;
  highlight_word: string;
  highlight_at_sec?: number;
  sync_keyword: string;
  start_sec: number;
  end_sec: number;
  elements: BeatElementDraft[];
  callouts?: Array<Record<string, any>>;
  flow_nodes?: Array<Record<string, any>>;
  route_stops?: Array<Record<string, any>>;
  milestones?: Array<Record<string, any>>;
  note?: string;
  kicker?: string;
  card_points?: string[];
  bars?: Array<Record<string, any>>;
  points?: Array<Record<string, any>>;
  contrast_left?: Record<string, any> | null;
  contrast_right?: Record<string, any> | null;
  action_fx?: Record<string, any> | null;
  stamp_badge?: Record<string, any> | null;
}

const LAYOUT_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'center_callout', label: 'Center Callout' },
  { value: 'multi_element', label: 'Multi Element' },
  { value: 'editorial_card', label: 'Editorial Card' },
  { value: 'split_contrast', label: 'Split Contrast' },
  { value: 'data_comparison', label: 'Data Comparison' },
  { value: 'process_flow', label: 'Process Flow' },
  { value: 'studio_cutback', label: 'Studio Cutback' },
  { value: 'vox_collage', label: 'Vox Collage (Cutout)' },
  { value: 'blueprint_callout', label: 'Blueprint Callout (Leader Line)' },
  { value: 'diagram_flow', label: 'Diagram Flow (Sebab-Akibat)' },
  { value: 'map_route', label: 'Map Route (Peta Rute)' },
  { value: 'timeline_track', label: 'Timeline Track (Linimasa)' },
  { value: 'quote_highlight', label: 'Quote Highlight (Kutipan)' },
];

const MODEL_3D_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'koin', label: 'Koin 500 Perak' },
  { value: 'teko', label: 'Teko Teh' },
];

const TRANSITION_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'paper_wipe', label: 'Paper Wipe' },
  { value: 'zoom_through', label: 'Zoom Through' },
  { value: 'card_flip_slide', label: 'Card Flip Slide' },
  { value: 'iris_ink', label: 'Iris Ink' },
  { value: 'curtain_split', label: 'Curtain Split' },
  { value: 'slide_up_snappy', label: 'Slide Up Snappy' },
  { value: 'pop_snap', label: 'Pop Snap' },
];

const THEME_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'paper_warm', label: 'Kertas Hangat' },
  { value: 'sage_nostalgia', label: 'Sage Nostalgia' },
  { value: 'sunset_sepia', label: 'Senja Sepia' },
  { value: 'dark_editorial', label: 'Gelap Editorial' },
];

const FRAME_STYLE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'pedestal', label: 'Pedestal Standar' },
  { value: 'cutout', label: 'Paper Cutout' },
  { value: 'minimal', label: 'Minimal (Tanpa Bingkai)' },
];

interface SceneBeatInspectorProps {
  episodeId: string;
  manifest: Record<string, any> | null;
  sceneId: string;
  availableAssets: Array<{ assetId: string; url: string }>;
  isBusy: boolean;
  onSelectScene: (sceneId: string) => void;
  onSaved: (previewData: Record<string, any>) => void;
  onRenderScene: (target: PipelineStageTarget, sceneId: string) => Promise<void>;
}

const EMOTION_OPTIONS = [
  'neutral',
  'complaining',
  'curious',
  'laughing',
  'nostalgic',
  'mischievous',
  'surprised',
  'punchline',
  'closing',
  'reflective',
  'warm',
];

export const SceneBeatInspector: React.FC<SceneBeatInspectorProps> = ({
  episodeId,
  manifest,
  sceneId,
  availableAssets,
  isBusy,
  onSelectScene,
  onSaved,
  onRenderScene,
}) => {
  const scenes: Array<Record<string, any>> = Array.isArray(manifest?.scenes)
    ? (manifest.scenes as Array<Record<string, any>>)
    : [];

  const activeScene = useMemo(() => {
    if (scenes.length === 0) return null;
    return scenes.find((s) => String(s.scene_id) === sceneId) ?? scenes[0];
  }, [scenes, sceneId]);

  const effectiveSceneId = activeScene ? String(activeScene.scene_id) : '';

  const [dialogues, setDialogues] = useState<DialogueDraft[]>([]);
  const [beats, setBeats] = useState<BeatDraft[]>([]);
  const [rerenderAudio, setRerenderAudio] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    setFeedback(null);
    if (!activeScene) {
      setDialogues([]);
      setBeats([]);
      return;
    }

    const dList: DialogueDraft[] = (activeScene.dialogues || []).map((dl: Record<string, any>) => ({
      line_id: String(dl.line_id || ''),
      speaker: String(dl.speaker || 'abah'),
      emotion: String(dl.emotion || 'neutral'),
      display_text: String(dl.display_text || dl.text || dl.tts_text || ''),
      tts_text: String(dl.tts_text || dl.text || dl.display_text || ''),
    }));
    setDialogues(dList);

    const bList: BeatDraft[] = (activeScene.beats || []).map((b: Record<string, any>, idx: number) => ({
      beat_id: String(b.beat_id || `b${String(idx + 1).padStart(2, '0')}`),
      headline: String(b.headline || ''),
      sub_label: String(b.sub_label || ''),
      layout: String(b.layout || 'center_callout'),
      render_mode: effectiveBeatLayout(b) === 'object_3d' ? '3d' : '2d',
      model_3d: String(b.model_3d || 'koin'),
      transition: String(b.transition || 'paper_wipe'),
      theme: String(b.theme || activeScene.bg_theme || 'paper_warm'),
      frame_style: String(b.frame_style || 'pedestal'),
      highlight_word: String(b.highlight_word || ''),
      ...(typeof b.highlight_at_sec === 'number' ? { highlight_at_sec: b.highlight_at_sec } : {}),
      sync_keyword: String(b.sync_keyword || ''),
      start_sec: Number(b.start_sec ?? 0),
      end_sec: Number(b.end_sec ?? 0),
      elements: (b.elements || []).map((el: Record<string, any>) => ({
        asset_id: String(el.asset_id || ''),
        callout: String(el.callout || ''),
        sync_keyword: String(el.sync_keyword || ''),
        ...(el.pivot ? { pivot: String(el.pivot) } : {}),
        ...(el.secondary_motion ? { secondary_motion: String(el.secondary_motion) } : {}),
        ...(el.frame_style ? { frame_style: String(el.frame_style) } : {}),
      })),
      ...(Array.isArray(b.callouts) ? { callouts: b.callouts } : {}),
      ...(Array.isArray(b.flow_nodes) ? { flow_nodes: b.flow_nodes } : {}),
      ...(Array.isArray(b.route_stops) ? { route_stops: b.route_stops } : {}),
      ...(Array.isArray(b.milestones) ? { milestones: b.milestones } : {}),
      ...(typeof b.note === 'string' ? { note: b.note } : {}),
      ...(typeof b.kicker === 'string' ? { kicker: b.kicker } : {}),
      ...(Array.isArray(b.card_points) ? { card_points: b.card_points } : {}),
      ...(Array.isArray(b.bars) ? { bars: b.bars } : {}),
      ...(Array.isArray(b.points) ? { points: b.points } : {}),
      ...(b.contrast_left !== undefined ? { contrast_left: b.contrast_left } : {}),
      ...(b.contrast_right !== undefined ? { contrast_right: b.contrast_right } : {}),
      ...(b.action_fx !== undefined ? { action_fx: b.action_fx } : {}),
      ...(b.stamp_badge !== undefined ? { stamp_badge: b.stamp_badge } : {}),
    }));
    setBeats(bList);
  }, [activeScene]);

  const assetIdChoices = useMemo(() => {
    const ids = new Set<string>(availableAssets.map((a) => a.assetId));
    for (const spec of (manifest?.assets_to_generate as Array<Record<string, any>>) || []) {
      if (spec?.asset_id) ids.add(String(spec.asset_id));
    }
    return Array.from(ids).sort();
  }, [availableAssets, manifest]);

  const saveChanges = async (triggerRender: boolean) => {
    if (!effectiveSceneId) return;
    setSaving(true);
    setFeedback(null);
    try {
      const resp = await fetch(
        `/api/episodes/${encodeURIComponent(episodeId)}/scenes/${encodeURIComponent(effectiveSceneId)}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dialogues, beats }),
        }
      );
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Gagal menyimpan perubahan scene.');
      }
      onSaved(data);
      if (triggerRender) {
        const target: PipelineStageTarget = rerenderAudio ? 'scene_full' : 'scene_render';
        await onRenderScene(target, effectiveSceneId);
        setFeedback({
          ok: true,
          msg: `Scene ${effectiveSceneId} tersimpan & antrean render dimulai.`,
        });
      } else {
        setFeedback({
          ok: Boolean(data.ok),
          msg: data.ok
            ? `Scene ${effectiveSceneId} tersimpan & lolos audit visual.`
            : `Tersimpan dengan catatan audit: ${(data.validationLogs || []).join(' | ')}`,
        });
      }
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : String(err) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="inspector-wrap">
      <div className="inspector-top">
        <div>
          <div className="panel-heading">Inspector Scene & Beat</div>
          <div className="muted-note">
            Sunting cepat naskah, nada bicara, & aset tiap adegan
          </div>
        </div>
        {scenes.length > 0 && (
          <select
            value={effectiveSceneId}
            onChange={(e) => onSelectScene(e.target.value)}
            aria-label="Pilih Scene Inspector"
          >
            {scenes.map((sc) => (
              <option key={String(sc.scene_id)} value={String(sc.scene_id)}>
                {String(sc.scene_id)} · {sc.type === 'studio_podcast' ? 'Studio' : 'Motion Grafik'}
              </option>
            ))}
          </select>
        )}
      </div>

      {!activeScene ? (
        <div className="muted-note">Belum ada scene pada episode ini.</div>
      ) : (
        <div className="inspector-scroll">
          <div className="section-label">Dialog & Ekspresi Suara ({dialogues.length})</div>
          {dialogues.map((dl, idx) => (
            <div key={dl.line_id} className="inspector-card">
              <div className="card-meta-row">
                <span className={`speaker-tag ${dl.speaker === 'abah' ? 'abah' : 'cucu'}`}>
                  {dl.speaker === 'abah' ? 'Abah' : 'Cucu'} · {dl.line_id}
                </span>
                <select
                  value={dl.emotion}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDialogues((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, emotion: val } : item))
                    );
                  }}
                >
                  {!EMOTION_OPTIONS.includes(dl.emotion) && (
                    <option value={dl.emotion}>{dl.emotion}</option>
                  )}
                  {EMOTION_OPTIONS.map((emo) => (
                    <option key={emo} value={emo}>
                      {emo}
                    </option>
                  ))}
                </select>
              </div>

              <label className="field-label">Teks Layar (Ejaan Baku)</label>
              <textarea
                rows={2}
                value={dl.display_text}
                onChange={(e) => {
                  const val = e.target.value;
                  setDialogues((prev) =>
                    prev.map((item, i) => (i === idx ? { ...item, display_text: val } : item))
                  );
                }}
              />

              <label className="field-label">Teks Suara (Fonetik & Tag Vokal)</label>
              <textarea
                rows={2}
                value={dl.tts_text}
                onChange={(e) => {
                  const val = e.target.value;
                  setDialogues((prev) =>
                    prev.map((item, i) => (i === idx ? { ...item, tts_text: val } : item))
                  );
                }}
              />
            </div>
          ))}

          {beats.length > 0 && (
            <>
              <div className="section-label">Beat Visual ({beats.length} segmen)</div>
              {beats.map((b, bIdx) => (
                <div key={`${b.beat_id}-${bIdx}`} className="inspector-card">
                  <div className="card-meta-row">
                    <span className="beat-tag">
                      {b.beat_id} ({b.start_sec.toFixed(1)}s–{b.end_sec.toFixed(1)}s)
                    </span>
                    <select
                      value={b.theme}
                      onChange={(e) => {
                        const val = e.target.value;
                        setBeats((prev) =>
                          prev.map((item, i) => (i === bIdx ? { ...item, theme: val } : item))
                        );
                      }}
                    >
                      {!THEME_OPTIONS.some((t) => t.value === b.theme) && (
                        <option value={b.theme}>{b.theme}</option>
                      )}
                      {THEME_OPTIONS.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="subrow-grid">
                    <div>
                      <label className="field-label">Mode Visual</label>
                      <select
                        aria-label={`Mode visual ${b.beat_id}`}
                        value={b.render_mode}
                        onChange={(e) => {
                          const val = e.target.value === '3d' ? '3d' : '2d';
                          setBeats((prev) =>
                            prev.map((item, i) =>
                              i === bIdx ? { ...item, render_mode: val } : item
                            )
                          );
                        }}
                      >
                        <option value="2d">2D (SVG)</option>
                        <option value="3d" disabled={b.layout === 'studio_cutback'}>
                          3D
                        </option>
                      </select>
                    </div>
                    {b.render_mode === '3d' && (
                      <div>
                        <label className="field-label">Benda 3D</label>
                        <select
                          aria-label={`Benda 3D ${b.beat_id}`}
                          value={b.model_3d}
                          onChange={(e) => {
                            const val = e.target.value;
                            setBeats((prev) =>
                              prev.map((item, i) =>
                                i === bIdx ? { ...item, model_3d: val } : item
                              )
                            );
                          }}
                        >
                          {MODEL_3D_OPTIONS.map((m) => (
                            <option key={m.value} value={m.value}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  <div className="subrow-grid">
                    <div>
                      <label className="field-label">
                        {b.render_mode === '3d' ? 'Layout 2D (Tersimpan)' : 'Layout Beat'}
                      </label>
                      <select
                        value={b.layout}
                        disabled={b.render_mode === '3d'}
                        onChange={(e) => {
                          const val = e.target.value;
                          setBeats((prev) =>
                            prev.map((item, i) => (i === bIdx ? { ...item, layout: val } : item))
                          );
                        }}
                      >
                        {!LAYOUT_OPTIONS.some((l) => l.value === b.layout) && (
                          <option value={b.layout}>{b.layout}</option>
                        )}
                        {LAYOUT_OPTIONS.map((l) => (
                          <option key={l.value} value={l.value}>
                            {l.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="field-label">Transisi Masuk</label>
                      <select
                        value={b.transition}
                        onChange={(e) => {
                          const val = e.target.value;
                          setBeats((prev) =>
                            prev.map((item, i) =>
                              i === bIdx ? { ...item, transition: val } : item
                            )
                          );
                        }}
                      >
                        {!TRANSITION_OPTIONS.some((tr) => tr.value === b.transition) && (
                          <option value={b.transition}>{b.transition}</option>
                        )}
                        {TRANSITION_OPTIONS.map((tr) => (
                          <option key={tr.value} value={tr.value}>
                            {tr.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="subrow-grid">
                    <div>
                      <label className="field-label">Gaya Bingkai</label>
                      <select
                        value={b.frame_style}
                        onChange={(e) => {
                          const val = e.target.value;
                          setBeats((prev) =>
                            prev.map((item, i) =>
                              i === bIdx ? { ...item, frame_style: val } : item
                            )
                          );
                        }}
                      >
                        {FRAME_STYLE_OPTIONS.map((fs) => (
                          <option key={fs.value} value={fs.value}>
                            {fs.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="field-label">Stabilo Kata Kunci</label>
                      <input
                        type="text"
                        placeholder="Kata di judul (opsional)"
                        value={b.highlight_word}
                        onChange={(e) => {
                          const val = e.target.value;
                          setBeats((prev) =>
                            prev.map((item, i) =>
                              i === bIdx ? { ...item, highlight_word: val } : item
                            )
                          );
                        }}
                      />
                    </div>
                  </div>

                  <label className="field-label">Judul Besar Beat</label>
                  <input
                    type="text"
                    value={b.headline}
                    onChange={(e) => {
                      const val = e.target.value;
                      setBeats((prev) =>
                        prev.map((item, i) => (i === bIdx ? { ...item, headline: val } : item))
                      );
                    }}
                  />

                  {b.elements.map((el, eIdx) => (
                    <div key={eIdx} className="element-subrow">
                      <div className="subrow-grid">
                        <div>
                          <label className="field-label">Aset Gambar</label>
                          <select
                            value={el.asset_id}
                            onChange={(e) => {
                              const val = e.target.value;
                              setBeats((prev) =>
                                prev.map((item, i) =>
                                  i === bIdx
                                    ? {
                                        ...item,
                                        elements: item.elements.map((sub, j) =>
                                          j === eIdx ? { ...sub, asset_id: val } : sub
                                        ),
                                      }
                                    : item
                                )
                              );
                            }}
                          >
                            {el.asset_id && !assetIdChoices.includes(el.asset_id) && (
                              <option value={el.asset_id}>{el.asset_id}</option>
                            )}
                            {assetIdChoices.map((aid) => (
                              <option key={aid} value={aid}>
                                {aid}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="field-label">Muncul saat kata</label>
                          <input
                            type="text"
                            placeholder="opsional (mis. kopi)"
                            value={el.sync_keyword}
                            onChange={(e) => {
                              const val = e.target.value;
                              setBeats((prev) =>
                                prev.map((item, i) =>
                                  i === bIdx
                                    ? {
                                        ...item,
                                        elements: item.elements.map((sub, j) =>
                                          j === eIdx ? { ...sub, sync_keyword: val } : sub
                                        ),
                                      }
                                    : item
                                )
                              );
                            }}
                          />
                        </div>
                      </div>
                      <label className="field-label">Label Panah / Callout</label>
                      <input
                        type="text"
                        placeholder="Keterangan singkat objek"
                        value={el.callout}
                        onChange={(e) => {
                          const val = e.target.value;
                          setBeats((prev) =>
                            prev.map((item, i) =>
                              i === bIdx
                                ? {
                                    ...item,
                                    elements: item.elements.map((sub, j) =>
                                      j === eIdx ? { ...sub, callout: val } : sub
                                    ),
                                  }
                                : item
                            )
                          );
                        }}
                      />
                    </div>
                  ))}
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {feedback && (
        <div className={feedback.ok ? 'ok-banner' : 'error-banner'}>{feedback.msg}</div>
      )}

      <div className="inspector-footer">
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={rerenderAudio}
            onChange={(e) => setRerenderAudio(e.target.checked)}
          />
          <span>Perbarui suara scene ini juga (jika teks bicara berubah)</span>
        </label>
        <div className="footer-btn-row">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!effectiveSceneId || isBusy || saving}
            onClick={() => void saveChanges(false)}
          >
            Simpan Draf
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!effectiveSceneId || isBusy || saving}
            onClick={() => void saveChanges(true)}
          >
            {saving ? 'Menyimpan...' : `Simpan & Render ${effectiveSceneId || 'Scene'}`}
          </button>
        </div>
      </div>
    </div>
  );
};
