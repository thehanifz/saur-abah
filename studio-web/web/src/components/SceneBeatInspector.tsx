import React, { useEffect, useMemo, useState } from 'react';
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
}

interface BeatDraft {
  beat_id: string;
  headline: string;
  sub_label: string;
  theme: string;
  sync_keyword: string;
  start_sec: number;
  end_sec: number;
  elements: BeatElementDraft[];
}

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
      theme: String(b.theme || activeScene.bg_theme || 'paper_warm'),
      sync_keyword: String(b.sync_keyword || ''),
      start_sec: Number(b.start_sec ?? 0),
      end_sec: Number(b.end_sec ?? 0),
      elements: (b.elements || []).map((el: Record<string, any>) => ({
        asset_id: String(el.asset_id || ''),
        callout: String(el.callout || ''),
        sync_keyword: String(el.sync_keyword || ''),
      })),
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
                      <option value="paper_warm">Kertas Hangat</option>
                      <option value="dark_editorial">Gelap Editorial</option>
                    </select>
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
