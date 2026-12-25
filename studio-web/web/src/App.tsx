import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AcpChatPanel } from './components/AcpChatPanel';
import { EpisodePreviewPlayer } from './components/EpisodePreviewPlayer';
import { SceneBeatInspector } from './components/SceneBeatInspector';
import { ScriptPreviewEditor } from './components/ScriptPreviewEditor';
import { StageAudioPanel } from './components/StageAudioPanel';
import { StageFinalMixPanel } from './components/StageFinalMixPanel';
import { StageKaggleAssetsPanel } from './components/StageKaggleAssetsPanel';
import { StudioSidebar, type UtilityPanelMode } from './components/StudioSidebar';
import type {
  EpisodePreviewResponse,
  EpisodeStageSummary,
  EpisodeSummary,
  PipelineJobState,
  PipelineStageTarget,
  StudioStep,
} from './types';

const DEFAULT_STAGES: EpisodeStageSummary = {
  manifest: 'pending',
  audio: 'pending',
  kaggle: 'pending',
  render: 'pending',
  mix: 'pending',
};

const STEP_LABELS: Record<StudioStep, string> = {
  1: '1. Naskah',
  2: '2. Suara',
  3: '3. Aset Kaggle',
  4: '4. Rakit Video',
  5: '5. Final Mix & Unduh',
};

const STORAGE_EP_KEY = 'saur_abah_last_episode';
const STORAGE_STEP_KEY = 'saur_abah_last_step';

function readInitialSelection(): { episodeId: string; step: StudioStep; isDraft: boolean } {
  try {
    const params = new URLSearchParams(window.location.search);
    const stepRaw = Number(params.get('step') || window.localStorage.getItem(STORAGE_STEP_KEY) || '4');
    const step = (stepRaw >= 1 && stepRaw <= 5 ? stepRaw : 4) as StudioStep;
    if (params.get('draft') === '1') {
      return { episodeId: '', step: 1, isDraft: true };
    }
    const epFromUrl = (params.get('episode') || '').trim();
    const epFromStorage = (window.localStorage.getItem(STORAGE_EP_KEY) || '').trim();
    return {
      episodeId: epFromUrl || epFromStorage,
      step,
      isDraft: false,
    };
  } catch {
    return { episodeId: '', step: 4, isDraft: false };
  }
}

