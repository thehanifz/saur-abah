import React, { useCallback, useEffect, useState } from 'react';
import { AcpChatPanel } from './components/AcpChatPanel';
import { EpisodePreviewPlayer } from './components/EpisodePreviewPlayer';
import { PipelineStepper } from './components/PipelineStepper';
import { SceneBeatInspector } from './components/SceneBeatInspector';
import { ScriptPreviewEditor } from './components/ScriptPreviewEditor';
import { StageAudioPanel } from './components/StageAudioPanel';
import { StageFinalMixPanel } from './components/StageFinalMixPanel';
import { StageKaggleAssetsPanel } from './components/StageKaggleAssetsPanel';
import type {
  EpisodePreviewResponse,
  EpisodeStageSummary,
  EpisodeSummary,
  PipelineJobState,
  PipelineStageTarget,
  StudioStep,
} from './types';

type DrawerTab = 'manifest' | 'assets' | 'logs';

const DEFAULT_STAGES: EpisodeStageSummary = {
  manifest: 'pending',
  audio: 'pending',
  kaggle: 'pending',
  render: 'pending',
  mix: 'pending',
};

export const App: React.FC = () => {
  const [authRequired, setAuthRequired] = useState(false);
  const [authenticated, setAuthenticated] = useState(true);
  const [loginToken, setLoginToken] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);

  const [episodes, setEpisodes] = useState<EpisodeSummary[]>([]);
  const [selectedEpisodeId, setSelectedEpisodeId] = useState<string>('');
  const [isDraft, setIsDraft] = useState(false);
  const [draftManifest, setDraftManifest] = useState<Record<string, any> | null>(null);
  const [draftResetNonce, setDraftResetNonce] = useState(1);

  const [activeStep, setActiveStep] = useState<StudioStep>(4);
  const [previewData, setPreviewData] = useState<EpisodePreviewResponse | null>(null);
  const [pipelineState, setPipelineState] = useState<PipelineJobState | null>(null);

  const [selectedSceneId, setSelectedSceneId] = useState<string>('s01');
  const [viewMode, setViewMode] = useState<'live' | 'video'>('live');
  const [refreshNonce, setRefreshNonce] = useState(1);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('logs');

  const [manifestDraft, setManifestDraft] = useState('');
  const [manifestMessage, setManifestMessage] = useState<string | null>(null);
  const [manifestError, setManifestError] = useState<string | null>(null);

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
      if (isDraft) return '';
      if (cur && list.some((e) => e.episodeId === cur)) return cur;
      return list.find((e) => e.episodeId === 'ep002_pos_ronda')?.episodeId || list[0]?.episodeId || '';
    });
  }, [isDraft]);

  const loadPreview = useCallback(async (epId: string) => {
    if (!epId) return;
    const res = await fetch(`/api/episodes/${encodeURIComponent(epId)}/preview`);
    if (!res.ok) return;
    const data = (await res.json()) as EpisodePreviewResponse;
    setPreviewData(data);
    setPipelineState(data.pipeline);
    setManifestDraft(JSON.stringify(data.manifest, null, 2));
    setSelectedSceneId((cur) => {
      if (cur === 'all') return 'all';
      if (data.scenes.some((s) => s.scene_id === cur)) return cur;
      return data.scenes[0]?.scene_id || 'all';
    });
    setRefreshNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    void loadHealthAndEpisodes();
  }, [loadHealthAndEpisodes]);

  useEffect(() => {
    if (isDraft || !selectedEpisodeId || !authenticated) return;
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
  }, [isDraft, selectedEpisodeId, authenticated, loadPreview, loadHealthAndEpisodes]);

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
      setLoginError(data.error || 'Token tidak cocok');
      return;
    }
    setLoginToken('');
    await loadHealthAndEpisodes();
  };

  const handleStartNewDraft = async () => {
    setManifestError(null);
    setManifestMessage(null);
    await fetch('/api/draft', { method: 'DELETE' }).catch(() => {});
    setIsDraft(true);
    setSelectedEpisodeId('');
    setDraftManifest(null);
    setPreviewData(null);
    setPipelineState(null);
    setManifestDraft('');
    setSelectedSceneId('s01');
    setDrawerOpen(false);
    setActiveStep(1);
    setDraftResetNonce((n) => n + 1);
  };

  const handleSelectEpisode = (epId: string) => {
    setManifestError(null);
    setManifestMessage(null);
    setIsDraft(false);
    setDraftManifest(null);
    setSelectedEpisodeId(epId);
  };

  const handleApproveDraft = async ({
    title,
    scenes,
    resolution,
    assets_to_generate,
    startAudio,
  }: {
    title: string;
    scenes: Array<Record<string, any>>;
    resolution: [number, number];
    assets_to_generate?: Array<Record<string, any>>;
    startAudio: boolean;
  }) => {
    setManifestError(null);
    const res = await fetch('/api/episodes/approve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, scenes, resolution, assets_to_generate, startAudio }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Gagal menyetujui draf naskah.');
    }
    setIsDraft(false);
    setDraftManifest(null);
    setSelectedEpisodeId(data.episodeId);
    if (data.preview) {
      setPreviewData(data.preview as EpisodePreviewResponse);
      setManifestDraft(JSON.stringify(data.preview.manifest, null, 2));
    }
    if (data.pipeline) {
      setPipelineState(data.pipeline as PipelineJobState);
    }
    await loadHealthAndEpisodes();
    setActiveStep(startAudio ? 2 : 1);
  };

  const handleSaveExistingScript = async ({
    title,
    scenes,
    resolution,
    startAudio,
  }: {
    title: string;
    scenes: Array<Record<string, any>>;
    resolution: [number, number];
    startAudio: boolean;
  }) => {
    if (!selectedEpisodeId) return;
    const res = await fetch(`/api/episodes/${encodeURIComponent(selectedEpisodeId)}/script`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, scenes, resolution }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Gagal menyimpan perubahan naskah.');
    }
    if (data.preview) {
      setPreviewData({ ...data.preview, pipeline: pipelineState! });
      setManifestDraft(JSON.stringify(data.preview.manifest, null, 2));
    }
    await loadHealthAndEpisodes();
    if (startAudio) {
      await handleRunPipeline('audio');
      setActiveStep(2);
    }
  };

  const handleRunPipeline = async (
    target: PipelineStageTarget,
    options?: {
      sceneId?: string;
      kaggleResume?: boolean;
      assetsOnly?: boolean;
      bgmDb?: number;
      roomToneDb?: number;
    }
  ) => {
    if (!selectedEpisodeId || isDraft) return;
    setManifestError(null);
    const res = await fetch(
      `/api/episodes/${encodeURIComponent(selectedEpisodeId)}/pipeline/run`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target,
          sceneId: options?.sceneId,
          kaggleResume: options?.kaggleResume,
          assetsOnly: options?.assetsOnly,
          bgmDb: options?.bgmDb,
          roomToneDb: options?.roomToneDb,
        }),
      }
    );
    const data = await res.json();
    if (!res.ok) {
      setManifestError(data.error || 'Gagal memulai proses produksi.');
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

  const handleResetKaggle = async () => {
    const res = await fetch('/api/kaggle/reset', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Gagal mereset antrean Kaggle.');
    }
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
      setManifestError(data.error || 'Gagal menyimpan naskah.');
      return;
    }
    if (data.preview) {
      setPreviewData({ ...data.preview, pipeline: pipelineState! });
      setManifestDraft(JSON.stringify(data.preview.manifest, null, 2));
      setRefreshNonce((n) => n + 1);
    }
    setManifestMessage(
      data.ok
        ? 'Naskah tersimpan & lolos pemeriksaan visual.'
        : `Tersimpan dengan catatan: ${(data.validationLogs || []).join(' | ')}`
    );
  };

  if (authRequired && !authenticated) {
    return (
      <div className="auth-wall">
        <form className="auth-card" onSubmit={(e) => void handleLogin(e)}>
          <h1>Cerita dari Abah — Studio</h1>
          <p>Masukkan kunci akses untuk membuka studio.</p>
          <input
            type="password"
            value={loginToken}
            onChange={(e) => setLoginToken(e.target.value)}
            placeholder="Kunci Akses Studio"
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
  const inspectorSceneId =
    selectedSceneId === 'all' ? previewData?.scenes[0]?.scene_id || 's01' : selectedSceneId;
  const activeManifest = isDraft ? draftManifest : (previewData?.manifest ?? null);
  const resArr = activeManifest?.resolution as number[] | undefined;
  const manifestRes: [number, number] =
    Array.isArray(resArr) && resArr.length === 2
      ? [Number(resArr[0]), Number(resArr[1])]
      : [1920, 1080];
  const ratioLabel = manifestRes[0] < manifestRes[1] ? '9:16 Short' : '16:9 Long';

  return (
    <div className="studio-shell">
      {/* Compact Header */}
      <header className="studio-topbar">
        <div className="brand-group">
          <div className="brand-title">Cerita dari Abah · Studio Kreator</div>
          <div className="episode-chips">
            <span className="meta-pill">
              {isDraft
                ? 'Draf Episode Baru'
                : `${previewData?.scenes.length ?? 0} Scene · ${previewData?.totalDurationSec ?? 0} Detik`}
            </span>
            <span className="meta-pill">{ratioLabel}</span>
            {!isDraft && previewData && (
              <span className="meta-pill">
                {previewData.hasWordTimings ? 'Sinkron Tepat' : 'Sinkron Standar'}
              </span>
            )}
          </div>
        </div>

        <div className="topbar-controls">
          <select
            value={isDraft ? '' : selectedEpisodeId}
            onChange={(e) => {
              if (e.target.value) handleSelectEpisode(e.target.value);
            }}
            aria-label="Pilih Episode"
          >
            {isDraft && <option value="">(Draf Episode Baru Aktif)</option>}
            {episodes.map((ep) => (
              <option key={ep.episodeId} value={ep.episodeId}>
                {ep.episodeId} — {ep.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void handleStartNewDraft()}
          >
            + Episode Baru
          </button>
        </div>
      </header>

      {/* Horizontal 5-Step Interactive Production Stepper */}
      <PipelineStepper
        episodeId={selectedEpisodeId}
        isDraft={isDraft}
        activeStep={activeStep}
        onSelectStep={setActiveStep}
        stageStates={previewData?.stageStates ?? DEFAULT_STAGES}
        pipelineState={pipelineState}
        hasVideo={Boolean(previewData?.hasVideo)}
        onRunStage={(t) => void handleRunPipeline(t)}
        onCancel={() => void handleCancelPipeline()}
      />

      {pipelineState?.error && <div className="error-banner">{pipelineState.error}</div>}
      {manifestError && <div className="error-banner">{manifestError}</div>}

      {/* Stage 1: Script Workspace (NO irrelevant image/video preview) */}
      {activeStep === 1 ? (
        <main className="workspace-step1">
          <section className="col-panel col-left">
            <AcpChatPanel
              episodeId={selectedEpisodeId}
              isDraft={isDraft}
              activeStep={activeStep}
              activeSceneId={inspectorSceneId}
              resetNonce={draftResetNonce}
              onEpisodeUpdated={() => {
                if (selectedEpisodeId) void loadPreview(selectedEpisodeId);
                void loadHealthAndEpisodes();
              }}
              onDraftUpdated={(draft) => setDraftManifest(draft)}
            />
          </section>

          <section className="col-panel col-script-right">
            <ScriptPreviewEditor
              episodeId={selectedEpisodeId}
              isDraft={isDraft}
              manifest={activeManifest}
              isBusy={isBusy}
              onSaveDraftLocal={(upd) => setDraftManifest(upd)}
              onApproveDraft={handleApproveDraft}
              onSaveExistingScript={handleSaveExistingScript}
              onGoToStep={(s) => setActiveStep(s)}
            />
          </section>
        </main>
      ) : activeStep === 5 && selectedEpisodeId ? (
        <StageFinalMixPanel
          episodeId={selectedEpisodeId}
          previewData={previewData}
          pipelineState={pipelineState}
          refreshNonce={refreshNonce}
          isBusy={isBusy}
          onRunMix={(opts) => void handleRunPipeline('mix', opts)}
        />
      ) : (
        /* Stages 2, 3, 4: 3-Column Single-Screen Workspace (28% Left / 42% Center / 30% Right) */
        <main className="workspace-3col">
          <section className="col-panel col-left">
            {selectedEpisodeId && (
              <AcpChatPanel
                episodeId={selectedEpisodeId}
                isDraft={false}
                activeStep={activeStep}
                activeSceneId={inspectorSceneId}
                resetNonce={draftResetNonce}
                onEpisodeUpdated={() => {
                  void loadPreview(selectedEpisodeId);
                  void loadHealthAndEpisodes();
                }}
                onDraftUpdated={() => {}}
              />
            )}
          </section>

          <section className="col-panel col-center">
            {activeStep === 2 && (
              <StageAudioPanel
                episodeId={selectedEpisodeId}
                previewData={previewData}
                pipelineState={pipelineState}
                selectedSceneId={inspectorSceneId}
                refreshNonce={refreshNonce}
                isBusy={isBusy}
                onSelectScene={(sid) => setSelectedSceneId(sid)}
                onPreviewUpdated={(pv) => {
                  setPreviewData({ ...pv, pipeline: pipelineState! });
                  setManifestDraft(JSON.stringify(pv.manifest, null, 2));
                  setRefreshNonce((n) => n + 1);
                  void loadHealthAndEpisodes();
                }}
                onGenerateAllAudio={() => void handleRunPipeline('audio')}
                onGoNextStep={() => setActiveStep(3)}
              />
            )}

            {activeStep === 3 && (
              <StageKaggleAssetsPanel
                episodeId={selectedEpisodeId}
                previewData={previewData}
                pipelineState={pipelineState}
                kaggleKernel={previewData?.kaggleKernel || 'thehanifz/saur-abah-burst-worker'}
                isBusy={isBusy}
                onRunKaggle={(opts) =>
                  void handleRunPipeline('kaggle', {
                    kaggleResume: opts?.resume,
                    assetsOnly: opts?.assetsOnly,
                  })
                }
                onResetKaggle={handleResetKaggle}
                onPreviewUpdated={(pv) => {
                  setPreviewData({ ...pv, pipeline: pipelineState! });
                  setManifestDraft(JSON.stringify(pv.manifest, null, 2));
                  setRefreshNonce((n) => n + 1);
                }}
                onGoNextStep={() => setActiveStep(4)}
              />
            )}

            {activeStep === 4 && (
              <>
                {previewData && selectedEpisodeId ? (
                  <EpisodePreviewPlayer
                    episodeId={selectedEpisodeId}
                    scenes={previewData.scenes}
                    resolution={manifestRes}
                    selectedSceneId={selectedSceneId}
                    onSelectScene={setSelectedSceneId}
                    viewMode={viewMode}
                    onChangeViewMode={setViewMode}
                    hasVideo={previewData.hasVideo}
                    refreshNonce={refreshNonce}
                  />
                ) : (
                  <div className="empty-player">Pilih atau buat episode untuk melihat pratinjau.</div>
                )}

                {/* Collapsible Drawer Below Player (Closed by Default) */}
                <div className="bottom-drawer">
                  <div className="drawer-header">
                    <button
                      type="button"
                      className="drawer-toggle-btn"
                      onClick={() => setDrawerOpen((v) => !v)}
                    >
                      <span>
                        Detail Lanjutan (Naskah JSON · Galeri Aset{' '}
                        {previewData?.assets.length ?? 0} · Log {pipelineState?.logs.length ?? 0})
                      </span>
                      <span>{drawerOpen ? '▾ Tutup' : '▸ Buka'}</span>
                    </button>

                    {drawerOpen && (
                      <div className="drawer-tabs">
                        <button
                          type="button"
                          className={`pill-btn ${drawerTab === 'logs' ? 'active' : ''}`}
                          onClick={() => setDrawerTab('logs')}
                        >
                          Log Proses ({pipelineState?.logs.length ?? 0})
                        </button>
                        <button
                          type="button"
                          className={`pill-btn ${drawerTab === 'assets' ? 'active' : ''}`}
                          onClick={() => setDrawerTab('assets')}
                        >
                          Galeri Aset ({previewData?.assets.length ?? 0})
                        </button>
                        <button
                          type="button"
                          className={`pill-btn ${drawerTab === 'manifest' ? 'active' : ''}`}
                          onClick={() => setDrawerTab('manifest')}
                        >
                          Naskah JSON
                        </button>
                      </div>
                    )}
                  </div>

                  {drawerOpen && (
                    <div className="drawer-body">
                      {drawerTab === 'logs' && (
                        <div className="logs-box">
                          {(pipelineState?.logs || []).length === 0 ? (
                            <div className="muted-note">
                              Belum ada aktivitas produksi pada sesi ini.
                            </div>
                          ) : (
                            pipelineState!.logs
                              .slice(-40)
                              .map((line, i) => <div key={i}>{line}</div>)
                          )}
                        </div>
                      )}

                      {drawerTab === 'assets' && (
                        <div className="assets-grid">
                          {(previewData?.assets || []).length === 0 ? (
                            <div className="muted-note">
                              Belum ada aset gambar. Unggah atau proses tahap 3 (Aset Kaggle).
                            </div>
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

                      {drawerTab === 'manifest' && (
                        <div className="manifest-drawer-box">
                          <textarea
                            className="manifest-editor"
                            value={manifestDraft}
                            onChange={(e) => setManifestDraft(e.target.value)}
                            spellCheck={false}
                          />
                          {manifestMessage && <div className="ok-banner">{manifestMessage}</div>}
                          <button
                            type="button"
                            className="btn btn-primary"
                            disabled={isBusy}
                            onClick={() => void handleSaveManifest()}
                          >
                            Simpan & Terapkan JSON
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </section>

          <section className="col-panel col-right">
            {selectedEpisodeId && (
              <SceneBeatInspector
                episodeId={selectedEpisodeId}
                manifest={previewData?.manifest ?? null}
                sceneId={inspectorSceneId}
                availableAssets={previewData?.assets ?? []}
                isBusy={isBusy}
                onSelectScene={(sid) => setSelectedSceneId(sid)}
                onSaved={(data) => {
                  if (data.preview) {
                    setPreviewData({ ...data.preview, pipeline: pipelineState! });
                    setManifestDraft(JSON.stringify(data.preview.manifest, null, 2));
                    setRefreshNonce((n) => n + 1);
                  }
                }}
                onRenderScene={async (target, sid) => {
                  await handleRunPipeline(target, { sceneId: sid });
                }}
              />
            )}
          </section>
        </main>
      )}
    </div>
  );
};
