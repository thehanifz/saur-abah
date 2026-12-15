import React, { useMemo, useRef, useState } from 'react';
import type { SceneDialogueSegment } from '../../../../remotion-studio/src/types';
import type { EpisodePreviewResponse, PipelineJobState } from '../types';

interface StageAudioPanelProps {
  episodeId: string;
  previewData: EpisodePreviewResponse | null;
  pipelineState: PipelineJobState | null;
  selectedSceneId: string;
  refreshNonce: number;
  isBusy: boolean;
  onSelectScene: (sceneId: string) => void;
  onPreviewUpdated: (preview: EpisodePreviewResponse) => void;
  onGenerateAllAudio: () => void;
  onGoNextStep: () => void;
}

function getVoiceHint(speaker: string): string {
  return speaker === 'cucu' ? 'Cucu (Voice: Puck)' : 'Abah (Voice: Algenib)';
}

function formatLineForCopy(seg: SceneDialogueSegment, includeStyle: boolean): string {
  const txt = String(seg.ttsText || seg.displayText || seg.text || '').trim();
  if (!includeStyle) return txt;
  const styleDesc = [seg.emotion, seg.emotionStyle].filter(Boolean).join(' — ');
  return `${getVoiceHint(seg.speaker)}${styleDesc ? ` [${styleDesc}]` : ''}:\n${txt}`;
}

