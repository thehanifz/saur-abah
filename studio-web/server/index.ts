import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import {
  ASSETS_SHARED_DIR,
  DIST_WEB_DIR,
  EPISODES_DIR,
  HOST,
  PORT,
  SAUR_ABAH_ROOT,
  WEB_STUDIO_TOKEN,
  isPathInsideDir,
  validateSafeId,
} from './config';
import {
  acpManager,
  clearAcpHistory,
  migrateDraftHistoryToEpisode,
  readAcpHistory,
  type AcpModeForm,
  type AcpTaskMode,
} from './acp/acpManager';
import {
  approveDraftScript,
  buildEpisodePreviewData,
  clearDraftManifest,
  createEpisodeScaffold,
  generateUniqueEpisodeId,
  listEpisodes,
  pipelineRunner,
  processUploadedAsset,
  processUploadedAudio,
  readDraftManifest,
  saveAssetsSpec,
  updateEpisodeScript,
  updateSceneManifest,
  writeDraftManifest,
  type PipelineStageTarget,
} from './pipelineRunner';

const VALID_TARGETS = new Set<PipelineStageTarget>([
  'manifest',
  'audio',
  'kaggle',
  'render',
  'mix',
  'full',
  'scene_audio',
  'scene_render',
  'scene_full',
]);

const VALID_ACP_MODES = new Set<AcpTaskMode>(['script', 'visual', 'scene_revision']);

// Server-generated signing key for HttpOnly session cookies when WEB_STUDIO_TOKEN is active
const COOKIE_NAME = 'saur_abah_session';
const SESSION_SECRET = crypto.randomBytes(32);

function signSessionToken(tokenValue: string): string {
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(tokenValue).digest('hex');
  return `${tokenValue}.${sig}`;
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = decodeURIComponent(part.slice(idx + 1).trim());
    if (k) out[k] = v;
  }
  return out;
}

function timingSafeStrEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

