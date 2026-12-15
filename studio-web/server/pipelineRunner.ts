import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  ASSETS_SHARED_DIR,
  EPISODES_DIR,
  SAFE_RUN_SH,
  SCRIPTS_DIR,
  isPathInsideDir,
  resolveVenvPython,
  validateSafeId,
} from './config';

export type PipelineStageTarget = 'manifest' | 'audio' | 'kaggle' | 'render' | 'mix' | 'full';

export interface PipelineJobState {
  episodeId: string;
  running: boolean;
  stage: string;
  target: PipelineStageTarget | null;
  progress: number;
  statusMessage: string;
  error: string | null;
  logs: string[];
  updatedAt: string;
}

export interface EpisodeSummary {
  episodeId: string;
  title: string;
  fps: number;
  sceneCount: number;
  hasManifest: boolean;
  hasTimings: boolean;
  hasWordTimings: boolean;
  hasVideo: boolean;
  assetCount: number;
  durationSec: number;
}

function cleanText(raw: string): string {
  return String(raw || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\|/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/(?<=\w)\s+-(?=\w)|(?<=\w)-\s+(?=\w)/g, '-');
}

function resolveWordTimingsWithDisplay(
  displayText: string,
  rawWords: Array<{ word: string; startSec: number; endSec: number }>
): Array<{ word: string; startSec: number; endSec: number }> {
  if (!Array.isArray(rawWords) || rawWords.length === 0) return [];
  const merged: Array<{ word: string; startSec: number; endSec: number }> = [];
  let joinNext = false;
  for (const w of rawWords) {
    const tok = String(w?.word || '').trim();
    if (!tok) continue;
    if (merged.length > 0 && (tok.startsWith('-') || joinNext)) {
      const prev = merged[merged.length - 1];
      prev.word += tok;
      prev.endSec = Math.max(prev.endSec, Number(w.endSec || prev.endSec));
    } else {
      merged.push({
        word: tok,
        startSec: Number(w.startSec || 0),
        endSec: Number(w.endSec || 0),
      });
    }
    joinNext = tok.endsWith('-');
  }

  const dispTokens = cleanText(displayText).split(/\s+/).filter(Boolean);
  if (dispTokens.length === merged.length && dispTokens.length > 0) {
    return dispTokens.map((word, idx) => ({
      word,
      startSec: merged[idx].startSec,
      endSec: merged[idx].endSec,
    }));
  }
  return merged;
}

function findKeywordTime(
  keyword: string | undefined,
  segments: Array<Record<string, any>>,
  lineId?: string
): number | null {
  if (!keyword || !keyword.trim()) return null;
  const kwTokens = cleanText(keyword)
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9]/g, ''))
    .filter(Boolean);
  if (kwTokens.length === 0) return null;

  const candidates = lineId ? segments.filter((s) => s.line_id === lineId) : segments;
  const list = candidates.length > 0 ? candidates : segments;

  for (const seg of list) {
    const startSec = Number(seg.startSec || 0);
    const words: Array<{ word: string; startSec: number }> = seg.words || [];
    if (words.length > 0) {
      const norm = words.map((w) => ({
        tok: String(w.word || '').toLowerCase().replace(/[^a-z0-9]/g, ''),
        t: startSec + Number(w.startSec || 0),
      }));
      for (let i = 0; i < norm.length; i += 1) {
        let ok = true;
        for (let k = 0; k < kwTokens.length; k += 1) {
          if (i + k >= norm.length || !norm[i + k].tok.includes(kwTokens[k])) {
            ok = false;
            break;
          }
        }
        if (ok) return Number(norm[i].t.toFixed(3));
      }
    }
  }
  return null;
}

function resolveSharedSfxUrl(sfxId: string | undefined): string | undefined {
  if (!sfxId) return undefined;
  const safeSfx = validateSafeId(sfxId, 'sfx');
  for (const ext of ['wav', 'mp3']) {
    const cand = path.join(ASSETS_SHARED_DIR, 'audio', `${safeSfx}.${ext}`);
    if (fs.existsSync(cand)) {
      return `/api/shared-assets/audio/${encodeURIComponent(`${safeSfx}.${ext}`)}`;
    }
  }
  return undefined;
}

