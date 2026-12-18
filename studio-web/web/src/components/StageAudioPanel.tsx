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

const DEFAULT_BASE_STYLES: Record<'abah' | 'cucu', { label: string; voice: string; speakerNum: number; baseStyle: string }> = {
  abah: {
    label: 'Abah',
    voice: 'Algenib',
    speakerNum: 1,
    baseStyle:
      'Very old 75-year-old Indonesian grandfather, warm subtle Sundanese-Indonesian Bandung intonation, weathered raspy voice, slightly breathy, slow unhurried storytelling pace. Natural spoken Indonesian, expressive but not theatrical.',
  },
  cucu: {
    label: 'Cucu',
    voice: 'Puck',
    speakerNum: 2,
    baseStyle:
      'Energetic casual Indonesian young man in his early 20s, light conversational Bandung-Indonesian cadence, bright and lively podcast co-host rhythm. Natural spoken Indonesian, expressive but not theatrical.',
  },
};

const EMOTION_TAG_MAP: Record<string, string> = {
  warm: '[warm]',
  curious: '[curious]',
  complaining: '[complaining, animated]',
  nostalgic: '[nostalgic, warm]',
  surprised: '[surprised]',
  thoughtful: '[thoughtful]',
  reflective: '[thoughtful, soft]',
  mischievous: '[playful, chuckling]',
  laughing: '[laughing]',
  closing: '[warm, closing]',
};

function resolveVoiceProfiles(manifest: Record<string, unknown> | undefined) {
  const raw = (manifest?.voice_profiles || {}) as Record<string, { voice?: string; base_style?: string }>;
  const abahCustom = raw.Abah || raw.abah;
  const cucuCustom = raw.Cucu || raw.cucu;
  return {
    abah: {
      ...DEFAULT_BASE_STYLES.abah,
      voice: abahCustom?.voice?.trim() || DEFAULT_BASE_STYLES.abah.voice,
      baseStyle: abahCustom?.base_style?.trim() || DEFAULT_BASE_STYLES.abah.baseStyle,
    },
    cucu: {
      ...DEFAULT_BASE_STYLES.cucu,
      voice: cucuCustom?.voice?.trim() || DEFAULT_BASE_STYLES.cucu.voice,
      baseStyle: cucuCustom?.base_style?.trim() || DEFAULT_BASE_STYLES.cucu.baseStyle,
    },
  };
}

function buildBlockStyleText(
  seg: SceneDialogueSegment,
  profiles: ReturnType<typeof resolveVoiceProfiles>
): string {
  // Standar Muse: satu suara satu style tetap tanpa menumpuk emotion di kolom Style
  const spkKey = seg.speaker === 'cucu' ? 'cucu' : 'abah';
  return profiles[spkKey].baseStyle;
}

const DIRECTION_WORDS_RE =
  /\b(complaining|animated|animatif|warm|curious|nostalgic|surprised|thoughtful|reflective|mischievous|playful|chuckling|laugh(?:ing|s)?|sigh(?:ing|s)?|gasp(?:ing|s)?|short\s+pause|neutral|nada(?:nya)?|gaya|ekspresi|emosi|kesal|hangat|santai|pelan|berbisik|tertawa|senyum)\b/i;

const LEADING_STYLE_PREFIX_RE =
  /^(?:(?:(?:complaining|animated|animatif|warm|curious|nostalgic|surprised|thoughtful|reflective|mischievous|playful|chuckling|neutral)\s*[/,|]\s*(?:complaining|animated|animatif|warm|curious|nostalgic|surprised|thoughtful|reflective|mischievous|playful|chuckling|neutral)+(?:\s*[:\-–—]\s*|\s+))|(?:(?:complaining|animated|animatif|warm|curious|nostalgic|surprised|thoughtful|reflective|mischievous|playful|chuckling|neutral|abah|cucu|jang)\s*[:\-–—]\s*))/i;

function sanitizeTtsDirections(raw: string): string {
  let out = raw.trim();
  // Strip parenthetical emotion/direction notes like (complaining), (animatif), (nada kesal)
  out = out.replace(/\(\s*([^()]{1,80})\s*\)/g, (full, inner: string) => {
    if (DIRECTION_WORDS_RE.test(inner)) return ' ';
    return full;
  });
  // Strip stray leading parentheses at the very start of line even if non-standard wording
  out = out.replace(/^\s*\([^()]{1,60}\)\s*/g, '');
  // Strip stray emotion/speaker prefixes like "complaining/animatif:" or "complaining:"
  let prev = '';
  while (out !== prev) {
    prev = out;
    out = out.replace(LEADING_STYLE_PREFIX_RE, '').trim();
  }
  return out.replace(/\s{2,}/g, ' ').trim();
}

