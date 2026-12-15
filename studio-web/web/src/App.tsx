import React, { useCallback, useEffect, useState } from 'react';
import { AcpChatPanel } from './components/AcpChatPanel';
import { EpisodePreviewPlayer } from './components/EpisodePreviewPlayer';
import type {
  EpisodePreviewResponse,
  EpisodeSummary,
  PipelineJobState,
  PipelineStageTarget,
} from './types';

type LeftTab = 'acp' | 'pipeline' | 'manifest' | 'assets';

export const App: React.FC = () => {
  const [authRequired, setAuthRequired] = useState(false);
  const [authenticated, setAuthenticated] = useState(true);
  const [loginToken, setLoginToken] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);

  const [episodes, setEpisodes] = useState<EpisodeSummary[]>([]);
  const [selectedEpisodeId, setSelectedEpisodeId] = useState<string>('');
  const [previewData, setPreviewData] = useState<EpisodePreviewResponse | null>(null);
  const [pipelineState, setPipelineState] = useState<PipelineJobState | null>(null);

  const [leftTab, setLeftTab] = useState<LeftTab>('acp');
  const [selectedSceneId, setSelectedSceneId] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'live' | 'video'>('live');
  const [refreshNonce, setRefreshNonce] = useState(1);
  const [showLogs, setShowLogs] = useState(false);

  const [manifestDraft, setManifestDraft] = useState('');
  const [manifestMessage, setManifestMessage] = useState<string | null>(null);
  const [manifestError, setManifestError] = useState<string | null>(null);

  const [newEpId, setNewEpId] = useState('');
  const [newEpTitle, setNewEpTitle] = useState('');
  const [showNewEpForm, setShowNewEpForm] = useState(false);

  const loadHealthAndEpisodes = useCallback(async () => {
    const hRes = await fetch('/api/health');
    const h = await hRes.json();
    setAuthRequired(Boolean(h.authRequired));
    setAuthenticated(Boolean(h.authenticated));
    if (h.authRequired && !h.authenticated) return;

    const epRes = await fetch('/api/episodes');
    const epJson = await epRes.json();
    const list: EpisodeSummary[] = epJson.episodes || [];
    setEpisodes(list);
    setSelectedEpisodeId((cur) => {
      if (cur && list.some((e) => e.episodeId === cur)) return cur;
      return list.find((e) => e.episodeId === 'ep002_pos_ronda')?.episodeId || list[0]?.episodeId || '';
    });
  }, []);

  const loadPreview = useCallback(async (epId: string) => {
    if (!epId) return;
    const res = await fetch(`/api/episodes/${encodeURIComponent(epId)}/preview`);
    if (!res.ok) return;
    const data = (await res.json()) as EpisodePreviewResponse;
    setPreviewData(data);
    setPipelineState(data.pipeline);
    setManifestDraft(JSON.stringify(data.manifest, null, 2));
    setRefreshNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    void loadHealthAndEpisodes();
  }, [loadHealthAndEpisodes]);

  useEffect(() => {
    if (!selectedEpisodeId || !authenticated) return;
    setSelectedSceneId('all');
    setViewMode('live');
    void loadPreview(selectedEpisodeId);

    const es = new EventSource(
      `/api/episodes/${encodeURIComponent(selectedEpisodeId)}/pipeline/events`
    );
    es.onmessage = (ev) => {
      try {
        const st = JSON.parse(ev.data) as PipelineJobState;
        setPipelineState(st);
        if (!st.running && st.stage === 'done') {
          void loadPreview(selectedEpisodeId);
          void loadHealthAndEpisodes();
        }
      } catch {
        // ignore
      }
    };
    return () => {
      es.close();
    };
  }, [selectedEpisodeId, authenticated, loadPreview, loadHealthAndEpisodes]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: loginToken }),
    });
    const data = await res.json();
    if (!res.ok) {
      setLoginError(data.error || 'Login gagal');
      return;
    }
    setLoginToken('');
    await loadHealthAndEpisodes();
  };

  const handleCreateEpisode = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/episodes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ episodeId: newEpId.trim(), title: newEpTitle.trim() }),
    });
    const data = await res.json();
    if (!res.ok) {
      setManifestError(data.error || 'Gagal membuat episode.');
      return;
    }
    setNewEpId('');
    setNewEpTitle('');
    setShowNewEpForm(false);
    await loadHealthAndEpisodes();
    setSelectedEpisodeId(data.episodeId);
    setLeftTab('acp');
  };

  const handleRunPipeline = async (target: PipelineStageTarget) => {
    if (!selectedEpisodeId) return;
    setShowLogs(true);
    const res = await fetch(
      `/api/episodes/${encodeURIComponent(selectedEpisodeId)}/pipeline/run`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target }),
      }
    );
    const data = await res.json();
    if (!res.ok) {
      setManifestError(data.error || 'Gagal memulai pipeline.');
      return;
    }
    setPipelineState(data.pipeline);
  };

  const handleCancelPipeline = async () => {
    if (!selectedEpisodeId) return;
    const res = await fetch(
      `/api/episodes/${encodeURIComponent(selectedEpisodeId)}/pipeline/cancel`,
      { method: 'POST' }
    );
    const data = await res.json();
    if (res.ok) setPipelineState(data.pipeline);
  };

  const handleSaveManifest = async () => {
    if (!selectedEpisodeId) return;
    setManifestMessage(null);
    setManifestError(null);
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(manifestDraft);
    } catch (err) {
      setManifestError(`Format JSON tidak valid: ${err instanceof Error ? err.message : String(err)}`);
      return;
    }
    const res = await fetch(
      `/api/episodes/${encodeURIComponent(selectedEpisodeId)}/manifest`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ manifest: parsed }),
      }
    );
    const data = await res.json();
    if (!res.ok) {
      setManifestError(data.error || 'Gagal menyimpan manifest.');
      return;
    }
    if (data.preview) {
      setPreviewData({ ...data.preview, pipeline: pipelineState! });
      setRefreshNonce((n) => n + 1);
    }
    setManifestMessage(
      data.ok
        ? 'Manifest tersimpan & lolos audit 5 Hukum Visual Director.'
        : `Manifest tersimpan dengan catatan audit: ${(data.validationLogs || []).join(' | ')}`
    );
  };

  if (authRequired && !authenticated) {
    return (
      <div className="auth-wall">
        <form className="auth-card" onSubmit={(e) => void handleLogin(e)}>
          <h1>Cerita dari Abah — Studio Login</h1>
          <p>Masukkan WEB_STUDIO_TOKEN untuk mengakses Web Studio.</p>
          <input
            type="password"
            value={loginToken}
            onChange={(e) => setLoginToken(e.target.value)}
            placeholder="WEB_STUDIO_TOKEN"
            autoFocus
          />
          {loginError && <div className="error-banner">{loginError}</div>}
          <button type="submit" className="btn btn-primary">
            Masuk Studio
          </button>
        </form>
      </div>
    );
  }

  const isBusy = Boolean(pipelineState?.running);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <div className="brand-title">Cerita dari Abah · Web Studio</div>
          <div className="brand-sub">
            AI Director (`agy acp`) · Interactive Live Preview (`@remotion/player`) · Pipeline LXC + Kaggle
          </div>
        </div>

        <div className="topbar-controls">
          <select
            value={selectedEpisodeId}
            onChange={(e) => setSelectedEpisodeId(e.target.value)}
            aria-label="Pilih Episode"
          >
            {episodes.map((ep) => (
              <option key={ep.episodeId} value={ep.episodeId}>
                {ep.episodeId} — {ep.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowNewEpForm((v) => !v)}
          >
            + Episode Baru
          </button>
        </div>
      </header>

      {showNewEpForm && (
        <form className="new-ep-bar" onSubmit={(e) => void handleCreateEpisode(e)}>
          <input
            type="text"
            placeholder="ID episode (mis. ep003_hujan_sore)"
            value={newEpId}
            onChange={(e) => setNewEpId(e.target.value)}
            required
          />
          <input
            type="text"
            placeholder="Judul episode"
            value={newEpTitle}
            onChange={(e) => setNewEpTitle(e.target.value)}
            required
          />
          <button type="submit" className="btn btn-primary">
            Buat Episode
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => setShowNewEpForm(false)}>
            Batal
          </button>
        </form>
      )}

      <main className="main-grid">
        {/* Left Workspace Panel: ACP AI Director / Pipeline / Manifest / Assets */}
        <section className="panel left-panel">
          <div className="tab-bar">
            <button
              type="button"
              className={`tab-btn ${leftTab === 'acp' ? 'active' : ''}`}
              onClick={() => setLeftTab('acp')}
            >
              AI Director (`agy acp`)
            </button>
            <button
              type="button"
              className={`tab-btn ${leftTab === 'pipeline' ? 'active' : ''}`}
              onClick={() => setLeftTab('pipeline')}
            >
              Pipeline Stage
            </button>
            <button
              type="button"
              className={`tab-btn ${leftTab === 'manifest' ? 'active' : ''}`}
              onClick={() => setLeftTab('manifest')}
            >
              Manifest JSON
            </button>
            <button
              type="button"
              className={`tab-btn ${leftTab === 'assets' ? 'active' : ''}`}
              onClick={() => setLeftTab('assets')}
            >
              Aset ({previewData?.assets.length ?? 0})
            </button>
          </div>

          {leftTab === 'acp' && selectedEpisodeId && (
            <AcpChatPanel
              episodeId={selectedEpisodeId}
              onEpisodeUpdated={() => {
                void loadPreview(selectedEpisodeId);
                void loadHealthAndEpisodes();
              }}
            />
          )}

          {leftTab === 'pipeline' && selectedEpisodeId && (
            <div className="pipeline-tab">
              <p className="muted-note">
                Seluruh proses Python dibungkus <code>./scripts/safe_run.sh</code> (maks 2 core,
                single-concurrency) sesuai guardrail LXC.
              </p>
              <div className="stage-list">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={isBusy}
                  onClick={() => void handleRunPipeline('manifest')}
                >
                  Stage 1 · Audit Manifest (`01_manifest.py --strict-visual`)
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={isBusy}
                  onClick={() => void handleRunPipeline('audio')}
                >
                  Stage 2 · Voice TTS (`02_audio_base.py`)
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={isBusy}
                  onClick={() => void handleRunPipeline('kaggle')}
                >
                  Stage 3 · Kaggle Dual-T4 Assets + Whisper (`03_kaggle_burst.py`)
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={isBusy}
                  onClick={() => void handleRunPipeline('render')}
                >
                  Stage 4 · Render Cepat 24fps (`04_render_scenes.py --engine fast`)
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={isBusy}
                  onClick={() => void handleRunPipeline('mix')}
                >
                  Stage 5 · Audio Mastering + VA-API (`05_final_mix.py`)
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={isBusy}
                  onClick={() => void handleRunPipeline('full')}
                >
                  Jalankan Full Stage 1–5 Otomatis
                </button>
              </div>
            </div>
          )}

          {leftTab === 'manifest' && selectedEpisodeId && (
            <div className="manifest-tab">
              <textarea
                className="manifest-editor"
                value={manifestDraft}
                onChange={(e) => setManifestDraft(e.target.value)}
                spellCheck={false}
              />
              {manifestError && <div className="error-banner">{manifestError}</div>}
              {manifestMessage && <div className="ok-banner">{manifestMessage}</div>}
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={isBusy}
                  onClick={() => void handleSaveManifest()}
                >
                  Simpan & Audit Manifest (Refresh Preview)
                </button>
              </div>
            </div>
          )}

          {leftTab === 'assets' && (
            <div className="assets-grid">
              {(previewData?.assets || []).length === 0 ? (
                <div className="muted-note">Belum ada aset PNG di folder assets/ episode ini.</div>
              ) : (
                previewData?.assets.map((a) => (
                  <div key={a.assetId} className="asset-card">
                    <img src={a.url} alt={a.assetId} />
                    <div className="asset-label">{a.assetId}</div>
                  </div>
                ))
              )}
            </div>
          )}
        </section>

        {/* Right Main Panel: Action Bar, Live Preview Player, Logs */}
        <section className="panel right-panel">
          <div className="action-bar">
            <div>
              <h2 style={{ margin: 0, fontSize: 18 }}>
                {String(previewData?.manifest?.title || selectedEpisodeId || 'Pilih Episode')}
              </h2>
              <div className="status-line">
                {pipelineState?.statusMessage || 'Siap untuk preview atau render.'}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {isBusy && (
                <button
                  type="button"
                  className="btn btn-cancel"
                  onClick={() => void handleCancelPipeline()}
                >
                  Batalkan Proses
                </button>
              )}
              <button
                type="button"
                className="btn btn-primary"
                disabled={!selectedEpisodeId || isBusy}
                onClick={() => void handleRunPipeline('render')}
              >
                {isBusy ? `Proses (${pipelineState?.progress ?? 0}%)` : 'Render Cepat Stage 4'}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={!selectedEpisodeId || isBusy}
                onClick={() => void handleRunPipeline('mix')}
              >
                Final Mix (Stage 5)
              </button>
              {previewData?.hasVideo && (
                <a
                  className="btn btn-download"
                  href={`/api/episodes/${encodeURIComponent(selectedEpisodeId)}/video?download=1`}
                >
                  Download MP4
                </a>
              )}
            </div>
          </div>

          {pipelineState && (pipelineState.running || pipelineState.progress > 0) && (
            <div className="progress-bar-wrap">
              <div
                className="progress-bar-fill"
                style={{ width: `${pipelineState.progress}%` }}
              />
            </div>
          )}

          {pipelineState?.error && <div className="error-banner">{pipelineState.error}</div>}

          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-label">Durasi Estimasi</div>
              <div className="stat-value">{previewData?.totalDurationSec ?? 0}s</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Audio & Timings</div>
              <div className="stat-value">{previewData?.hasTimings ? 'Siap' : 'Draft'}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Word Timings</div>
              <div className="stat-value">{previewData?.hasWordTimings ? 'Whisper' : 'Lokal'}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Video Final</div>
              <div className="stat-value">{previewData?.hasVideo ? 'Tersedia' : 'Belum'}</div>
            </div>
          </div>

          {previewData && selectedEpisodeId && (
            <EpisodePreviewPlayer
              episodeId={selectedEpisodeId}
              scenes={previewData.scenes}
              selectedSceneId={selectedSceneId}
              onSelectScene={setSelectedSceneId}
              viewMode={viewMode}
              onChangeViewMode={setViewMode}
              hasVideo={previewData.hasVideo}
              refreshNonce={refreshNonce}
            />
          )}

          {pipelineState && pipelineState.logs.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <button
                type="button"
                className="logs-toggle"
                onClick={() => setShowLogs((v) => !v)}
              >
                <span>Log Pipeline ({pipelineState.logs.length} baris)</span>
                <span>{showLogs ? '▾ Sembunyikan' : '▸ Tampilkan'}</span>
              </button>
              {showLogs && (
                <div className="logs-box">
                  {pipelineState.logs.slice(-30).map((line, i) => (
                    <div key={i}>{line}</div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