function resolveEpisodeAssetUrl(episodeId: string, assetId: string | undefined): string | undefined {
  if (!assetId) return undefined;
  const safeEp = validateSafeId(episodeId, 'episode_id');
  const safeAsset = validateSafeId(assetId, 'asset_id');
  const assetsDir = path.join(EPISODES_DIR, safeEp, 'assets');
  for (const ext of ['png', 'webp', 'jpg', 'jpeg', 'svg']) {
    const cand = path.join(assetsDir, `${safeAsset}.${ext}`);
    if (fs.existsSync(cand) && isPathInsideDir(assetsDir, cand)) {
      return `/api/episodes/${encodeURIComponent(safeEp)}/media/assets/${encodeURIComponent(`${safeAsset}.${ext}`)}`;
    }
  }
  return undefined;
}

function safeReadJson<T = Record<string, any>>(filePath: string): T | null {
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
}

export function listEpisodes(): EpisodeSummary[] {
  if (!fs.existsSync(EPISODES_DIR)) return [];
  const dirs = fs.readdirSync(EPISODES_DIR, { withFileTypes: true });
  const results: EpisodeSummary[] = [];

  for (const d of dirs) {
    if (!d.isDirectory()) continue;
    let id: string;
    try {
      id = validateSafeId(d.name, 'episode_id');
    } catch {
      continue;
    }
    const epDir = path.join(EPISODES_DIR, id);
    const manifest = safeReadJson<Record<string, any>>(path.join(epDir, 'episode_manifest.json'));
    const timings = safeReadJson<Record<string, any>>(path.join(epDir, 'timings.json'));
    const assetsDir = path.join(epDir, 'assets');
    const assetCount = fs.existsSync(assetsDir)
      ? fs.readdirSync(assetsDir).filter((f) => /\.(png|jpg|jpeg|webp|svg)$/i.test(f)).length
      : 0;

    results.push({
      episodeId: id,
      title: String(manifest?.title || id),
      fps: Number(manifest?.fps || 24),
      sceneCount: Array.isArray(manifest?.scenes) ? manifest.scenes.length : 0,
      hasManifest: Boolean(manifest),
      hasTimings: Boolean(timings),
      hasWordTimings: fs.existsSync(path.join(epDir, 'word_timings.json')),
      hasVideo: fs.existsSync(path.join(epDir, 'final_episode.mp4')),
      assetCount,
      durationSec: Number(timings?.total_duration_sec || 0),
    });
  }

  return results.sort((a, b) => a.episodeId.localeCompare(b.episodeId));
}