function buildVerbatimSpeechText(seg: SceneDialogueSegment): string {
  let text = sanitizeTtsDirections(String(seg.ttsText || seg.displayText || seg.text || ''));
  if (!text) return '';
  const hasLeadingBracket = text.startsWith('[');
  text = text
    .replace(/<\s*laugh\s*>/gi, '[laughs]')
    .replace(/<\s*sigh\s*>/gi, '[sighs]')
    .replace(/<\s*gasp\s*>/gi, '[gasps]')
    .replace(/<\s*short\s+pause\s*>/gi, '[short pause]');
  if (!hasLeadingBracket) {
    const emo = (seg.emotion || '').trim().toLowerCase();
    const mapped = EMOTION_TAG_MAP[emo] || (emo && emo !== 'neutral' ? `[${emo}]` : '');
    if (mapped) {
      text = `${mapped} ${text}`;
    }
  }
  return text.replace(/\s{2,}/g, ' ').trim();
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

  const [copiedFlags, setCopiedFlags] = useState<Record<string, { style?: boolean; text?: boolean }>>({});
  const [recentCopyTag, setRecentCopyTag] = useState<string | null>(null);
  const [gemini25Copied, setGemini25Copied] = useState(false);
  const [showFallbackBox, setShowFallbackBox] = useState(false);
  const [fallbackText, setFallbackText] = useState('');
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [dragTargetKey, setDragTargetKey] = useState<string | null>(null);
  const [uploadFeedback, setUploadFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const profiles = useMemo(
    () => resolveVoiceProfiles(previewData?.manifest),
    [previewData?.manifest]
  );

  const { readyCount, totalCount, blockNumberMap } = useMemo(() => {
    let total = 0;
    let ready = 0;
    const numMap = new Map<string, number>();
    let seq = 0;
    for (const sc of scenes) {
      for (const seg of sc.segments) {
        seq += 1;
        total += 1;
        numMap.set(`${sc.scene_id}:${seg.line_id}`, seq);
        if (seg.audioPublicPath) ready += 1;
      }
    }
    return { readyCount: ready, totalCount: total, blockNumberMap: numMap };
  }, [scenes]);

  const gemini25BackupScript = useMemo(() => {
    const header = [
      `Arahan Suara: Abah (${profiles.abah.voice}: ${profiles.abah.baseStyle}); Cucu (${profiles.cucu.voice}: ${profiles.cucu.baseStyle}).`,
      'Bacakan dialog Bahasa Indonesia berikut secara natural sesuai nama pembicara:',
      '',
    ].join('\n');
    const body = scenes
      .flatMap((sc) =>
        sc.segments.map((seg) => {
          const spkName = seg.speaker === 'cucu' ? 'Cucu' : 'Abah';
          return `${spkName}: ${buildVerbatimSpeechText(seg)}`;
        })
      )
      .join('\n');
    return `${header}${body}`;
  }, [scenes, profiles]);

  const handleCopyBlockField = async (lineKey: string, field: 'style' | 'text', content: string) => {
    const ok = await copyTextSafe(content);
    if (!ok) {
      setFallbackText(content);
      setShowFallbackBox(true);
      return;
    }
    setCopiedFlags((prev) => ({
      ...prev,
      [lineKey]: { ...prev[lineKey], [field]: true },
    }));
    const tag = `${lineKey}:${field}`;
    setRecentCopyTag(tag);
    window.setTimeout(() => {
      setRecentCopyTag((cur) => (cur === tag ? null : cur));
    }, 1500);
  };

  const handleCopyGemini25Backup = async () => {
    const ok = await copyTextSafe(gemini25BackupScript);
    if (!ok) {
      setFallbackText(gemini25BackupScript);
      setShowFallbackBox(true);
      return;
    }
    setGemini25Copied(true);
    window.setTimeout(() => setGemini25Copied(false), 1800);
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
  const hasAnyCopiedMark = Object.keys(copiedFlags).length > 0;

  return (
    <div className="stage-center-panel">
      <div className="stage-panel-head">
        <div>
          <div className="panel-heading">Tahap 2 · Produksi &amp; Tempel Suara (Gemini 3.8 Flash TTS)</div>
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
            title="Backup format skrip 1 kotak jika memakai model Gemini 2.5"
            onClick={() => void handleCopyGemini25Backup()}
          >
            {gemini25Copied ? '✓ Format Gemini 2.5 Tersalin' : 'Salin Format 1 Kotak (Khusus Gemini 2.5)'}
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

      {/* 1. Panel Atas: Setup Sekali di Panel Kanan Google AI Studio */}
      <div className="ai-studio-setup-card">
        <div className="card-meta-row">
          <span className="beat-tag">Setup Sekali di Panel Kanan AI Studio</span>
          {hasAnyCopiedMark && (
            <button
              type="button"
              className="btn-step subtle"
              onClick={() => setCopiedFlags({})}
            >
              Reset Tanda Copy
            </button>
          )}
        </div>
        <div className="ai-studio-setup-grid">
          <div className="setup-chip">
            <strong>Speaker 1:</strong> Abah (Voice: <code>{profiles.abah.voice}</code>)
          </div>
          <div className="setup-chip">
            <strong>Speaker 2:</strong> Cucu (Voice: <code>{profiles.cucu.voice}</code>)
          </div>
          <div className="setup-chip">
            <strong>Filler words:</strong> OFF &nbsp;|&nbsp; <strong>Temperature:</strong> 1.0
          </div>
        </div>
        <div className="muted-note">
          Standar Muse (<strong>Satu suara satu style</strong>): isi kolom <em>Style</em> sekali saja
          per karakter lewat <strong>Copy Style</strong>, lalu tempel <strong>Copy Teks</strong> (sudah
          berisi tag <code>[emosi]</code>) ke kolom <em>Text</em> dan drop file WAV per scene/blok.
        </div>
      </div>

      {showFallbackBox && (
        <div className="inspector-card" style={{ flexShrink: 0 }}>
          <div className="card-meta-row">
            <span className="beat-tag">Salin Manual (Tekan Ctrl+C)</span>
            <button type="button" className="btn-step" onClick={() => setShowFallbackBox(false)}>
              Tutup
            </button>
          </div>
          <textarea
            rows={4}
            readOnly
            value={fallbackText}
            onFocus={(e) => e.currentTarget.select()}
            style={{ width: '100%', fontFamily: 'ui-monospace, monospace', fontSize: 11 }}
          />
        </div>
      )}

      {uploadFeedback && (
        <div className={uploadFeedback.ok ? 'ok-banner' : 'error-banner'}>{uploadFeedback.msg}</div>
      )}

      {/* 2. Daftar Blok Dialog Bernomor Urut (1..N) */}
      <div className="stage-scroll-list">
        {scenes.length === 0 ? (
          <div className="muted-note">Pilih atau buat episode di langkah 1 terlebih dahulu.</div>
        ) : (
          scenes.map((sc) => {
            const active = selectedSceneId === sc.scene_id;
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
                  <span className="muted-note">{sc.segments.length} speech block</span>
                </div>

                <div className="audio-lines-list">
                  {sc.segments.map((seg) => {
                    const lineKey = `${sc.scene_id}:${seg.line_id}`;
                    const blockNum = blockNumberMap.get(lineKey) || 1;
                    const isCucu = seg.speaker === 'cucu';
                    const spkCfg = isCucu ? profiles.cucu : profiles.abah;
                    const styleText = buildBlockStyleText(seg, profiles);
                    const speechText = buildVerbatimSpeechText(seg);
                    const flags = copiedFlags[lineKey] || {};
                    const bothCopied = Boolean(flags.style && flags.text);
                    const isUploadingThis = uploadingKey === lineKey;
                    const isDragThis = dragTargetKey === lineKey;

                    return (
                      <div
                        key={seg.line_id}
                        className={`audio-line-item audio-drop-item ${isDragThis ? 'drag-over' : ''} ${bothCopied ? 'copied-pair' : ''}`}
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
                            <span className={`speaker-tag ${isCucu ? 'cucu' : 'abah'}`}>
                              Blok {blockNum} · Speaker {spkCfg.speakerNum} - {spkCfg.label} ({spkCfg.voice})
                            </span>
                            <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                              {bothCopied && (
                                <span className="block-copied-pill">✓ Style &amp; Teks Tersalin</span>
                              )}
                              <span className="muted-note">{seg.line_id}</span>
                            </div>
                          </div>
                          <div className="audio-style-preview">
                            <strong>Style:</strong> {styleText}
                          </div>
                          <div className="audio-line-text">
                            <strong>Text:</strong> {speechText}
                          </div>
                        </div>

                        <div className="audio-line-controls" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className={`btn-step ${flags.style ? 'copied-done' : ''}`}
                            title="Salin style tetap karakter (Satu suara satu style)"
                            onClick={() => void handleCopyBlockField(lineKey, 'style', styleText)}
                          >
                            {recentCopyTag === `${lineKey}:style`
                              ? '✓ Style Tersalin'
                              : flags.style
                                ? '✓ Copy Style'
                                : 'Copy Style'}
                          </button>

                          <button
                            type="button"
                            className={`btn-step ${flags.text ? 'copied-done' : ''}`}
                            title="Salin teks ucapan + tag [emosi] tanpa nomor/nama speaker untuk kolom Text"
                            onClick={() => void handleCopyBlockField(lineKey, 'text', speechText)}
                          >
                            {recentCopyTag === `${lineKey}:text`
                              ? '✓ Teks Tersalin'
                              : flags.text
                                ? '✓ Copy Teks'
                                : 'Copy Teks'}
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
                              src={`${seg.audioPublicPath}?v=${refreshNonce}${seg.audioOffsetSec ? `#t=${seg.audioOffsetSec},${seg.audioOffsetSec + (seg.endSec - seg.startSec)}` : ""}`}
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
