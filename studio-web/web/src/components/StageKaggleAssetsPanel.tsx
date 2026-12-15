import React, { useEffect, useState } from 'react';
import type { EpisodePreviewResponse, PipelineJobState } from '../types';

interface AssetSpecDraft {
  asset_id: string;
  prompt: string;
  negative_prompt?: string;
  width?: number;
  height?: number;
}

interface StageKaggleAssetsPanelProps {
  episodeId: string;
  previewData: EpisodePreviewResponse | null;
  pipelineState: PipelineJobState | null;
  kaggleKernel: string;
  isBusy: boolean;
  onRunKaggle: (options?: { resume?: boolean; assetsOnly?: boolean }) => void;
  onResetKaggle: () => Promise<void>;
  onPreviewUpdated: (preview: EpisodePreviewResponse) => void;
  onGoNextStep: () => void;
}

export const StageKaggleAssetsPanel: React.FC<StageKaggleAssetsPanelProps> = ({
  episodeId,
  previewData,
  pipelineState,
  kaggleKernel,
  isBusy,
  onRunKaggle,
  onResetKaggle,
  onPreviewUpdated,
  onGoNextStep,
}) => {
  const [resetting, setResetting] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [assetsOnly, setAssetsOnly] = useState(!previewData?.hasTimings);

  const [uploadAssetId, setUploadAssetId] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [removeBg, setRemoveBg] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [specs, setSpecs] = useState<AssetSpecDraft[]>([]);
  const [savingSpecs, setSavingSpecs] = useState(false);

  useEffect(() => {
    const rawSpecs = Array.isArray(previewData?.manifest?.assets_to_generate)
      ? (previewData!.manifest.assets_to_generate as Array<Record<string, any>>)
      : [];
    setSpecs(
      rawSpecs.map((s) => ({
        asset_id: String(s.asset_id || ''),
        prompt: String(s.prompt || ''),
        negative_prompt: s.negative_prompt ? String(s.negative_prompt) : undefined,
        width: Number(s.width || 1024),
        height: Number(s.height || 1024),
      }))
    );
    if (!uploadAssetId && rawSpecs[0]?.asset_id) {
      setUploadAssetId(String(rawSpecs[0].asset_id));
    }
    setAssetsOnly(!previewData?.hasTimings);
  }, [previewData]);

  const generatedAssets = previewData?.assets || [];

  const handleReset = async () => {
    setResetting(true);
    setMsg(null);
    try {
      await onResetKaggle();
      setMsg({
        ok: true,
        text: 'Antrean kernel Kaggle berhasil dibersihkan. Silakan mulai ulang Proses GPU.',
      });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setResetting(false);
    }
  };

  const handleUploadAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!episodeId || !uploadFile) return;
    const cleanId = uploadAssetId
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (!cleanId) {
      setMsg({ ok: false, text: 'Isi nama/ID aset (misal: pos_ronda) terlebih dahulu.' });
      return;
    }

    setUploading(true);
    setMsg(null);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
        reader.readAsDataURL(uploadFile);
      });

      const resp = await fetch(`/api/episodes/${encodeURIComponent(episodeId)}/assets/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assetId: cleanId,
          filename: uploadFile.name,
          base64Data,
          removeBg,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json.error || 'Gagal mengunggah gambar aset.');
      }
      if (json.preview) {
        onPreviewUpdated(json.preview as EpisodePreviewResponse);
      }
      setUploadFile(null);
      setMsg({ ok: true, text: `Aset "${cleanId}.png" berhasil diunggah dan divalidasi.` });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setUploading(false);
    }
  };

  const handleSaveSpecs = async () => {
    if (!episodeId) return;
    setSavingSpecs(true);
    setMsg(null);
    try {
      const cleaned = specs
        .map((s) => ({
          ...s,
          asset_id: s.asset_id.trim(),
          prompt: s.prompt.trim(),
        }))
        .filter((s) => s.asset_id && s.prompt);
      const resp = await fetch(`/api/episodes/${encodeURIComponent(episodeId)}/assets-spec`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assets_to_generate: cleaned }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json.error || 'Gagal menyimpan daftar prompt aset.');
      }
      if (json.preview) {
        onPreviewUpdated(json.preview as EpisodePreviewResponse);
      }
      setMsg({
        ok: Boolean(json.ok),
        text: json.ok
          ? 'Daftar prompt aset disimpan & siap diproses Kaggle GPU.'
          : `Tersimpan dengan catatan: ${(json.validationLogs || []).join(' | ')}`,
      });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setSavingSpecs(false);
    }
  };

  return (
    <div className="stage-center-panel">
      <div className="stage-panel-head">
        <div>
          <div className="panel-heading">Tahap 3 · Desain Beat, Upload Aset, & GPU Kaggle</div>
          <div className="muted-note">
            Unggah gambar sendiri atau generate otomatis via Kaggle ({kaggleKernel}).
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!previewData || isBusy}
            onClick={() => onRunKaggle({ resume: false, assetsOnly })}
          >
            Proses Aset di Kaggle
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!previewData || isBusy}
            onClick={() => onRunKaggle({ resume: true, assetsOnly })}
          >
            Lanjut Pantau
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={isBusy || resetting}
            onClick={() => void handleReset()}
          >
            {resetting ? 'Reset...' : 'Reset Antrean Macet'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!previewData || isBusy}
            onClick={onGoNextStep}
          >
            Lanjut ke 4. Rakit Video →
          </button>
        </div>
      </div>

      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={assetsOnly}
          onChange={(e) => setAssetsOnly(e.target.checked)}
        />
        <span>
          Generate gambar aset saja tanpa sinkronisasi kata (cocok jika audio suara belum dibuat)
        </span>
      </label>

      {msg && <div className={msg.ok ? 'ok-banner' : 'error-banner'}>{msg.text}</div>}

      <div className="stage-scroll-list">
        {/* Upload Manual Card */}
        <form className="inspector-card upload-card" onSubmit={(e) => void handleUploadAsset(e)}>
          <div className="card-meta-row">
            <span className="beat-tag">Upload Gambar Sendiri (.png / .jpg / .webp)</span>
          </div>
          <div className="subrow-grid">
            <div>
              <label className="field-label">ID Aset Target</label>
              <input
                type="text"
                list="asset-id-datalist"
                placeholder="mis. pos_ronda"
                value={uploadAssetId}
                onChange={(e) => setUploadAssetId(e.target.value)}
                required
              />
              <datalist id="asset-id-datalist">
                {specs.map((s) => (
                  <option key={s.asset_id} value={s.asset_id} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="field-label">Pilih File Gambar</label>
              <input
                type="file"
                accept=".png,.jpg,.jpeg,.webp"
                onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                required
              />
            </div>
          </div>

          <div className="card-meta-row" style={{ marginTop: 4 }}>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={removeBg}
                onChange={(e) => setRemoveBg(e.target.checked)}
              />
              <span>Hapus latar putih polos otomatis</span>
            </label>
            <button
              type="submit"
              className="btn btn-secondary"
              disabled={!uploadFile || uploading || isBusy}
            >
              {uploading ? 'Mengunggah...' : 'Unggah & Pasang Aset'}
            </button>
          </div>
        </form>

        <div className="section-label" style={{ marginTop: 4 }}>
          Galeri Gambar Siap Pakai ({generatedAssets.length})
        </div>
        {generatedAssets.length === 0 ? (
          <div className="muted-note">
            Belum ada file PNG aset di episode ini. Unggah manual di atas atau jalankan Proses Aset
            di Kaggle.
          </div>
        ) : (
          <div className="assets-grid">
            {generatedAssets.map((a) => (
              <div key={a.assetId} className="asset-card">
                <img src={a.url} alt={a.assetId} />
                <div className="asset-label">{a.assetId}</div>
              </div>
            ))}
          </div>
        )}

        <div className="card-meta-row" style={{ marginTop: 8 }}>
          <div className="section-label" style={{ margin: 0 }}>
            Daftar Prompt Aset Kaggle ({specs.length})
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="btn-step"
              onClick={() =>
                setSpecs((prev) => [
                  ...prev,
                  {
                    asset_id: `aset_${prev.length + 1}`,
                    prompt: '',
                  },
                ])
              }
            >
              + Tambah Prompt
            </button>
            <button
              type="button"
              className="btn-step"
              disabled={savingSpecs || isBusy}
              onClick={() => void handleSaveSpecs()}
            >
              {savingSpecs ? 'Menyimpan...' : 'Simpan Daftar Prompt'}
            </button>
          </div>
        </div>

        {specs.length === 0 ? (
          <div className="muted-note">
            Daftar prompt aset masih kosong. Minta Co-Director Mode &quot;2. Visual &amp; Beats&quot;
            mengisi otomatis atau tambah manual.
          </div>
        ) : (
          specs.map((spec, idx) => (
            <div key={`${spec.asset_id}-${idx}`} className="inspector-card">
              <div className="card-meta-row">
                <input
                  type="text"
                  value={spec.asset_id}
                  onChange={(e) => {
                    const v = e.target.value;
                    setSpecs((prev) =>
                      prev.map((it, i) => (i === idx ? { ...it, asset_id: v } : it))
                    );
                  }}
                  placeholder="asset_id"
                  style={{ maxWidth: 180 }}
                />
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span className="muted-note">
                    {generatedAssets.some((g) => g.assetId === spec.asset_id)
                      ? '✓ Gambar siap'
                      : 'Menunggu GPU/Upload'}
                  </span>
                  <button
                    type="button"
                    className="btn-step warn"
                    onClick={() => setSpecs((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    Hapus
                  </button>
                </div>
              </div>
              <textarea
                rows={2}
                placeholder="Prompt bahasa Inggris terisolasi di #FFFFFF..."
                value={spec.prompt}
                onChange={(e) => {
                  const v = e.target.value;
                  setSpecs((prev) => prev.map((it, i) => (i === idx ? { ...it, prompt: v } : it)));
                }}
              />
            </div>
          ))
        )}
      </div>

      {(isBusy || (pipelineState?.logs.length ?? 0) > 0) && (
        <div className="stage-live-log-panel">
          <div className="card-meta-row">
            <span className="section-label" style={{ margin: 0 }}>
              Progres Proses GPU ({pipelineState?.progress ?? 0}%) —{' '}
              {pipelineState?.statusMessage || 'Siap'}
            </span>
          </div>
          <div className="logs-box" style={{ maxHeight: 110 }}>
            {(pipelineState?.logs || []).length === 0 ? (
              <div className="muted-note">Menghubungi worker Kaggle...</div>
            ) : (
              pipelineState!.logs.slice(-18).map((l, i) => <div key={i}>{l}</div>)
            )}
          </div>
        </div>
      )}
    </div>
  );
};