export function buildEpisodePreviewData(episodeId: string): {
  manifest: Record<string, any>;
  scenes: Array<Record<string, any>>;
  totalDurationSec: number;
  hasTimings: boolean;
  hasWordTimings: boolean;
  hasVideo: boolean;
  assets: Array<{ assetId: string; url: string }>;
} {
  const safeEp = validateSafeId(episodeId, 'episode_id');
  const epDir = path.join(EPISODES_DIR, safeEp);
  const manifestPath = path.join(epDir, 'episode_manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Manifest tidak ditemukan untuk episode "${safeEp}".`);
  }

  const manifest = safeReadJson<Record<string, any>>(manifestPath)!;
  const timings = safeReadJson<Record<string, any>>(path.join(epDir, 'timings.json'));
  const wordTimings = safeReadJson<Record<string, any>>(path.join(epDir, 'word_timings.json')) || {};
  const visemesDir = path.join(epDir, 'visemes');
  const fps = Number(manifest.fps || 24);

  const previewScenes: Array<Record<string, any>> = [];
  let totalDurationSec = 0;

  for (const scene of manifest.scenes || []) {
    const sceneId = String(scene.scene_id);
    const tScene = timings?.scenes?.[sceneId];
    const mLinesById = new Map<string, Record<string, any>>();
    for (const dl of scene.dialogues || []) mLinesById.set(String(dl.line_id), dl);

    const rawLines: Array<Record<string, any>> = tScene?.lines || [];
    const segments: Array<Record<string, any>> = [];
    let fallbackCursor = 0;

    if (rawLines.length > 0) {
      for (const lineInfo of rawLines) {
        const lid = String(lineInfo.line_id);
        const mLine = mLinesById.get(lid);
        const disp = cleanText(
          String(mLine?.display_text || mLine?.text || lineInfo.display_text || lineInfo.text || '')
        );
        const rawWords = wordTimings[lid] || lineInfo.words || [];
        const words = resolveWordTimingsWithDisplay(disp, rawWords);
        let visemes: Array<Record<string, any>> = [];
        const vPath = path.join(visemesDir, `${lid}.json`);
        if (fs.existsSync(vPath)) {
          visemes = safeReadJson<Record<string, any>>(vPath)?.mouthCues || [];
        }
        const wavRel = String(lineInfo.wav_file || '').replace(/\\/g, '/');
        const wavParts = wavRel.split('/').filter(Boolean);
        const audioUrl =
          lineInfo.play_audio !== false && wavParts.length >= 2
            ? `/api/episodes/${encodeURIComponent(safeEp)}/media/${wavParts.map(encodeURIComponent).join('/')}`
            : '';

        segments.push({
          line_id: lid,
          speaker: mLine?.speaker || lineInfo.speaker || 'abah',
          text: disp,
          displayText: disp,
          emotion: mLine?.emotion || lineInfo.emotion || 'neutral',
          camera_focus: mLine?.camera_focus || lineInfo.camera_focus || null,
          startSec: Number(lineInfo.start_sec || 0),
          endSec: Number(lineInfo.end_sec || 0),
          audioPublicPath: audioUrl,
          playAudio: lineInfo.play_audio !== false && Boolean(audioUrl),
          visemes,
          words,
        });
      }
    } else {
      for (const dl of scene.dialogues || []) {
        const lid = String(dl.line_id);
        const disp = cleanText(String(dl.display_text || dl.text || dl.tts_text || ''));
        const estDur = Math.max(2.0, Math.min(18.0, disp.length * 0.068));
        const startSec = Number(fallbackCursor.toFixed(2));
        const endSec = Number((fallbackCursor + estDur).toFixed(2));
        fallbackCursor = endSec + Number(dl.pause_after_ms ?? 350) / 1000;
        segments.push({
          line_id: lid,
          speaker: dl.speaker || 'abah',
          text: disp,
          displayText: disp,
          emotion: dl.emotion || 'neutral',
          camera_focus: dl.camera_focus || null,
          startSec,
          endSec,
          audioPublicPath: '',
          playAudio: false,
          visemes: [],
          words: [],
        });
      }
    }

    const durationSec = Number(tScene?.duration_sec || Math.max(3, fallbackCursor || 4));
    totalDurationSec += durationSec;

    const visualProps: Record<string, any> = { ...(scene.visual_props || {}) };
    if (visualProps.asset_id) {
      visualProps.assetPublicPath = resolveEpisodeAssetUrl(safeEp, visualProps.asset_id);
    }

    const rawBeats: Array<Record<string, any>> =
      Array.isArray(scene.beats) && scene.beats.length > 0
        ? scene.beats
        : Array.isArray(visualProps.beats)
          ? visualProps.beats
          : [];

    const beats = rawBeats.map((b, idx, all) => {
      const bc = { ...b };
      if (bc.asset_id) bc.assetPublicPath = resolveEpisodeAssetUrl(safeEp, bc.asset_id);
      if (bc.sfx) bc.sfxPublicPath = resolveSharedSfxUrl(bc.sfx);
      const bStart = Number(bc.start_sec ?? idx * 4);
      const bEnd = Number(bc.end_sec ?? (bStart + 4));
      bc.start_sec = bStart;
      bc.end_sec = bEnd;
      if (bc.sync_keyword) {
        const kwT = findKeywordTime(bc.sync_keyword, segments, bc.line_id);
        if (kwT !== null && kwT > bStart && kwT < bEnd - 0.8) {
          bc.start_sec = kwT;
          if (idx > 0 && Number(all[idx - 1].end_sec || 0) < kwT) {
            all[idx - 1].end_sec = kwT;
          }
        }
      }
      bc.elements = (bc.elements || []).map((el: Record<string, any>) => {
        const elc = { ...el };
        if (elc.asset_id) elc.assetPublicPath = resolveEpisodeAssetUrl(safeEp, elc.asset_id);
        if (elc.sync_keyword && elc.appear_at_sec == null) {
          const elKwT = findKeywordTime(elc.sync_keyword, segments, bc.line_id);
          if (elKwT !== null && elKwT < bEnd - 0.35) {
            elc.appear_at_sec = Math.max(bc.start_sec, elKwT);
          }
        }
        return elc;
      });
      for (const side of ['contrast_left', 'contrast_right']) {
        if (bc[side] && typeof bc[side] === 'object') {
          const col = { ...bc[side] };
          if (col.asset_id) col.assetPublicPath = resolveEpisodeAssetUrl(safeEp, col.asset_id);
          bc[side] = col;
        }
      }
      return bc;
    });

    previewScenes.push({
      episode_id: safeEp,
      episode_title: String(manifest.title || safeEp),
      scene_id: sceneId,
      type: scene.type,
      camera: scene.camera || 'wide',
      camera_mode: scene.camera_mode || 'speaker_locked',
      bg_theme: scene.bg_theme || 'paper_warm',
      template: scene.template,
      durationSec,
      fps,
      sfxInPublicPath: resolveSharedSfxUrl(scene.sfx_in),
      visual_props: visualProps,
      beats,
      segments,
    });
  }

  const assetsDir = path.join(epDir, 'assets');
  const assets = fs.existsSync(assetsDir)
    ? fs
        .readdirSync(assetsDir)
        .filter((f) => /\.(png|jpg|jpeg|webp|svg)$/i.test(f))
        .sort()
        .map((f) => ({
          assetId: path.basename(f, path.extname(f)),
          url: `/api/episodes/${encodeURIComponent(safeEp)}/media/assets/${encodeURIComponent(f)}`,
        }))
    : [];

  return {
    manifest,
    scenes: previewScenes,
    totalDurationSec: Number(totalDurationSec.toFixed(2)),
    hasTimings: Boolean(timings),
    hasWordTimings: fs.existsSync(path.join(epDir, 'word_timings.json')),
    hasVideo: fs.existsSync(path.join(epDir, 'final_episode.mp4')),
    assets,
  };
}

