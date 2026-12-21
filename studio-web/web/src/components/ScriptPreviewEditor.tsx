import React, { useEffect, useState } from 'react';

interface ScriptDialogue {
  line_id: string;
  speaker: 'abah' | 'cucu';
  emotion: string;
  display_text: string;
  tts_text: string;
  pause_after_ms?: number;
}

interface ScriptScene {
  scene_id: string;
  scene_role?: 'hook' | 'intro' | 'story' | 'climax' | 'closing';
  hook_source_scene_id?: string;
  type: 'studio_podcast' | 'motion_graphic';
  dialogues: ScriptDialogue[];
  [key: string]: unknown;
}

interface ScriptPreviewEditorProps {
  episodeId: string;
  isDraft: boolean;
  manifest: Record<string, any> | null;
  isBusy: boolean;
  onSaveDraftLocal?: (updated: Record<string, any>) => void;
  onApproveDraft: (payload: {
    title: string;
    scenes: ScriptScene[];
    resolution: [number, number];
    assets_to_generate?: Array<Record<string, any>>;
    startAudio: boolean;
  }) => Promise<void>;
  onSaveExistingScript: (payload: {
    title: string;
    scenes: ScriptScene[];
    resolution: [number, number];
    startAudio: boolean;
  }) => Promise<void>;
  onGoToStep: (step: 2 | 3) => void;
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

function parseScenes(manifest: Record<string, any> | null): ScriptScene[] {
  if (!manifest || !Array.isArray(manifest.scenes)) return [];
  return manifest.scenes.map((sc: Record<string, any>, sIdx: number) => ({
    ...sc,
    scene_id: String(sc.scene_id || `s${String(sIdx + 1).padStart(2, '0')}`),
    type: sc.type === 'motion_graphic' ? 'motion_graphic' : 'studio_podcast',
    dialogues: (Array.isArray(sc.dialogues) ? sc.dialogues : []).map(
      (dl: Record<string, any>, dIdx: number) => ({
        ...dl,
        line_id: String(dl.line_id || `s${sIdx + 1}_d${dIdx + 1}`),
        speaker: String(dl.speaker || 'abah').toLowerCase() === 'cucu' ? 'cucu' : 'abah',
        emotion: String(dl.emotion || 'neutral'),
        display_text: String(dl.display_text || dl.text || dl.tts_text || ''),
        tts_text: String(dl.tts_text || dl.text || dl.display_text || ''),
        pause_after_ms: Number(dl.pause_after_ms ?? 350),
      })
    ),
  }));
}

function parseResolution(manifest: Record<string, any> | null): '16:9' | '9:16' {
  const res = manifest?.resolution;
  if (Array.isArray(res) && res.length === 2 && Number(res[0]) < Number(res[1])) {
    return '9:16';
  }
  return '16:9';
}

export const ScriptPreviewEditor: React.FC<ScriptPreviewEditorProps> = ({
  episodeId,
  isDraft,
  manifest,
  isBusy,
  onSaveDraftLocal,
  onApproveDraft,
  onSaveExistingScript,
  onGoToStep,
}) => {
  const [title, setTitle] = useState('');
  const [formatRatio, setFormatRatio] = useState<'16:9' | '9:16'>('16:9');
  const [scenes, setScenes] = useState<ScriptScene[]>([]);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const dirtyRef = React.useRef(false);
  const contextKey = isDraft ? 'draft' : episodeId || String(manifest?.episode_id || '');
  const contextKeyRef = React.useRef(contextKey);

  useEffect(() => {
    const contextChanged = contextKeyRef.current !== contextKey;
    if (contextChanged) {
      contextKeyRef.current = contextKey;
      dirtyRef.current = false;
    } else if (dirtyRef.current) {
      return;
    }
    setFeedback(null);
    setTitle(String(manifest?.title || ''));
    setFormatRatio(parseResolution(manifest));
    setScenes(parseScenes(manifest));
    dirtyRef.current = false;
  }, [contextKey, manifest]);

  const handleAddScene = () => {
    const idx = scenes.length + 1;
    const sid = `s${String(idx).padStart(2, '0')}`;
    const nextScenes: ScriptScene[] = [
      ...scenes,
      {
        scene_id: sid,
        type: idx % 3 === 1 ? 'studio_podcast' : 'motion_graphic',
        dialogues: [
          {
            line_id: `${sid}_d01`,
            speaker: idx % 2 === 1 ? 'cucu' : 'abah',
            emotion: 'neutral',
            display_text: '',
            tts_text: '',
            pause_after_ms: 350,
          },
        ],
      },
    ];
    dirtyRef.current = true;
    setScenes(nextScenes);
    if (isDraft && onSaveDraftLocal) {
      onSaveDraftLocal({ ...(manifest || {}), title: title || 'POVcast Motion — Draf Baru', scenes: nextScenes });
    }
  };

  const handleAddLine = (sIdx: number) => {
    dirtyRef.current = true;
    setScenes((prev) =>
      prev.map((sc, idx) => {
        if (idx !== sIdx) return sc;
        const nextNum = sc.dialogues.length + 1;
        const lastSpk = sc.dialogues[sc.dialogues.length - 1]?.speaker;
        const nextSpk = lastSpk === 'cucu' ? 'abah' : 'cucu';
        return {
          ...sc,
          dialogues: [
            ...sc.dialogues,
            {
              line_id: `${sc.scene_id}_d${String(nextNum).padStart(2, '0')}`,
              speaker: nextSpk,
              emotion: 'neutral',
              display_text: '',
              tts_text: '',
              pause_after_ms: 350,
            },
          ],
        };
      })
    );
  };

  const handleDeleteLine = (sIdx: number, dIdx: number) => {
    dirtyRef.current = true;
    setScenes((prev) =>
      prev.map((sc, idx) => {
        if (idx !== sIdx || sc.dialogues.length <= 1) return sc;
        return {
          ...sc,
          dialogues: sc.dialogues.filter((_, j) => j !== dIdx),
        };
      })
    );
  };

  const handleSubmit = async (startAudio: boolean) => {
    setSaving(true);
    setFeedback(null);
    try {
      const cleanTitle = title.trim() || 'POVcast Motion — Draf Baru';
      if (scenes.length === 0) {
        throw new Error('Naskah masih kosong. Minta Co-Director membuatkan naskah atau tambah scene manual.');
      }
      const resolution: [number, number] = formatRatio === '9:16' ? [1080, 1920] : [1920, 1080];
      if (isDraft) {
        await onApproveDraft({
          title: cleanTitle,
          scenes,
          resolution,
          assets_to_generate: Array.isArray(manifest?.assets_to_generate)
            ? manifest.assets_to_generate
            : [],
          startAudio,
        });
      } else {
        await onSaveExistingScript({ title: cleanTitle, scenes, resolution, startAudio });
      }
      dirtyRef.current = false;
      setFeedback({
        ok: true,
        msg: startAudio
          ? 'Naskah disetujui! Memulai proses pembuatan suara...'
          : 'Naskah berhasil disimpan.',
      });
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : String(err) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="script-editor-shell">
      <div className="script-header">
        <div>
          <div className="panel-heading">Pratinjau & Editor Naskah Lengkap</div>
          <div className="muted-note">
            {isDraft
              ? 'Judul & ID episode dibuat otomatis saat naskah di-approve. Anda bisa langsung membaca & menyunting dialog sebelum dibuatkan suara.'
              : 'Baca seluruh percakapan episode dan sunting teks layar / pelafalan sebelum diproses.'}
          </div>
        </div>
        <button type="button" className="btn btn-secondary" onClick={handleAddScene}>
          + Tambah Scene
        </button>
      </div>

      <div className="script-title-grid">
        <div>
          <label className="field-label" style={{ marginTop: 0 }}>
            Judul Episode {isDraft ? '(Otomatis terisi dari AI atau sunting sesuka hati)' : ''}
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => {
              dirtyRef.current = true;
              setTitle(e.target.value);
            }}
            placeholder="Judul akan otomatis muncul setelah Co-Director selesai membuat naskah..."
          />
        </div>
        <div>
          <label className="field-label" style={{ marginTop: 0 }}>
            Format Rasio Layar
          </label>
          <select
            value={formatRatio}
            onChange={(e) => {
              dirtyRef.current = true;
              setFormatRatio(e.target.value === '9:16' ? '9:16' : '16:9');
            }}
          >
            <option value="16:9">16:9 Horizontal (Long-Form)</option>
            <option value="9:16">9:16 Vertikal (Shorts)</option>
          </select>
        </div>
      </div>

      <div className="script-scroll">
        {scenes.length === 0 ? (
          <div className="script-empty-box">
            <strong>Belum ada naskah di ruang kerja ini.</strong>
            <p>
              Ketik ide cerita di panel <strong>Co-Director AI</strong> di sebelah kiri (misal:{' '}
              <em>&quot;Nostalgia nonton layar tancap di lapangan kampung&quot;</em>), lalu hasil
              naskah akan langsung muncul di sini untuk Anda review dan edit sebelum dibuatkan
              suara.
            </p>
          </div>
        ) : (
          scenes.map((sc, sIdx) => (
            <div key={sc.scene_id} className="script-scene-card">
              <div className="script-scene-head">
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span className="beat-tag">
                    Scene {sc.scene_id} ·{' '}
                    {sc.type === 'studio_podcast' ? 'Studio Podcast' : 'Motion Grafik'}
                  </span>
                  {sc.scene_role === 'hook' && (
                    <span className="hook-pill">
                      HOOK{sc.hook_source_scene_id ? ` ← ${sc.hook_source_scene_id}` : ''}
                    </span>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <select
                    value={String(sc.scene_role || 'story')}
                    onChange={(e) => {
                      const roleVal = e.target.value as ScriptScene['scene_role'];
                      dirtyRef.current = true;
                      setScenes((prev) =>
                        prev.map((item, i) => (i === sIdx ? { ...item, scene_role: roleVal } : item))
                      );
                    }}
                    title="Peran alur scene (Hook = cuplikan penarik di awal video)"
                  >
                    <option value="hook">Hook (Cold Open)</option>
                    <option value="intro">Intro Pembuka</option>
                    <option value="story">Cerita Inti</option>
                    <option value="climax">Klimaks</option>
                    <option value="closing">Penutup</option>
                  </select>
                  <select
                    value={sc.type}
                    onChange={(e) => {
                      const val =
                        e.target.value === 'motion_graphic' ? 'motion_graphic' : 'studio_podcast';
                      dirtyRef.current = true;
                      setScenes((prev) =>
                        prev.map((item, i) => (i === sIdx ? { ...item, type: val } : item))
                      );
                    }}
                  >
                    <option value="studio_podcast">Studio Podcast</option>
                    <option value="motion_graphic">Motion Grafik</option>
                  </select>
                  <button type="button" className="btn-step" onClick={() => handleAddLine(sIdx)}>
                    + Baris Dialog
                  </button>
                </div>
              </div>

              <div className="script-lines-list">
                {sc.dialogues.map((dl, dIdx) => (
                  <div key={`${sc.scene_id}-${dl.line_id}-${dIdx}`} className="script-line-row">
                    <div className="script-line-meta">
                      <select
                        value={dl.speaker}
                        onChange={(e) => {
                          const spk = e.target.value === 'cucu' ? 'cucu' : 'abah';
                          dirtyRef.current = true;
                          setScenes((prev) =>
                            prev.map((item, i) =>
                              i === sIdx
                                ? {
                                    ...item,
                                    dialogues: item.dialogues.map((d, j) =>
                                      j === dIdx ? { ...d, speaker: spk } : d
                                    ),
                                  }
                                : item
                            )
                          );
                        }}
                      >
                        <option value="abah">Abah</option>
                        <option value="cucu">Cucu</option>
                      </select>

                      <select
                        value={dl.emotion}
                        onChange={(e) => {
                          const emo = e.target.value;
                          dirtyRef.current = true;
                          setScenes((prev) =>
                            prev.map((item, i) =>
                              i === sIdx
                                ? {
                                    ...item,
                                    dialogues: item.dialogues.map((d, j) =>
                                      j === dIdx ? { ...d, emotion: emo } : d
                                    ),
                                  }
                                : item
                            )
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

                      {sc.dialogues.length > 1 && (
                        <button
                          type="button"
                          className="btn-step warn"
                          onClick={() => handleDeleteLine(sIdx, dIdx)}
                          title="Hapus baris"
                        >
                          Hapus
                        </button>
                      )}
                    </div>

                    <div className="script-line-inputs">
                      <div>
                        <label className="field-label">Teks Layar (Ejaan Baku)</label>
                        <textarea
                          rows={2}
                          value={dl.display_text}
                          onChange={(e) => {
                            const val = e.target.value;
                            dirtyRef.current = true;
                            setScenes((prev) =>
                              prev.map((item, i) =>
                                i === sIdx
                                  ? {
                                      ...item,
                                      dialogues: item.dialogues.map((d, j) =>
                                        j === dIdx ? { ...d, display_text: val } : d
                                      ),
                                    }
                                  : item
                              )
                            );
                          }}
                        />
                      </div>
                      <div>
                        <label className="field-label">Teks Suara (Fonetik & Tag Vokal)</label>
                        <textarea
                          rows={2}
                          value={dl.tts_text}
                          onChange={(e) => {
                            const val = e.target.value;
                            dirtyRef.current = true;
                            setScenes((prev) =>
                              prev.map((item, i) =>
                                i === sIdx
                                  ? {
                                      ...item,
                                      dialogues: item.dialogues.map((d, j) =>
                                        j === dIdx ? { ...d, tts_text: val } : d
                                      ),
                                    }
                                  : item
                              )
                            );
                          }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))
        )}
      </div>

      {feedback && (
        <div className={feedback.ok ? 'ok-banner' : 'error-banner'}>{feedback.msg}</div>
      )}

      <div className="script-footer">
        <button
          type="button"
          className="btn btn-secondary"
          disabled={scenes.length === 0 || isBusy || saving}
          onClick={() => void handleSubmit(false)}
        >
          {isDraft ? 'Approve & Simpan Draf' : 'Simpan Draf Naskah'}
        </button>

        {!isDraft && (
          <button
            type="button"
            className="btn btn-secondary"
            disabled={scenes.length === 0 || isBusy || saving}
            onClick={() => onGoToStep(3)}
          >
            Lanjut Susun Visual & Beats →
          </button>
        )}

        <button
          type="button"
          className="btn btn-primary"
          disabled={scenes.length === 0 || isBusy || saving}
          onClick={() => void handleSubmit(true)}
        >
          {saving
            ? 'Menyimpan...'
            : isDraft
              ? 'Approve Naskah & Buat Audio →'
              : 'Simpan Naskah & Buat Audio →'}
        </button>
      </div>
    </div>
  );
};
