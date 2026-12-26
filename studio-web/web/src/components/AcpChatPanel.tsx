import React, { useEffect, useRef, useState } from 'react';
import type { AcpHistoryMessage, AcpTaskMode, StudioStep } from '../types';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
}

interface ToolLogItem {
  id: string;
  label: string;
  allowed?: boolean;
}

interface AcpChatPanelProps {
  episodeId: string;
  isDraft: boolean;
  activeStep: StudioStep;
  activeSceneId: string;
  resetNonce: number;
  onEpisodeUpdated: () => void;
  onDraftUpdated: (draft: Record<string, any> | null) => void;
  onCollapse?: () => void;
}

function isNormalAcpExit(msg: string): boolean {
  return /\bcode\s*=\s*0\b/i.test(msg);
}

const MODE_TABS: Array<{ id: AcpTaskMode; label: string }> = [
  { id: 'script', label: '1. Ide & Naskah' },
  { id: 'visual', label: '2. Visual & Beats' },
  { id: 'scene_revision', label: '3. Revisi Scene' },
];

export const AcpChatPanel: React.FC<AcpChatPanelProps> = ({
  episodeId,
  isDraft,
  activeStep,
  activeSceneId,
  resetNonce,
  onEpisodeUpdated,
  onDraftUpdated,
  onCollapse,
}) => {
  const sessionKey = isDraft ? 'draft_new' : `ep_${episodeId || 'default'}`;
  const lockedSceneId = activeSceneId === 'all' ? 's01' : activeSceneId;

  const [mode, setMode] = useState<AcpTaskMode>('script');
  const [durationMode, setDurationMode] = useState<'short_90s' | 'long_13m_20scenes'>('short_90s');
  const [tone, setTone] = useState('Hangat nostalgic & komedi ringan');
  const [bgTheme, setBgTheme] = useState<'alternating' | 'paper_warm' | 'dark_editorial'>('alternating');
  const [allow3d, setAllow3d] = useState(false);
  const [beatPacing, setBeatPacing] = useState<'3-4s_snappy' | '4-5.5s_calm'>('3-4s_snappy');

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streamText, setStreamText] = useState('');
  const [toolLogs, setToolLogs] = useState<ToolLogItem[]>([]);
  const [promptInput, setPromptInput] = useState('');
  const [allowPipelineExec, setAllowPipelineExec] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const onEpisodeUpdatedRef = useRef(onEpisodeUpdated);
  const onDraftUpdatedRef = useRef(onDraftUpdated);
  onEpisodeUpdatedRef.current = onEpisodeUpdated;
  onDraftUpdatedRef.current = onDraftUpdated;

  useEffect(() => {
    if (activeStep === 1) setMode('script');
    else if (activeStep === 3) setMode('visual');
    else if (activeStep === 2 || activeStep === 4 || activeStep === 5) setMode('scene_revision');
  }, [activeStep]);

  useEffect(() => {
    setMessages([]);
    setStreamText('');
    setToolLogs([]);
    setErrorMsg(null);
    setPromptInput('');

    let cancelled = false;
    const historyUrl = isDraft
      ? '/api/acp/history?isDraft=1'
      : `/api/acp/history?episodeId=${encodeURIComponent(episodeId)}&isDraft=0`;
    fetch(historyUrl)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { messages?: AcpHistoryMessage[] } | null) => {
        if (cancelled || !data || !Array.isArray(data.messages)) return;
        setMessages(
          data.messages.map((m, idx) => ({
            id: `hist-${m.ts}-${idx}`,
            role: m.role === 'user' ? 'user' : 'assistant',
            text: m.text,
          }))
        );
      })
      .catch(() => {
        // ignore history fetch failure
      });

    const es = new EventSource(`/api/acp/events?sessionKey=${encodeURIComponent(sessionKey)}`);
    es.onmessage = (ev) => {
      try {
        const payload = JSON.parse(ev.data) as { type: string; data: Record<string, any> };
        if (payload.type === 'status') {
          setBusy(Boolean(payload.data?.busy));
        } else if (payload.type === 'chunk') {
          setStreamText((prev) => prev + String(payload.data?.text || ''));
        } else if (payload.type === 'tool_call') {
          const title = String(payload.data?.title || 'proses');
          const status = String(payload.data?.status || 'berjalan');
          setToolLogs((prev) => [
            ...prev.slice(-6),
            { id: `${Date.now()}-${Math.random()}`, label: `• ${title} (${status})` },
          ]);
        } else if (payload.type === 'permission') {
          const allow = Boolean(payload.data?.allow);
          const reason = String(payload.data?.reason || '');
          setToolLogs((prev) => [
            ...prev.slice(-6),
            {
              id: `${Date.now()}-${Math.random()}`,
              label: `${allow ? '✓' : '✕'} ${reason}`,
              allowed: allow,
            },
          ]);
        } else if (payload.type === 'done') {
          setStreamText('');
          if (isDraft) {
            fetch('/api/draft')
              .then((r) => (r.ok ? r.json() : null))
              .then((d) => {
                if (d?.draft) onDraftUpdatedRef.current(d.draft);
              })
              .catch(() => {});
          } else {
            onEpisodeUpdatedRef.current();
          }
        } else if (payload.type === 'error') {
          const errText = String(payload.data?.error || 'Gagal berkomunikasi dengan Co-Director AI.');
          if (!isNormalAcpExit(errText)) {
            setErrorMsg(errText);
          }
        }
      } catch {
        // ignore malformed event
      }
    };
    return () => {
      cancelled = true;
      es.close();
    };
  }, [sessionKey, episodeId, isDraft, resetNonce]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamText]);

  const sendPrompt = async (customText?: string) => {
    const text = (customText ?? promptInput).trim();
    if (!text || busy) return;
    if (!customText) setPromptInput('');
    setErrorMsg(null);
    setStreamText('');
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text }]);
    setBusy(true);

    try {
      const resp = await fetch('/api/acp/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionKey,
          episodeId: isDraft ? undefined : episodeId,
          isDraft,
          mode,
          sceneId: mode === 'scene_revision' ? lockedSceneId : undefined,
          form: { durationMode, tone, bgTheme, beatPacing, allow3d },
          text,
          allowPipelineExec: isDraft ? false : allowPipelineExec,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json.error || 'Gagal memproses permintaan Co-Director.');
      }
      if (Array.isArray(json.messages)) {
        setMessages(
          (json.messages as AcpHistoryMessage[]).map((m, idx) => ({
            id: `msg-${m.ts}-${idx}`,
            role: m.role === 'user' ? 'user' : 'assistant',
            text: m.text,
          }))
        );
      } else if (json.reply) {
        setMessages((prev) => [
          ...prev,
          { id: `a-${Date.now()}`, role: 'assistant', text: String(json.reply) },
        ]);
      }
      if (isDraft) {
        if (json.draftManifest) onDraftUpdatedRef.current(json.draftManifest as Record<string, any>);
      } else {
        onEpisodeUpdatedRef.current();
      }
    } catch (err) {
      const errText = err instanceof Error ? err.message : String(err);
      if (!isNormalAcpExit(errText)) {
        setErrorMsg(errText);
      }
    } finally {
      setBusy(false);
      setStreamText('');
    }
  };

  const stopAgent = async () => {
    await fetch('/api/acp/stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionKey }),
    });
    setBusy(false);
    setStreamText('');
  };

  const clearHistory = async () => {
    await fetch('/api/acp/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionKey,
        episodeId: isDraft ? undefined : episodeId,
        isDraft,
      }),
    });
    setMessages([]);
    setToolLogs([]);
    setStreamText('');
  };

  return (
    <div className="acp-panel">
      <div className="codirector-header">
        <div>
          <div className="panel-heading">Co-Director AI</div>
          <div className="muted-note">
            {isDraft ? 'Mode draf baru' : `Sesi tersimpan (${episodeId})`}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          {messages.length > 0 && !busy && (
            <button
              type="button"
              className="btn-step subtle"
              title="Hapus riwayat chat sesi ini"
              onClick={() => void clearHistory()}
            >
              Reset Chat
            </button>
          )}
          <button
            type="button"
            className={`lock-pill ${allowPipelineExec && !isDraft ? 'unlocked' : 'locked'}`}
            title={
              allowPipelineExec && !isDraft
                ? 'Co-Director diizinkan menjalankan tahap produksi secara otomatis'
                : 'Mode aman: Co-Director hanya menulis draf naskah/visual tanpa menjalankan render'
            }
            onClick={() => setAllowPipelineExec((v) => !v)}
          >
            {allowPipelineExec && !isDraft ? '🔓 Boleh Eksekusi' : '🔒 Hanya Draf'}
          </button>
          {onCollapse && (
            <button
              type="button"
              className="btn-icon"
              title="Ciutkan Panel Co-Director AI"
              onClick={onCollapse}
            >
              »
            </button>
          )}
        </div>
      </div>

      <div className="mode-tabs">
        {MODE_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`tab-btn ${mode === t.id ? 'active' : ''}`}
            onClick={() => setMode(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Mode-specific compact controls */}
      <div className="mode-form-card">
        {mode === 'script' && (
          <div className="mode-form-grid">
            <div>
              <label className="field-label">Format Durasi</label>
              <select
                value={durationMode}
                onChange={(e) =>
                  setDurationMode(e.target.value as 'short_90s' | 'long_13m_20scenes')
                }
              >
                <option value="short_90s">2–3 Menit Short (4–6 Scene)</option>
                <option value="long_13m_20scenes">14–16 Menit Long-Form (14–16 Scene · Muse)</option>
              </select>
            </div>
            <div>
              <label className="field-label">Nuansa Cerita</label>
              <select value={tone} onChange={(e) => setTone(e.target.value)}>
                <option value="Hangat nostalgic & komedi ringan">Hangat & Komedi</option>
                <option value="Reflektif, bijak & menyentuh">Reflektif & Bijak</option>
                <option value="Ceria penuh perbandingan dulu vs sekarang">Dulu vs Sekarang</option>
              </select>
            </div>
          </div>
        )}

        {mode === 'visual' && (
          <div className="mode-form-grid">
            <div>
              <label className="field-label">Tema Latar</label>
              <select
                value={bgTheme}
                onChange={(e) =>
                  setBgTheme(e.target.value as 'alternating' | 'paper_warm' | 'dark_editorial')
                }
              >
                <option value="alternating">Bergantian Hangat & Gelap</option>
                <option value="paper_warm">Kertas Hangat</option>
                <option value="dark_editorial">Gelap Editorial</option>
              </select>
            </div>
            <div>
              <label className="field-label">Ritme Beat</label>
              <select
                value={beatPacing}
                onChange={(e) =>
                  setBeatPacing(e.target.value as '3-4s_snappy' | '4-5.5s_calm')
                }
              >
                <option value="3-4s_snappy">3–4 detik (Dinamis)</option>
                <option value="4-5.5s_calm">4–5,5 detik (Tenang)</option>
              </select>
            </div>
            <div className="full-span">
              <label className="field-label" htmlFor="visual-dimension">Dimensi Visual</label>
              <select
                id="visual-dimension"
                value={allow3d ? '3d' : '2d'}
                onChange={(e) => setAllow3d(e.target.value === '3d')}
              >
                <option value="2d">2D saja</option>
                <option value="3d">Boleh 3D (koin & teko, maks. 2 beat per scene)</option>
              </select>
            </div>
            <button
              type="button"
              className="btn-chip full-span"
              disabled={busy}
              onClick={() =>
                void sendPrompt(
                  'Isi daftar aset komponen terpisah & beats visual 3–5 detik sesuai naskah dialog yang sudah ada tanpa mengubah satu kata pun di dialog.'
                )
              }
            >
              Rancang Visual & Beats dari Naskah Sekarang
            </button>
          </div>
        )}

        {mode === 'scene_revision' && (
          <div className="scene-lock-box">
            <div className="scene-lock-badge">
              Terkunci ke Scene: <strong>{lockedSceneId}</strong>
            </div>
            <div className="quick-prompts">
              {activeStep === 2 ? (
                <>
                  <button
                    type="button"
                    className="btn-chip"
                    disabled={busy}
                    onClick={() =>
                      void sendPrompt(
                        `Perbaiki pelafalan tts_text (tambahkan aksen 'é' taling yang tepat, tanpa mengubah display_text) dan panggilan 'Jang' khusus di scene ${lockedSceneId}.`
                      )
                    }
                  >
                    Rapikan Aksen é &amp; TTS
                  </button>
                  <button
                    type="button"
                    className="btn-chip"
                    disabled={busy}
                    onClick={() =>
                      void sendPrompt(
                        `Tambahkan tag vokal ekspresif (<laugh>, <sigh>, <gasp>) dan emotion_style yang natural untuk Google AI Studio khusus pada scene ${lockedSceneId}.`
                      )
                    }
                  >
                    Tambah Ekspresi Vokal
                  </button>
                  <button
                    type="button"
                    className="btn-chip"
                    disabled={busy}
                    onClick={() =>
                      void sendPrompt(
                        `Sesuaikan nuansa bahasa Sunda-Indonesia (~20% Abah, ~10% Cucu) tetap ramah penonton nasional khusus di scene ${lockedSceneId}.`
                      )
                    }
                  >
                    Cek Bahasa Sunda-Indo
                  </button>
                </>
              ) : activeStep === 5 ? (
                <>
                  <button
                    type="button"
                    className="btn-chip"
                    disabled={busy}
                    onClick={() =>
                      void sendPrompt(
                        `Tinjau kesiapan transisi & penutup dialog scene ${lockedSceneId} sebelum Final Mix.`
                      )
                    }
                  >
                    Cek Sebelum Final Mix
                  </button>
                  <button
                    type="button"
                    className="btn-chip"
                    disabled={busy}
                    onClick={() =>
                      void sendPrompt(
                        `Jalankan pemeriksaan akhir manifest & aset episode ini tanpa mengubah dialog.`
                      )
                    }
                  >
                    Audit Manifest Akhir
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn-chip"
                    disabled={busy}
                    onClick={() =>
                      void sendPrompt(
                        `Perbaiki pelafalan teks suara dan ejaan baku teks layar khusus di scene ${lockedSceneId}.`
                      )
                    }
                  >
                    Rapikan Pelafalan
                  </button>
                  <button
                    type="button"
                    className="btn-chip"
                    disabled={busy}
                    onClick={() =>
                      void sendPrompt(
                        `Sesuaikan kata kunci gambar dan aset visual khusus pada scene ${lockedSceneId} agar sinkron dengan suara.`
                      )
                    }
                  >
                    Sinkron Visual
                  </button>
                  <button
                    type="button"
                    className="btn-chip"
                    disabled={busy}
                    onClick={() =>
                      void sendPrompt(
                        `Seimbangkan ritme durasi beat 3–5 detik khusus di scene ${lockedSceneId} lalu jalankan validasi naskah.`
                      )
                    }
                  >
                    Atur Tempo Beat
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {toolLogs.length > 0 && (
        <div className="tool-log-box">
          {toolLogs.map((item) => (
            <div
              key={item.id}
              className={`tool-log-line ${
                item.allowed === false ? 'denied' : item.allowed === true ? 'allowed' : ''
              }`}
            >
              {item.label}
            </div>
          ))}
        </div>
      )}

      <div className="chat-scroll">
        {messages.length === 0 && !streamText && (
          <div className="chat-empty">
            {mode === 'script' &&
              'Tulis topik cerita (mis. "nostalgia nonton layar tancap di lapangan") untuk menyusun dialog Abah & Cucu.'}
            {mode === 'visual' &&
              'Atur tema & ritme di atas, lalu minta Co-Director menyusun aset gambar dan beat visual 3–5 detik.'}
            {mode === 'scene_revision' &&
              `Mode revisi fokus hanya pada scene ${lockedSceneId}. Pilih quick-chip atau ketik perbaikan khusus untuk adegan ini.`}
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`chat-bubble ${m.role}`}>
            <div className="chat-role">{m.role === 'user' ? 'Kreator' : 'Co-Director AI'}</div>
            <div className="chat-text">{m.text}</div>
          </div>
        ))}
        {streamText && (
          <div className="chat-bubble assistant">
            <div className="chat-role">Co-Director AI (mengetik...)</div>
            <div className="chat-text">{streamText}</div>
          </div>
        )}
        <div ref={chatEndRef} />
      </div>

      {errorMsg && <div className="error-banner">{errorMsg}</div>}

      <div className="chat-input-sticky">
        <textarea
          rows={2}
          value={promptInput}
          onChange={(e) => setPromptInput(e.target.value)}
          placeholder={
            mode === 'script'
              ? 'Ketik topik atau ide cerita episode ini...'
              : mode === 'visual'
                ? 'Tambahkan catatan gaya visual atau aset...'
                : `Tulis revisi khusus untuk ${lockedSceneId}...`
          }
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              void sendPrompt();
            }
          }}
        />
        <div className="chat-send-col">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !promptInput.trim()}
            onClick={() => void sendPrompt()}
          >
            {busy ? '...' : 'Kirim'}
          </button>
          {busy && (
            <button type="button" className="btn btn-cancel" onClick={() => void stopAgent()}>
              Stop
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