export const App: React.FC = () => {
  const initialSel = useRef(readInitialSelection()).current;
  const [authRequired, setAuthRequired] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [authChecking, setAuthChecking] = useState(true);
  const [authCheckError, setAuthCheckError] = useState<string | null>(null);
  const [loginToken, setLoginToken] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);

  const [episodes, setEpisodes] = useState<EpisodeSummary[]>([]);
  const [selectedEpisodeId, setSelectedEpisodeId] = useState<string>(initialSel.episodeId);
  const [isDraft, setIsDraft] = useState(initialSel.isDraft);
  const isDraftRef = useRef(isDraft);
  isDraftRef.current = isDraft;
  const [draftManifest, setDraftManifest] = useState<Record<string, any> | null>(null);
  const [draftResetNonce, setDraftResetNonce] = useState(1);

  const [activeStep, setActiveStep] = useState<StudioStep>(initialSel.step);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [quickPreviewOpen, setQuickPreviewOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [utilityModal, setUtilityModal] = useState<UtilityPanelMode>(null);

  const [previewData, setPreviewData] = useState<EpisodePreviewResponse | null>(null);
  const [pipelineState, setPipelineState] = useState<PipelineJobState | null>(null);

  const [selectedSceneId, setSelectedSceneId] = useState<string>('s01');
  const [viewMode, setViewMode] = useState<'live' | 'video'>('live');
  const [refreshNonce, setRefreshNonce] = useState(1);

  const [manifestDraft, setManifestDraft] = useState('');
  const [manifestMessage, setManifestMessage] = useState<string | null>(null);
  const [manifestError, setManifestError] = useState<string | null>(null);

  const loadHealthAndEpisodes = useCallback(async (preferredEpisodeId?: string) => {
    setAuthCheckError(null);
    try {
      const hRes = await fetch('/api/health');
      if (!hRes.ok) throw new Error(`Health check gagal (${hRes.status}).`);
      const h = await hRes.json();
      setAuthRequired(Boolean(h.authRequired));
      setAuthenticated(Boolean(h.authenticated));
      if (h.authRequired && !h.authenticated) return;

      const epRes = await fetch('/api/episodes');
      if (!epRes.ok) throw new Error(`Gagal memuat daftar episode (${epRes.status}).`);
      const epJson = await epRes.json();
      const list: EpisodeSummary[] = epJson.episodes || [];
      setEpisodes(list);
      setSelectedEpisodeId((cur) => {
        if (preferredEpisodeId && list.some((e) => e.episodeId === preferredEpisodeId)) return preferredEpisodeId;
        if (isDraftRef.current) return '';
        if (cur && list.some((e) => e.episodeId === cur)) return cur;
        try {
          const saved = (window.localStorage.getItem(STORAGE_EP_KEY) || '').trim();
          if (saved && list.some((e) => e.episodeId === saved)) return saved;
        } catch {
          // ignore storage restrictions
        }
        const numbered = list.filter((e) => /^ep\d+/i.test(e.episodeId));
        return numbered[numbered.length - 1]?.episodeId || list[list.length - 1]?.episodeId || '';
      });
    } catch (err) {
      setAuthCheckError(err instanceof Error ? err.message : String(err));
    } finally {
      setAuthChecking(false);
    }
  }, []);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      params.set('step', String(activeStep));
      if (isDraft) {
        params.delete('episode');
        params.set('draft', '1');
      } else if (selectedEpisodeId) {
        params.delete('draft');
        params.set('episode', selectedEpisodeId);
        window.localStorage.setItem(STORAGE_EP_KEY, selectedEpisodeId);
      }
      window.localStorage.setItem(STORAGE_STEP_KEY, String(activeStep));
      const nextUrl = `${window.location.pathname}?${params.toString()}`;
      window.history.replaceState(null, '', nextUrl);
    } catch {
      // ignore history/storage errors
    }
  }, [selectedEpisodeId, activeStep, isDraft]);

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

  const handleAcpEpisodeUpdated = useCallback(() => {
    if (selectedEpisodeId) void loadPreview(selectedEpisodeId);
    void loadHealthAndEpisodes();
  }, [selectedEpisodeId, loadPreview, loadHealthAndEpisodes]);

  const handleAcpDraftUpdated = useCallback((draft: Record<string, any> | null) => {
    setDraftManifest(draft);
  }, []);

  useEffect(() => {
    if (authChecking || isDraft || !selectedEpisodeId || !authenticated) return;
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
  }, [authChecking, isDraft, selectedEpisodeId, authenticated, loadPreview, loadHealthAndEpisodes]);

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
    isDraftRef.current = true;
    setIsDraft(true);
    setSelectedEpisodeId('');
    setDraftManifest(null);
    setPreviewData(null);
    setPipelineState(null);
    setManifestDraft('');
    setSelectedSceneId('s01');
    setQuickPreviewOpen(false);
    setInspectorOpen(false);
    setUtilityModal(null);
    setActiveStep(1);
    setDraftResetNonce((n) => n + 1);
  };

  const handleSelectEpisode = (epId: string) => {
    setManifestError(null);
    setManifestMessage(null);
    isDraftRef.current = false;
    setIsDraft(false);
    setDraftManifest(null);
    setQuickPreviewOpen(false);
    setSelectedEpisodeId(epId);
  };

  const handleSelectStep = (step: StudioStep) => {
    setQuickPreviewOpen(false);
    setActiveStep(step);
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
    isDraftRef.current = false;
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
    await loadHealthAndEpisodes(data.episodeId);
    setQuickPreviewOpen(false);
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
    await loadHealthAndEpisodes(selectedEpisodeId);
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

  if (authChecking) {
    return (
      <div className="auth-wall" role="status" aria-live="polite">
        <div className="auth-card">
          <h1>POVcast Motion — Studio</h1>
          <p>Memeriksa akses dan memuat ruang kerja...</p>
          <div className="loading-indicator" aria-hidden="true" />
        </div>
      </div>
    );
  }

  if (authCheckError && !authenticated) {
    return (
      <div className="auth-wall" role="alert">
        <div className="auth-card">
          <h1>Studio belum dapat dimuat</h1>
          <p>{authCheckError}</p>
          <button type="button" className="btn btn-primary" onClick={() => { setAuthChecking(true); void loadHealthAndEpisodes(); }}>Coba lagi</button>
        </div>
      </div>
    );
  }

  if (authRequired && !authenticated) {
    return (
      <div className="auth-wall">
        <form className="auth-card" onSubmit={(e) => void handleLogin(e)}>
          <h1>POVcast Motion — Studio</h1>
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
  const activeTitle = isDraft
    ? String(draftManifest?.title || 'Draf Episode Baru')
    : String(previewData?.manifest?.title || selectedEpisodeId || 'Pilih Episode');

  const renderPrimaryHeaderAction = () => {
    if (isDraft || !selectedEpisodeId) return null;
    if (isBusy) {
      return (
        <button type="button" className="btn btn-cancel" onClick={() => void handleCancelPipeline()}>
          Batalkan ({pipelineState?.progress ?? 0}%)
        </button>
      );
    }
    if (activeStep === 1) {
      return (
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => void handleRunPipeline('manifest')}
        >
          Cek Validasi Naskah
        </button>
      );
    }
    if (activeStep === 2) {
      return (
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => void handleRunPipeline('audio')}
        >
          Buat Suara Otomatis
        </button>
      );
    }
    if (activeStep === 3) {
      return (
        <button
          type="button"
          className="btn btn-primary"
          onClick={() =>
            void handleRunPipeline('kaggle', { assetsOnly: !previewData?.hasTimings })
          }
        >
          Proses Aset di Kaggle
        </button>
      );
    }
    if (activeStep === 4) {
      return (
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => void handleRunPipeline('render')}
        >
          Rakit Semua Scene
        </button>
      );
    }
    return (
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => void handleRunPipeline('mix')}
      >
        Final Mix MP4
      </button>
    );
  };

  return (
    <div className="studio-shell">
      <div
        className={`studio-layout ${sidebarCollapsed ? 'sidebar-collapsed' : ''} ${
          rightCollapsed ? 'right-collapsed' : ''
        }`}
      >
        {/* 1. Sidebar Kiri (~250px, collapsible) */}
        <StudioSidebar
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
          episodes={episodes}
          selectedEpisodeId={selectedEpisodeId}
          isDraft={isDraft}
          sceneCount={previewData?.scenes.length ?? 0}
          totalDurationSec={previewData?.totalDurationSec ?? 0}
          ratioLabel={ratioLabel}
          activeStep={activeStep}
          onSelectStep={handleSelectStep}
          onSelectEpisode={handleSelectEpisode}
          onStartNewDraft={() => void handleStartNewDraft()}
          stageStates={previewData?.stageStates ?? DEFAULT_STAGES}
          pipelineState={pipelineState}
          onCancelPipeline={() => void handleCancelPipeline()}
          utilityModal={utilityModal}
          onOpenUtility={setUtilityModal}
        />

        {/* 2. Panel Tengah (~60%, fleksibel): Header tipis 1 baris + Kanvas Tahap Aktif */}
        <main className="studio-center-pane">
          <header className="center-topbar">
            <div className="center-title-group">
              <span className="step-chip">{STEP_LABELS[activeStep]}</span>
              <h1 className="center-ep-title" title={activeTitle}>
                {activeTitle}
              </h1>
            </div>

            <div className="center-header-actions">
              {renderPrimaryHeaderAction()}

              <button
                type="button"
                className={`pill-btn ${quickPreviewOpen ? 'active' : ''}`}
                disabled={isDraft || !previewData}
                title="Intip EpisodePreviewPlayer kapan saja"
                onClick={() => setQuickPreviewOpen((v) => !v)}
              >
                {quickPreviewOpen ? '✕ Tutup Pratinjau' : '▶ Pratinjau Video'}
              </button>

              {rightCollapsed && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setRightCollapsed(false)}
                >
                  « Co-Director AI
                </button>
              )}
            </div>
          </header>

          {pipelineState?.error && <div className="error-banner">{pipelineState.error}</div>}
          {manifestError && <div className="error-banner">{manifestError}</div>}

          <div className="center-workspace-body">
            {quickPreviewOpen && previewData && selectedEpisodeId ? (
              <div className="col-panel full-pane">
                <EpisodePreviewPlayer
                  episodeId={selectedEpisodeId}
                  scenes={previewData.scenes}
                  hookLineIds={previewData.manifest?.hook_line_ids}
                  resolution={manifestRes}
                  selectedSceneId={selectedSceneId}
                  onSelectScene={setSelectedSceneId}
                  viewMode={viewMode}
                  onChangeViewMode={setViewMode}
                  hasVideo={previewData.hasVideo}
                  refreshNonce={refreshNonce}
                  expanded
                />
              </div>
            ) : activeStep === 1 ? (
              <div className="col-panel full-pane">
                <ScriptPreviewEditor
                  episodeId={selectedEpisodeId}
                  isDraft={isDraft}
                  manifest={activeManifest}
                  isBusy={isBusy}
                  onSaveDraftLocal={(upd) => setDraftManifest(upd)}
                  onApproveDraft={handleApproveDraft}
                  onSaveExistingScript={handleSaveExistingScript}
                  onGoToStep={(s) => handleSelectStep(s)}
                />
              </div>
            ) : activeStep === 2 ? (
              <div className="col-panel full-pane">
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
                    void loadHealthAndEpisodes(selectedEpisodeId);
                  }}
                  onGenerateAllAudio={() => void handleRunPipeline('audio')}
                  onGoNextStep={() => handleSelectStep(3)}
                />
              </div>
            ) : activeStep === 3 ? (
              <div className="col-panel full-pane">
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
                  onGoNextStep={() => handleSelectStep(4)}
                />
              </div>
            ) : activeStep === 4 ? (
              <div className="col-panel full-pane stage4-stack">
                <div className="stage4-player-area">
                  {previewData && selectedEpisodeId ? (
                    <EpisodePreviewPlayer
                      episodeId={selectedEpisodeId}
                      scenes={previewData.scenes}
                      hookLineIds={previewData.manifest?.hook_line_ids}
                      resolution={manifestRes}
                      selectedSceneId={selectedSceneId}
                      onSelectScene={setSelectedSceneId}
                      viewMode={viewMode}
                      onChangeViewMode={setViewMode}
                      hasVideo={previewData.hasVideo}
                      refreshNonce={refreshNonce}
                      expanded={!inspectorOpen}
                    />
                  ) : (
                    <div className="empty-player">
                      Pilih atau buat episode untuk merakit dan melihat pratinjau scene.
                    </div>
                  )}
                </div>

                {/* Laci Lipat Scene & Beat Inspector di bawah Player */}
                <div className={`bottom-drawer ${inspectorOpen ? 'open' : ''}`}>
                  <div className="drawer-header">
                    <button
                      type="button"
                      className="drawer-toggle-btn"
                      onClick={() => setInspectorOpen((v) => !v)}
                    >
                      <span>
                        Inspector Scene &amp; Beat ({inspectorSceneId}) — Edit Teks, Emosi, Beat, &amp;
                        Render per Scene
                      </span>
                      <span>{inspectorOpen ? '▾ Tutup Laci' : '▸ Buka Inspector'}</span>
                    </button>
                  </div>

                  {inspectorOpen && selectedEpisodeId && (
                    <div className="drawer-body inspector-drawer-body">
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
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="col-panel full-pane">
                {selectedEpisodeId ? (
                  <StageFinalMixPanel
                    episodeId={selectedEpisodeId}
                    previewData={previewData}
                    resolution={manifestRes}
                    selectedSceneId={selectedSceneId}
                    onSelectScene={setSelectedSceneId}
                    refreshNonce={refreshNonce}
                    isBusy={isBusy}
                    onRunMix={(opts) => void handleRunPipeline('mix', opts)}
                  />
                ) : (
                  <div className="empty-player">Pilih episode untuk Final Mix &amp; Unduh.</div>
                )}
              </div>
            )}
          </div>
        </main>

        {/* 3. Panel Kanan (~40%, min 360px, collapsible): Khusus AI Co-Director */}
        {!rightCollapsed && (
          <section className="studio-right-pane col-panel">
            <AcpChatPanel
              episodeId={selectedEpisodeId}
              isDraft={isDraft}
              activeStep={activeStep}
              activeSceneId={inspectorSceneId}
              resetNonce={draftResetNonce}
              onEpisodeUpdated={handleAcpEpisodeUpdated}
              onDraftUpdated={handleAcpDraftUpdated}
              onCollapse={() => setRightCollapsed(true)}
            />
          </section>
        )}
      </div>

      {/* Modal Utilitas dari Sidebar Bawah: Log Proses & Naskah JSON */}
      {utilityModal && (
        <div
          className="utility-modal-backdrop"
          onClick={() => setUtilityModal(null)}
          role="dialog"
          aria-modal="true"
        >
          <div className="utility-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="card-meta-row">
              <div className="panel-heading">
                {utilityModal === 'logs' ? 'Log Proses Produksi' : `Naskah JSON (${selectedEpisodeId})`}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className={`pill-btn ${utilityModal === 'logs' ? 'active' : ''}`}
                  onClick={() => setUtilityModal('logs')}
                >
                  Log ({pipelineState?.logs.length ?? 0})
                </button>
                <button
                  type="button"
                  className={`pill-btn ${utilityModal === 'manifest' ? 'active' : ''}`}
                  disabled={isDraft || !selectedEpisodeId}
                  onClick={() => setUtilityModal('manifest')}
                >
                  Naskah JSON
                </button>
                <button type="button" className="btn-step" onClick={() => setUtilityModal(null)}>
                  ✕ Tutup
                </button>
              </div>
            </div>

            {utilityModal === 'logs' ? (
              <div className="utility-modal-body">
                <div className="muted-note" style={{ marginBottom: 6 }}>
                  Status: {pipelineState?.statusMessage || 'Siap dijalankan.'} (
                  {pipelineState?.progress ?? 0}%)
                </div>
                <div className="logs-box utility-logs-tall">
                  {(pipelineState?.logs || []).length === 0 ? (
                    <div className="muted-note">Belum ada aktivitas proses pada sesi ini.</div>
                  ) : (
                    pipelineState!.logs.map((line, i) => <div key={i}>{line}</div>)
                  )}
                </div>
              </div>
            ) : (
              <div className="utility-modal-body manifest-drawer-box">
                <textarea
                  className="manifest-editor utility-json-tall"
                  value={manifestDraft}
                  onChange={(e) => setManifestDraft(e.target.value)}
                  spellCheck={false}
                />
                {manifestMessage && <div className="ok-banner">{manifestMessage}</div>}
                {manifestError && <div className="error-banner">{manifestError}</div>}
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={isBusy}
                    onClick={() => void handleSaveManifest()}
                  >
                    Simpan &amp; Terapkan JSON
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