export function createStudioApp(): express.Express {
  const app = express();
  app.use(express.json({ limit: '30mb' }));

  const authRequired = Boolean(WEB_STUDIO_TOKEN) || HOST !== '127.0.0.1';
  if (authRequired && !WEB_STUDIO_TOKEN) {
    throw new Error(
      'SECURITY ABORT: HOST bukan 127.0.0.1 namun WEB_STUDIO_TOKEN kosong. Set WEB_STUDIO_TOKEN di .env.'
    );
  }
  // TODO(security): For strict localhost-only development (HOST=127.0.0.1) without WEB_STUDIO_TOKEN,
  // interactive studio access requires no login cookie; set WEB_STUDIO_TOKEN in .env before exposing beyond localhost.

  const requireAuth: express.RequestHandler = (req, res, next) => {
    if (!authRequired) {
      next();
      return;
    }
    const cookies = parseCookies(req.headers.cookie);
    const rawCookie = cookies[COOKIE_NAME] || '';
    const dot = rawCookie.lastIndexOf('.');
    if (dot > 0) {
      const val = rawCookie.slice(0, dot);
      const expected = signSessionToken(val);
      if (timingSafeStrEqual(rawCookie, expected) && timingSafeStrEqual(val, WEB_STUDIO_TOKEN)) {
        next();
        return;
      }
    }
    res.status(401).json({ error: 'Autentikasi diperlukan.' });
  };

  app.get('/api/health', (req, res) => {
    let authenticated = !authRequired;
    if (authRequired) {
      const cookies = parseCookies(req.headers.cookie);
      const rawCookie = cookies[COOKIE_NAME] || '';
      const dot = rawCookie.lastIndexOf('.');
      if (dot > 0) {
        const val = rawCookie.slice(0, dot);
        authenticated =
          timingSafeStrEqual(rawCookie, signSessionToken(val)) &&
          timingSafeStrEqual(val, WEB_STUDIO_TOKEN);
      }
    }
    res.json({
      ok: true,
      workspace: path.basename(SAUR_ABAH_ROOT),
      authRequired,
      authenticated,
      host: HOST,
      port: PORT,
    });
  });

  app.post('/api/auth/login', (req, res) => {
    if (!authRequired) {
      res.json({ ok: true });
      return;
    }
    const token = String(req.body?.token || '');
    if (!timingSafeStrEqual(token, WEB_STUDIO_TOKEN)) {
      res.status(403).json({ error: 'Token tidak valid.' });
      return;
    }
    res.cookie(COOKIE_NAME, signSessionToken(WEB_STUDIO_TOKEN), {
      httpOnly: true,
      sameSite: 'lax',
      secure: req.secure,
      maxAge: 12 * 3600 * 1000,
    });
    res.json({ ok: true });
  });

  app.post('/api/auth/logout', (_req, res) => {
    res.clearCookie(COOKIE_NAME);
    res.json({ ok: true });
  });

  app.get('/api/episodes', requireAuth, (_req, res) => {
    res.json({ episodes: listEpisodes() });
  });

  app.post('/api/episodes', requireAuth, (req, res) => {
    try {
      const title = String(req.body?.title || '').trim();
      const rawEpId = String(req.body?.episodeId || '').trim();
      const episodeId = rawEpId || generateUniqueEpisodeId(title);
      const manifest = createEpisodeScaffold(episodeId, title);
      res.status(201).json({ episodeId: manifest.episode_id, manifest });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/draft', requireAuth, (_req, res) => {
    res.json({ draft: readDraftManifest() });
  });

  app.put('/api/draft', requireAuth, (req, res) => {
    try {
      const draft = req.body?.draft;
      if (!draft || typeof draft !== 'object' || Array.isArray(draft)) {
        res.status(400).json({ error: 'Format draf naskah tidak valid.' });
        return;
      }
      res.json({ draft: writeDraftManifest(draft as Record<string, any>) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.delete('/api/draft', requireAuth, async (_req, res) => {
    clearDraftManifest();
    clearAcpHistory({ isDraft: true });
    await acpManager.stopSession('draft_new').catch(() => {});
    res.json({ ok: true });
  });

  app.post('/api/episodes/approve', requireAuth, async (req, res) => {
    try {
      const title = String(req.body?.title || '').trim();
      const scenes = req.body?.scenes;
      const assetsToGen = req.body?.assets_to_generate;
      const resolution = Array.isArray(req.body?.resolution) ? req.body.resolution : undefined;
      const startAudio = Boolean(req.body?.startAudio);
      if (!Array.isArray(scenes) || scenes.length === 0) {
        res.status(400).json({ error: 'Naskah wajib memiliki minimal 1 scene sebelum disetujui.' });
        return;
      }
      const { episodeId } = approveDraftScript({
        title,
        scenes,
        assets_to_generate: Array.isArray(assetsToGen) ? assetsToGen : undefined,
        resolution: resolution as [number, number] | undefined,
      });
      migrateDraftHistoryToEpisode(episodeId);
      const validation = await pipelineRunner.runManifestCheck(episodeId);
      let pipeline = pipelineRunner.getState(episodeId);
      if (startAudio) {
        pipeline = pipelineRunner.enqueue(episodeId, 'audio');
      }
      res.status(201).json({
        episodeId,
        ok: validation.ok,
        validationLogs: validation.logs,
        preview: buildEpisodePreviewData(episodeId),
        pipeline,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.put('/api/episodes/:id/script', requireAuth, async (req, res) => {
    try {
      const safeEp = validateSafeId(String(req.params.id), 'episode_id');
      const title = req.body?.title ? String(req.body.title) : undefined;
      const scenes = req.body?.scenes;
      const resolution = Array.isArray(req.body?.resolution) ? req.body.resolution : undefined;
      if (!Array.isArray(scenes) || scenes.length === 0) {
        res.status(400).json({ error: 'Naskah wajib memiliki minimal 1 scene.' });
        return;
      }
      updateEpisodeScript(safeEp, {
        title,
        scenes,
        resolution: resolution as [number, number] | undefined,
      });
      const validation = await pipelineRunner.runManifestCheck(safeEp);
      res.json({
        ok: validation.ok,
        validationLogs: validation.logs,
        preview: buildEpisodePreviewData(safeEp),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.put('/api/episodes/:id/assets-spec', requireAuth, async (req, res) => {
    try {
      const safeEp = validateSafeId(String(req.params.id), 'episode_id');
      const list = req.body?.assets_to_generate;
      if (!Array.isArray(list)) {
        res.status(400).json({ error: 'assets_to_generate wajib berupa array.' });
        return;
      }
      saveAssetsSpec(safeEp, list as Array<Record<string, any>>);
      const validation = await pipelineRunner.runManifestCheck(safeEp);
      res.json({
        ok: validation.ok,
        validationLogs: validation.logs,
        preview: buildEpisodePreviewData(safeEp),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/episodes/:id/assets/upload', requireAuth, async (req, res) => {
    try {
      const safeEp = validateSafeId(String(req.params.id), 'episode_id');
      const assetId = validateSafeId(String(req.body?.assetId || ''), 'asset_id');
      const filename = String(req.body?.filename || 'upload.png');
      const base64Data = String(req.body?.base64Data || '');
      const removeBg = Boolean(req.body?.removeBg);
      const uploaded = await processUploadedAsset(safeEp, {
        assetId,
        filename,
        base64Data,
        removeBg,
      });
      res.status(201).json({
        ok: true,
        asset: uploaded,
        preview: buildEpisodePreviewData(safeEp),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/episodes/:id/audio/upload', requireAuth, async (req, res) => {
    try {
      const safeEp = validateSafeId(String(req.params.id), 'episode_id');
      const sceneId = validateSafeId(String(req.body?.sceneId || ''), 'scene_id');
      const lineId = validateSafeId(String(req.body?.lineId || ''), 'line_id');
      const filename = String(req.body?.filename || 'audio.wav');
      const base64Data = String(req.body?.base64Data || '');
      const uploaded = await processUploadedAudio(safeEp, {
        sceneId,
        lineId,
        filename,
        base64Data,
      });
      res.status(201).json({
        ok: true,
        audio: uploaded,
        preview: buildEpisodePreviewData(safeEp),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/episodes/:id/preview', requireAuth, (req, res) => {
    try {
      const data = buildEpisodePreviewData(String(req.params.id));
      const pipeline = pipelineRunner.getState(String(req.params.id));
      res.json({ ...data, pipeline });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.put('/api/episodes/:id/manifest', requireAuth, async (req, res) => {
    try {
      const safeEp = validateSafeId(String(req.params.id), 'episode_id');
      const rawManifest = req.body?.manifest;
      if (!rawManifest || typeof rawManifest !== 'object' || Array.isArray(rawManifest)) {
        res.status(400).json({ error: 'Body manifest JSON tidak valid.' });
        return;
      }
      const epDir = path.join(EPISODES_DIR, safeEp);
      if (!isPathInsideDir(EPISODES_DIR, epDir)) {
        res.status(403).json({ error: 'Path episode ditolak.' });
        return;
      }
      fs.mkdirSync(epDir, { recursive: true });
      const manifestObj = { ...rawManifest, episode_id: safeEp };
      const manifestPath = path.join(epDir, 'episode_manifest.json');
      const tmpPath = path.join(epDir, 'episode_manifest.json.tmp');
      fs.writeFileSync(tmpPath, JSON.stringify(manifestObj, null, 2) + '\n', 'utf-8');
      fs.renameSync(tmpPath, manifestPath);

      const validation = await pipelineRunner.runManifestCheck(safeEp);
      res.json({ ok: validation.ok, validationLogs: validation.logs, preview: buildEpisodePreviewData(safeEp) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.put('/api/episodes/:id/scenes/:sceneId', requireAuth, async (req, res) => {
    try {
      const safeEp = validateSafeId(String(req.params.id), 'episode_id');
      const safeScene = validateSafeId(String(req.params.sceneId), 'scene_id');
      const patch = req.body;
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
        res.status(400).json({ error: 'Body pembaruan scene tidak valid.' });
        return;
      }
      updateSceneManifest(safeEp, safeScene, patch);
      const validation = await pipelineRunner.runManifestCheck(safeEp);
      res.json({
        ok: validation.ok,
        validationLogs: validation.logs,
        preview: buildEpisodePreviewData(safeEp),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/episodes/:id/media/*rel', requireAuth, (req, res) => {
    try {
      const safeEp = validateSafeId(String(req.params.id), 'episode_id');
      const epDir = path.join(EPISODES_DIR, safeEp);
      const rawParam = (req.params as Record<string, any>).rel;
      const relStr = Array.isArray(rawParam) ? rawParam.join('/') : String(rawParam || '');
      const segments = relStr
        .split('/')
        .map((s) => path.basename(s))
        .filter((s) => s && s !== '.' && s !== '..');
      if (segments.length < 2 || (segments[0] !== 'assets' && segments[0] !== 'audio')) {
        res.status(403).json({ error: 'Hanya folder assets/ atau audio/ yang diizinkan.' });
        return;
      }
      const target = path.resolve(epDir, ...segments);
      if (!isPathInsideDir(path.join(epDir, segments[0]), target) || !fs.existsSync(target)) {
        res.status(404).json({ error: 'Media tidak ditemukan.' });
        return;
      }
      res.sendFile(target);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/shared-assets/audio/:file', requireAuth, (req, res) => {
    try {
      const safeName = path.basename(String(req.params.file || ''));
      const audioDir = path.join(ASSETS_SHARED_DIR, 'audio');
      const target = path.resolve(audioDir, safeName);
      if (!isPathInsideDir(audioDir, target) || !fs.existsSync(target)) {
        res.status(404).json({ error: 'Shared audio tidak ditemukan.' });
        return;
      }
      res.sendFile(target);
    } catch {
      res.status(400).json({ error: 'Nama file tidak valid.' });
    }
  });

  app.get('/api/shared-assets/:bucket/:file', requireAuth, (req, res) => {
    try {
      const bucket = String(req.params.bucket || '');
      if (bucket !== 'objects' && bucket !== 'placeholders') {
        res.status(403).json({ error: 'Folder shared asset tidak diizinkan.' });
        return;
      }
      const safeName = path.basename(String(req.params.file || ''));
      const dir = path.join(ASSETS_SHARED_DIR, bucket);
      const target = path.resolve(dir, safeName);
      if (!isPathInsideDir(dir, target) || !fs.existsSync(target)) {
        res.status(404).json({ error: 'Shared asset tidak ditemukan.' });
        return;
      }
      res.sendFile(target);
    } catch {
      res.status(400).json({ error: 'Nama file tidak valid.' });
    }
  });

  app.get('/api/episodes/:id/video', requireAuth, (req, res) => {
    try {
      const safeEp = validateSafeId(String(req.params.id), 'episode_id');
      const epDir = path.join(EPISODES_DIR, safeEp);
      const videoPath = path.resolve(epDir, 'final_episode.mp4');
      if (!isPathInsideDir(epDir, videoPath) || !fs.existsSync(videoPath)) {
        res.status(404).json({ error: 'final_episode.mp4 belum tersedia.' });
        return;
      }
      if (req.query.download === '1') {
        res.download(videoPath, `${safeEp}_final.mp4`);
      } else {
        res.sendFile(videoPath);
      }
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/episodes/:id/pipeline/run', requireAuth, (req, res) => {
    try {
      const safeEp = validateSafeId(String(req.params.id), 'episode_id');
      const target = String(req.body?.target || '') as PipelineStageTarget;
      const sceneIdRaw = req.body?.sceneId ? validateSafeId(String(req.body.sceneId), 'scene_id') : undefined;
      const kaggleResume = Boolean(req.body?.kaggleResume);
      const assetsOnly = Boolean(req.body?.assetsOnly);
      const bgmDb =
        req.body?.bgmDb !== undefined && req.body?.bgmDb !== null && req.body?.bgmDb !== ''
          ? Number(req.body.bgmDb)
          : undefined;
      const roomToneDb =
        req.body?.roomToneDb !== undefined && req.body?.roomToneDb !== null && req.body?.roomToneDb !== ''
          ? Number(req.body.roomToneDb)
          : undefined;
      if (!VALID_TARGETS.has(target)) {
        res.status(400).json({ error: 'Target stage pipeline tidak valid.' });
        return;
      }
      const state = pipelineRunner.enqueue(safeEp, target, {
        sceneId: sceneIdRaw,
        kaggleResume,
        assetsOnly,
        bgmDb,
        roomToneDb,
      });
      res.json({ pipeline: state });
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/kaggle/reset', requireAuth, async (_req, res) => {
    try {
      const result = await pipelineRunner.resetKaggleQueue();
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/episodes/:id/pipeline/cancel', requireAuth, (req, res) => {
    try {
      const state = pipelineRunner.cancel(String(req.params.id));
      res.json({ pipeline: state });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/episodes/:id/pipeline/events', requireAuth, (req, res) => {
    try {
      const safeEp = validateSafeId(String(req.params.id), 'episode_id');
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders();

      res.write(`data: ${JSON.stringify(pipelineRunner.getState(safeEp))}\n\n`);
      const unsub = pipelineRunner.subscribe(safeEp, (state) => {
        res.write(`data: ${JSON.stringify(state)}\n\n`);
      });
      req.on('close', unsub);
    } catch {
      res.status(400).json({ error: 'episode_id tidak valid.' });
    }
  });

  // --- AI Co-Director endpoints ---
  app.get('/api/acp/history', requireAuth, (req, res) => {
    try {
      const isDraft = req.query.isDraft === '1' || req.query.isDraft === 'true' || !req.query.episodeId;
      const episodeId = req.query.episodeId
        ? validateSafeId(String(req.query.episodeId), 'episodeId')
        : undefined;
      const data = readAcpHistory({ episodeId, isDraft });
      res.json(data);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/acp/clear', requireAuth, async (req, res) => {
    try {
      const isDraft = Boolean(req.body?.isDraft) || !req.body?.episodeId;
      const episodeId = req.body?.episodeId
        ? validateSafeId(String(req.body.episodeId), 'episodeId')
        : undefined;
      const sessionKey = validateSafeId(
        String(req.body?.sessionKey || (isDraft ? 'draft_new' : `ep_${episodeId}`)),
        'sessionKey'
      );
      clearAcpHistory({ episodeId, isDraft });
      await acpManager.stopSession(sessionKey).catch(() => {});
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/acp/status', requireAuth, (req, res) => {
    try {
      const key = validateSafeId(String(req.query.sessionKey || 'studio_default'), 'sessionKey');
      res.json(acpManager.getStatus(key));
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/acp/events', requireAuth, (req, res) => {
    try {
      const key = validateSafeId(String(req.query.sessionKey || 'studio_default'), 'sessionKey');
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders();

      res.write(`data: ${JSON.stringify({ type: 'status', sessionKey: key, data: acpManager.getStatus(key) })}\n\n`);
      const unsub = acpManager.subscribe(key, (ev) => {
        res.write(`data: ${JSON.stringify(ev)}\n\n`);
      });
      req.on('close', unsub);
    } catch {
      res.status(400).json({ error: 'sessionKey tidak valid.' });
    }
  });

  app.post('/api/acp/chat', requireAuth, async (req, res) => {
    try {
      const sessionKey = validateSafeId(String(req.body?.sessionKey || 'studio_default'), 'sessionKey');
      const isDraft = Boolean(req.body?.isDraft) || !req.body?.episodeId;
      const episodeId = req.body?.episodeId
        ? validateSafeId(String(req.body.episodeId), 'episodeId')
        : undefined;
      const rawMode = String(req.body?.mode || 'script') as AcpTaskMode;
      const mode: AcpTaskMode = VALID_ACP_MODES.has(rawMode) ? rawMode : 'script';
      const sceneId = req.body?.sceneId
        ? validateSafeId(String(req.body.sceneId), 'scene_id')
        : undefined;
      const form =
        req.body?.form && typeof req.body.form === 'object'
          ? (req.body.form as AcpModeForm)
          : undefined;
      const text = String(req.body?.text || '').trim();
      const allowPipelineExec = req.body?.allowPipelineExec !== false;
      if (!text) {
        res.status(400).json({ error: 'Pesan prompt wajib diisi.' });
        return;
      }
      const result = await acpManager.sendPrompt({
        sessionKey,
        episodeId,
        isDraft,
        mode,
        sceneId,
        form,
        text,
        allowPipelineExec,
      });
      res.json({
        ...result,
        draftManifest: isDraft ? readDraftManifest() : null,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/acp/stop', requireAuth, async (req, res) => {
    try {
      const sessionKey = validateSafeId(String(req.body?.sessionKey || 'studio_default'), 'sessionKey');
      await acpManager.stopSession(sessionKey);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  const remotionPublicDir = path.join(SAUR_ABAH_ROOT, 'remotion-studio', 'public');
  if (fs.existsSync(remotionPublicDir)) {
    app.use(express.static(remotionPublicDir, { index: false }));
  }

  if (fs.existsSync(DIST_WEB_DIR)) {
    app.use(express.static(DIST_WEB_DIR, { index: false }));
    app.get('/{*splat}', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.sendFile(path.join(DIST_WEB_DIR, 'index.html'));
    });
  }

  return app;
}

const isEntrypoint =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]).endsWith(path.join('server', 'index.ts'));

if (isEntrypoint) {
  const app = createStudioApp();
  app.listen(PORT, HOST, () => {
    console.log(`Saur-Abah Web Studio listening at http://${HOST}:${PORT}`);
  });
}