async function copyTextSafe(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fallback below for HTTP / restricted origin
    }
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export const StageAudioPanel: React.FC<StageAudioPanelProps> = ({
  episodeId,
  previewData,
  pipelineState,
  selectedSceneId,
  refreshNonce,
  isBusy,
  onSelectScene,
  onPreviewUpdated,
  onGenerateAllAudio,
  onGoNextStep,
}) => {
  const scenes = previewData?.scenes || [];
  const liveLogs = pipelineState?.logs || [];

  const [copyWithStyle, setCopyWithStyle] = useState(true);
  const [showCopyBox, setShowCopyBox] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [dragTargetKey, setDragTargetKey] = useState<string | null>(null);
  const [uploadFeedback, setUploadFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const { readyCount, totalCount } = useMemo(() => {
    let total = 0;
    let ready = 0;
    for (const sc of scenes) {
      for (const seg of sc.segments) {
        total += 1;
        if (seg.audioPublicPath) ready += 1;
      }
    }
    return { readyCount: ready, totalCount: total };
  }, [scenes]);

  const fullEpisodeScriptText = useMemo(() => {
    return scenes
      .map((sc) => {
        const lines = sc.segments.map((seg) => formatLineForCopy(seg, copyWithStyle)).join('\n\n');
        return `=== Scene ${sc.scene_id} ===\n${lines}`;
      })
      .join('\n\n');
  }, [scenes, copyWithStyle]);

  const handleCopy = async (idKey: string, text: string) => {
    const ok = await copyTextSafe(text);
    setCopiedId(ok ? idKey : null);
    if (!ok) {
      setShowCopyBox(true);
    } else {
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === idKey ? null : cur));
      }, 1800);
    }
  };

  const uploadAudioFile = async (sceneId: string, lineId: string, file: File) => {
    const key = `${sceneId}:${lineId}`;
    setUploadingKey(key);
    setUploadFeedback(null);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca file audio.'));
        reader.readAsDataURL(file);
      });

      const resp = await fetch(`/api/episodes/${encodeURIComponent(episodeId)}/audio/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sceneId,
          lineId,
          filename: file.name || `${sceneId}_${lineId}.wav`,
          base64Data,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json.error || 'Gagal memasang file suara.');
      }
      if (json.preview) {
        onPreviewUpdated(json.preview as EpisodePreviewResponse);
      }
      setUploadFeedback({
        ok: true,
        msg: `Suara ${sceneId}/${lineId} terpasang (${Number(json.audio?.durationSec || 0).toFixed(2)}s · ${json.audio?.readyLines ?? readyCount + 1}/${json.audio?.totalLines ?? totalCount} baris siap).`,
      });
    } catch (err) {
      setUploadFeedback({ ok: false, msg: err instanceof Error ? err.message : String(err) });
    } finally {
      setUploadingKey(null);
    }
  };

  const canProceed = Boolean(previewData?.hasTimings || (totalCount > 0 && readyCount === totalCount));

  return (
    <div className="stage-center-panel">
      <div className="stage-panel-head">
        <div>
          <div className="panel-heading">Tahap 2 · Produksi &amp; Tempel Suara (Google AI Studio)</div>
          <div className="muted-note">
            Suara terpasang: <strong>{readyCount}/{totalCount}</strong> baris · Total durasi:{' '}
            {previewData?.totalDurationSec ?? 0} detik
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={scenes.length === 0}
            onClick={() => void handleCopy('all', fullEpisodeScriptText)}
          >
            {copiedId === 'all' ? '✓ Naskah Tersalin' : 'Salin Semua Naskah'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={scenes.length === 0}
            onClick={() => setShowCopyBox((v) => !v)}
          >
            {showCopyBox ? 'Tutup Kotak Copy' : 'Kotak Copy Manual'}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!previewData || isBusy}
            onClick={onGenerateAllAudio}
          >
            Buat Otomatis
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!canProceed || isBusy}
            onClick={onGoNextStep}
          >
            Lanjut ke 3. Aset Kaggle →
          </button>
        </div>
      </div>

      {/* Compact Copy Helper Options */}
      <div className="audio-copy-bar">
        <label className="checkbox-row" style={{ margin: 0 }}>
          <input
            type="checkbox"
            checked={copyWithStyle}
            onChange={(e) => setCopyWithStyle(e.target.checked)}
          />
          <span>Sertakan info Voice (`Abah=Algenib`, `Cucu=Puck`) &amp; gaya emosi saat menyalin</span>
        </label>
        <span className="muted-note">Tip: tarik &amp; lepas file `.wav`/`.mp3` langsung ke baris target</span>
      </div>

      {showCopyBox && (
        <div className="inspector-card" style={{ flexShrink: 0 }}>
          <div className="card-meta-row">
            <span className="beat-tag">Naskah Siap Tempel ke Google AI Studio</span>
            <button
              type="button"
              className="btn-step"
              onClick={() => void handleCopy('box', fullEpisodeScriptText)}
            >
              {copiedId === 'box' ? '✓ Tersalin!' : 'Salin Teks'}
            </button>
          </div>
          <textarea
            rows={5}
            readOnly
            value={fullEpisodeScriptText}
            onFocus={(e) => e.currentTarget.select()}
            style={{ width: '100%', fontFamily: 'ui-monospace, monospace', fontSize: 11 }}
          />
        </div>
      )}

      {uploadFeedback && (
        <div className={uploadFeedback.ok ? 'ok-banner' : 'error-banner'}>{uploadFeedback.msg}</div>
      )}

      <div className="stage-scroll-list">
        {scenes.length === 0 ? (
          <div className="muted-note">Pilih atau buat episode di langkah 1 terlebih dahulu.</div>
        ) : (
          scenes.map((sc) => {
            const active = selectedSceneId === sc.scene_id;
            const sceneText = sc.segments
              .map((seg) => formatLineForCopy(seg, copyWithStyle))
              .join('\n\n');

            return (
              <div
                key={sc.scene_id}
                className={`audio-scene-card ${active ? 'selected' : ''}`}
                onClick={() => onSelectScene(sc.scene_id)}
              >
                <div className="card-meta-row">
                  <span className="beat-tag">
                    {sc.scene_id} · {sc.type === 'studio_podcast' ? 'Studio' : 'Motion'} (
                    {sc.durationSec.toFixed(1)}d)
                  </span>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <button
                      type="button"
                      className="btn-step"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleCopy(`sc_${sc.scene_id}`, sceneText);
                      }}
                    >
                      {copiedId === `sc_${sc.scene_id}` ? '✓ Tersalin' : 'Copy Scene'}
                    </button>
                    <span className="muted-note">{sc.segments.length} baris</span>
                  </div>
                </div>

                <div className="audio-lines-list">
                  {sc.segments.map((seg) => {
                    const lineKey = `${sc.scene_id}:${seg.line_id}`;
                    const isUploadingThis = uploadingKey === lineKey;
                    const isDragThis = dragTargetKey === lineKey;
                    const ttsBody = String(seg.ttsText || seg.displayText || seg.text || '');

                    return (
                      <div
                        key={seg.line_id}
                        className={`audio-line-item audio-drop-item ${isDragThis ? 'drag-over' : ''}`}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setDragTargetKey(lineKey);
                        }}
                        onDragLeave={() => setDragTargetKey((cur) => (cur === lineKey ? null : cur))}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setDragTargetKey(null);
                          const f = e.dataTransfer.files?.[0];
                          if (f) void uploadAudioFile(sc.scene_id, seg.line_id, f);
                        }}
                        onPaste={(e) => {
                          const pastedFile = Array.from(e.clipboardData.files || [])[0];
                          if (pastedFile) {
                            e.preventDefault();
                            void uploadAudioFile(sc.scene_id, seg.line_id, pastedFile);
                          }
                        }}
                      >
                        <div className="audio-line-main">
                          <div className="card-meta-row">
                            <span
                              className={`speaker-tag ${seg.speaker === 'abah' ? 'abah' : 'cucu'}`}
                            >
                              {getVoiceHint(seg.speaker)} · {seg.line_id}
                            </span>
                            <span className="muted-note">
                              {seg.emotion}
                              {seg.emotionStyle ? ` — ${seg.emotionStyle}` : ''}
                            </span>
                          </div>
                          <div className="audio-line-text">{ttsBody}</div>
                        </div>

                        <div className="audio-line-controls" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="btn-step"
                            title="Salin teks ucapan (tts_text) untuk Google AI Studio"
                            onClick={() => void handleCopy(`${lineKey}:txt`, ttsBody)}
                          >
                            {copiedId === `${lineKey}:txt` ? '✓ Tersalin' : 'Copy Teks'}
                          </button>
                          <button
                            type="button"
                            className="btn-step subtle"
                            title="Salin teks + info speaker & gaya"
                            onClick={() =>
                              void handleCopy(`${lineKey}:full`, formatLineForCopy(seg, true))
                            }
                          >
                            {copiedId === `${lineKey}:full` ? '✓ Tersalin' : 'Copy + Gaya'}
                          </button>

                          <input
                            ref={(el) => {
                              fileInputRefs.current[lineKey] = el;
                            }}
                            type="file"
                            accept=".wav,.mp3,.m4a,.aac,.ogg,.flac,.webm"
                            style={{ display: 'none' }}
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.target.value = '';
                              if (f) void uploadAudioFile(sc.scene_id, seg.line_id, f);
                            }}
                          />
                          <button
                            type="button"
                            className={`btn-step ${seg.audioPublicPath ? 'subtle' : 'warn'}`}
                            disabled={isUploadingThis || isBusy}
                            onClick={() => fileInputRefs.current[lineKey]?.click()}
                          >
                            {isUploadingThis
                              ? 'Mengunggah...'
                              : seg.audioPublicPath
                                ? 'Ganti Suara'
                                : 'Upload / Drop Suara'}
                          </button>

                          {seg.audioPublicPath ? (
                            <audio
                              controls
                              preload="none"
                              src={`${seg.audioPublicPath}?v=${refreshNonce}`}
                              className="mini-audio"
                            />
                          ) : (
                            <span className="muted-note">Belum ada suara</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>

      {(isBusy || liveLogs.length > 0) && (
        <div className="stage-live-log-panel">
          <div className="card-meta-row">
            <span className="section-label" style={{ margin: 0 }}>
              Progres Pembuatan Suara ({pipelineState?.progress ?? 0}%) —{' '}
              {pipelineState?.statusMessage || 'Siap'}
            </span>
          </div>
          <div className="logs-box" style={{ maxHeight: 110 }}>
            {liveLogs.length === 0 ? (
              <div className="muted-note">Menunggu respon server suara...</div>
            ) : (
              liveLogs.slice(-18).map((l, i) => <div key={i}>{l}</div>)
            )}
          </div>
        </div>
      )}
    </div>
  );
};