export function createEpisodeScaffold(episodeId: string, title: string): Record<string, any> {
  const safeEp = validateSafeId(episodeId, 'episode_id');
  const epDir = path.join(EPISODES_DIR, safeEp);
  const manifestPath = path.join(epDir, 'episode_manifest.json');
  if (fs.existsSync(manifestPath)) {
    throw new Error(`Episode "${safeEp}" sudah ada.`);
  }
  fs.mkdirSync(epDir, { recursive: true });
  const manifest = {
    episode_id: safeEp,
    title: String(title || safeEp).trim() || safeEp,
    fps: 24,
    resolution: [1920, 1080],
    assets_to_generate: [],
    scenes: [
      {
        scene_id: 's01',
        type: 'studio_podcast',
        camera: 'speaker_locked',
        camera_mode: 'speaker_locked',
        dialogues: [
          {
            line_id: 'd001',
            speaker: 'cucu',
            emotion: 'complaining',
            tts_text: 'Bah, aku punya topik seru buat dibahas bareng hari ini!',
            display_text: 'Bah, aku punya topik seru buat dibahas bareng hari ini!',
            pause_after_ms: 350,
          },
          {
            line_id: 'd002',
            speaker: 'abah',
            emotion: 'punchline',
            tts_text: '<laugh> Wah, apa tuh Ka? Sini Abah siapin kopinya dulu.',
            display_text: 'Wah, apa tuh Ka? Sini Abah siapin kopinya dulu.',
            pause_after_ms: 400,
          },
        ],
      },
    ],
  };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf-8');
  return manifest;
}

class PipelineRunner {
  private states = new Map<string, PipelineJobState>();
  private subscribers = new Map<string, Set<(s: PipelineJobState) => void>>();
  private activeChild: ChildProcess | null = null;
  private activeEpisodeId: string | null = null;
  private cancelRequested = false;

  getState(episodeId: string): PipelineJobState {
    const safeEp = validateSafeId(episodeId, 'episode_id');
    return (
      this.states.get(safeEp) || {
        episodeId: safeEp,
        running: false,
        stage: 'idle',
        target: null,
        progress: 0,
        statusMessage: 'Siap dijalankan.',
        error: null,
        logs: [],
        updatedAt: new Date().toISOString(),
      }
    );
  }

  subscribe(episodeId: string, cb: (s: PipelineJobState) => void): () => void {
    const safeEp = validateSafeId(episodeId, 'episode_id');
    let set = this.subscribers.get(safeEp);
    if (!set) {
      set = new Set();
      this.subscribers.set(safeEp, set);
    }
    set.add(cb);
    return () => {
      set?.delete(cb);
    };
  }

  private updateState(episodeId: string, patch: Partial<PipelineJobState>): void {
    const cur = this.getState(episodeId);
    const next: PipelineJobState = {
      ...cur,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.states.set(episodeId, next);
    const subs = this.subscribers.get(episodeId);
    if (subs) {
      for (const cb of subs) cb(next);
    }
  }

  private appendLog(episodeId: string, line: string): void {
    const clean = line.replace(/\r/g, '').trimEnd();
    if (!clean) return;
    const cur = this.getState(episodeId);
    const logs = [...cur.logs.slice(-140), clean];
    this.updateState(episodeId, { logs });
  }

  private buildStageCommands(
    episodeId: string,
    target: PipelineStageTarget
  ): Array<{ stage: string; pct: number; script: string; args: string[] }> {
    const map: Record<string, { stage: string; pct: number; script: string; args: string[] }> = {
      manifest: {
        stage: '01_manifest',
        pct: 15,
        script: '01_manifest.py',
        args: ['--episode-id', episodeId, '--strict-visual'],
      },
      audio: {
        stage: '02_audio_base',
        pct: 35,
        script: '02_audio_base.py',
        args: ['--episode-id', episodeId, '--engine', 'auto', '--delay', '2'],
      },
      kaggle: {
        stage: '03_kaggle_burst',
        pct: 60,
        script: '03_kaggle_burst.py',
        args: ['--episode-id', episodeId],
      },
      render: {
        stage: '04_render_scenes',
        pct: 85,
        script: '04_render_scenes.py',
        args: ['--episode-id', episodeId, '--engine', 'fast', '--force'],
      },
      mix: {
        stage: '05_final_mix',
        pct: 100,
        script: '05_final_mix.py',
        args: ['--episode-id', episodeId],
      },
    };
    if (target === 'full') {
      return [map.manifest, map.audio, map.kaggle, map.render, map.mix];
    }
    return [map[target]];
  }

  private runPythonGuarded(
    episodeId: string,
    scriptName: string,
    scriptArgs: string[]
  ): Promise<void> {
    const pyBin = resolveVenvPython();
    const scriptPath = path.join(SCRIPTS_DIR, scriptName);
    if (!isPathInsideDir(SCRIPTS_DIR, scriptPath) || !fs.existsSync(scriptPath)) {
      return Promise.reject(new Error(`Script pipeline tidak ditemukan: ${scriptName}`));
    }

    return new Promise((resolve, reject) => {
      const child = spawn(SAFE_RUN_SH, [pyBin, scriptPath, ...scriptArgs], {
        cwd: path.dirname(SCRIPTS_DIR),
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      this.activeChild = child;

      const onData = (buf: Buffer) => {
        for (const l of buf.toString('utf8').split(/\r?\n/)) {
          this.appendLog(episodeId, l);
        }
      };
      child.stdout?.on('data', onData);
      child.stderr?.on('data', onData);

      child.on('error', (err) => {
        this.activeChild = null;
        reject(err);
      });
      child.on('exit', (code, signal) => {
        this.activeChild = null;
        if (this.cancelRequested) {
          reject(new Error('Eksekusi pipeline dibatalkan oleh pengguna.'));
        } else if (code === 0) {
          resolve();
        } else {
          reject(new Error(`${scriptName} gagal (exit=${code ?? signal}). Cek log.`));
        }
      });
    });
  }

  async runManifestCheck(episodeId: string): Promise<{ ok: boolean; logs: string[] }> {
    const safeEp = validateSafeId(episodeId, 'episode_id');
    const state = this.getState(safeEp);
    if (this.activeEpisodeId) {
      throw new Error(`Sedang menjalankan pipeline untuk "${this.activeEpisodeId}".`);
    }
    this.activeEpisodeId = safeEp;
    this.cancelRequested = false;
    this.updateState(safeEp, {
      running: true,
      stage: '01_manifest',
      target: 'manifest',
      progress: 10,
      error: null,
      statusMessage: 'Memvalidasi manifest & 5 Hukum Visual...',
      logs: [],
    });
    try {
      await this.runPythonGuarded(safeEp, '01_manifest.py', ['--episode-id', safeEp, '--strict-visual']);
      this.updateState(safeEp, {
        running: false,
        stage: 'done',
        progress: 100,
        statusMessage: 'Manifest valid & lolos audit Visual Director.',
      });
      return { ok: true, logs: this.getState(safeEp).logs };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.updateState(safeEp, {
        running: false,
        stage: 'error',
        error: msg,
        statusMessage: 'Validasi manifest gagal.',
      });
      return { ok: false, logs: [...state.logs, msg] };
    } finally {
      this.activeEpisodeId = null;
    }
  }

  enqueue(episodeId: string, target: PipelineStageTarget): PipelineJobState {
    const safeEp = validateSafeId(episodeId, 'episode_id');
    if (this.activeEpisodeId) {
      throw new Error(
        `Antrean LXC sedang mengeksekusi "${this.activeEpisodeId}". Tunggu selesai atau batalkan dulu.`
      );
    }
    this.activeEpisodeId = safeEp;
    this.cancelRequested = false;
    const steps = this.buildStageCommands(safeEp, target);

    this.updateState(safeEp, {
      running: true,
      stage: steps[0].stage,
      target,
      progress: 5,
      error: null,
      statusMessage: `Menjalankan pipeline (${target}) melalui safe_run.sh...`,
      logs: [`[QUEUE] Memulai target=${target} untuk ${safeEp}`],
    });

    void (async () => {
      try {
        for (const step of steps) {
          if (this.cancelRequested) break;
          this.updateState(safeEp, {
            stage: step.stage,
            statusMessage: `Menjalankan ${step.script}...`,
          });
          this.appendLog(safeEp, `=== START ${step.stage} ===`);
          await this.runPythonGuarded(safeEp, step.script, step.args);
          this.updateState(safeEp, { progress: step.pct });
        }
        this.updateState(safeEp, {
          running: false,
          stage: 'done',
          progress: 100,
          statusMessage: `Pipeline (${target}) selesai bersih.`,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.updateState(safeEp, {
          running: false,
          stage: 'error',
          error: msg,
          statusMessage: `Gagal pada ${this.getState(safeEp).stage}`,
        });
      } finally {
        this.activeEpisodeId = null;
      }
    })();

    return this.getState(safeEp);
  }

  cancel(episodeId: string): PipelineJobState {
    const safeEp = validateSafeId(episodeId, 'episode_id');
    if (this.activeEpisodeId !== safeEp) {
      return this.getState(safeEp);
    }
    this.cancelRequested = true;
    if (this.activeChild) {
      try {
        this.activeChild.kill('SIGTERM');
      } catch {
        // ignore
      }
    }
    this.updateState(safeEp, {
      statusMessage: 'Membatalkan proses aktif...',
    });
    return this.getState(safeEp);
  }
}

export const pipelineRunner = new PipelineRunner();
