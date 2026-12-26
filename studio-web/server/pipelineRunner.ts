import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  ASSETS_SHARED_DIR,
  EPISODES_DIR,
  SAUR_ABAH_ROOT,
  SAFE_RUN_SH,
  SCRIPTS_DIR,
  isPathInsideDir,
  resolveVenvPython,
  validateSafeId,
} from './config';

export type PipelineStageTarget =
  | 'manifest'
  | 'audio'
  | 'kaggle'
  | 'render'
  | 'mix'
  | 'full'
  | 'scene_audio'
  | 'scene_render'
  | 'scene_full';

export interface EpisodeStageSummary {
  manifest: 'done' | 'pending';
  audio: 'done' | 'pending';
  kaggle: 'done' | 'pending';
  render: 'done' | 'pending';
  mix: 'done' | 'pending';
}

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
    .replace(/<[^>]+>|\[[^\]]+\]/g, ' ')
    .replace(/\|/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/(?<=\w)\s+-(?=\w)|(?<=\w)-\s+(?=\w)/g, '-');
}

function normalizeAlignToken(raw: string): string {
  const cleaned = raw.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (cleaned === 'kyuris' || cleaned === 'curis') return 'qris';
  return cleaned;
}

function tokenSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1.0;
  const aNum = a.replace(/^rp/, '');
  const bNum = b.replace(/^rp/, '');
  if (aNum && aNum === bNum) return 0.95;
  if (/^\d+$/.test(aNum) && /^\d+$/.test(bNum) && (aNum.includes(bNum) || bNum.includes(aNum))) {
    return 0.75;
  }
  if ((aNum.endsWith('000') && b === 'ribu') || (bNum.endsWith('000') && a === 'ribu')) {
    return 0.7;
  }
  if (Math.min(a.length, b.length) >= 3 && (a.includes(b) || b.includes(a))) {
    return 0.65;
  }
  const la = a.length;
  const lb = b.length;
  const dp = new Array<number>(lb + 1).fill(0);
  for (let i = 1; i <= la; i += 1) {
    let prev = 0;
    for (let j = 1; j <= lb; j += 1) {
      const tmp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev + 1 : Math.max(dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  const ratio = (2 * dp[lb]) / (la + lb);
  return ratio >= 0.45 ? ratio * 0.85 : 0;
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
    if (merged.length > 0 && (tok.startsWith('-') || /^\.[0-9]/.test(tok) || joinNext)) {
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
  if (dispTokens.length === 0) return merged;
  if (dispTokens.length === merged.length) {
    return dispTokens.map((word, idx) => ({
      word,
      startSec: merged[idx].startSec,
      endSec: merged[idx].endSec,
    }));
  }

  // Monotonic DP alignment so split tokens (e.g. Rp15.000 / — / POVcast) align without drifting
  const dNorms = dispTokens.map(normalizeAlignToken);
  const dIndices = dNorms.map((n, idx) => (n ? idx : -1)).filter((idx) => idx >= 0);
  if (dIndices.length === 0) return merged;

  const mNorms = merged.map((m) => normalizeAlignToken(m.word));
  const nD = dIndices.length;
  const nM = merged.length;
  const cols = nM + 1;
  const dp = new Float64Array((nD + 1) * cols);
  const parent = new Int8Array((nD + 1) * cols);

  for (let i = 1; i <= nD; i += 1) {
    dp[i * cols] = dp[(i - 1) * cols] - 0.18;
    parent[i * cols] = 2;
  }
  for (let j = 1; j <= nM; j += 1) {
    dp[j] = dp[j - 1] - 0.14;
    parent[j] = 3;
  }
  for (let i = 1; i <= nD; i += 1) {
    const dStr = dNorms[dIndices[i - 1]];
    for (let j = 1; j <= nM; j += 1) {
      const sim = tokenSimilarity(dStr, mNorms[j - 1]);
      const diag = sim >= 0.45 ? dp[(i - 1) * cols + (j - 1)] + (sim - 0.08) : -1e9;
      const up = dp[(i - 1) * cols + j] - 0.18;
      const left = dp[i * cols + (j - 1)] - 0.14;
      const idx = i * cols + j;
      if (diag >= up && diag >= left) {
        dp[idx] = diag;
        parent[idx] = 1;
      } else if (up >= left) {
        dp[idx] = up;
        parent[idx] = 2;
      } else {
        dp[idx] = left;
        parent[idx] = 3;
      }
    }
  }

  const matchedMForD = new Array<number>(dispTokens.length).fill(-1);
  let ci = nD;
  let cj = nM;
  while (ci > 0 || cj > 0) {
    const step = parent[ci * cols + cj];
    if (step === 1) {
      matchedMForD[dIndices[ci - 1]] = cj - 1;
      ci -= 1;
      cj -= 1;
    } else if (step === 2) {
      ci -= 1;
    } else if (step === 3) {
      cj -= 1;
    } else {
      break;
    }
  }

  const out: Array<{ word: string; startSec: number; endSec: number }> = new Array(dispTokens.length);
  const anchors = matchedMForD
    .map((mIdx, dIdx) => ({ dIdx, mIdx }))
    .filter((a) => a.mIdx >= 0);

  if (anchors.length === 0) {
    const totalD = dispTokens.length;
    return dispTokens.map((word, i) => {
      const j0 = Math.min(nM - 1, Math.floor((i * nM) / totalD));
      const j1 = Math.min(nM - 1, Math.max(j0, Math.floor(((i + 1) * nM) / totalD) - 1));
      return { word, startSec: merged[j0].startSec, endSec: merged[j1].endSec };
    });
  }

  for (let a = 0; a < anchors.length; a += 1) {
    const cur = anchors[a];
    const nextM = a + 1 < anchors.length ? anchors[a + 1].mIdx : nM;
    const hasUnanchoredD =
      a + 1 < anchors.length &&
      anchors[a + 1].dIdx - cur.dIdx > 1 &&
      dIndices.some((di) => di > cur.dIdx && di < anchors[a + 1].dIdx);
    const endM = hasUnanchoredD ? cur.mIdx : Math.max(cur.mIdx, nextM - 1);
    out[cur.dIdx] = {
      word: dispTokens[cur.dIdx],
      startSec: merged[cur.mIdx].startSec,
      endSec: merged[Math.min(nM - 1, endM)].endSec,
    };
  }

  let dCursor = 0;
  while (dCursor < dispTokens.length) {
    if (out[dCursor]) {
      dCursor += 1;
      continue;
    }
    let runEnd = dCursor;
    while (runEnd < dispTokens.length && !out[runEnd]) runEnd += 1;
    const leftAnchor = dCursor > 0 ? out[dCursor - 1] : null;
    const rightAnchor = runEnd < dispTokens.length ? out[runEnd] : null;
    const leftM = dCursor > 0 ? matchedMForD[dCursor - 1] : -1;
    const rightM = runEnd < dispTokens.length ? matchedMForD[runEnd] : nM;
    const availMStart = leftM + 1;
    const availMEnd = rightM - 1;
    const runCount = runEnd - dCursor;

    const spanStart = leftAnchor ? leftAnchor.endSec : merged[0].startSec;
    const spanEnd = Math.max(
      spanStart + 0.04 * runCount,
      rightAnchor ? rightAnchor.startSec : merged[nM - 1].endSec
    );

    const nonPunctRun = Array.from({ length: runCount }, (_, k) => dCursor + k).filter(
      (idx) => dNorms[idx].length > 0
    );
    if (availMEnd >= availMStart && nonPunctRun.length > 0) {
      const mCount = availMEnd - availMStart + 1;
      nonPunctRun.forEach((dIdx, pos) => {
        const m0 = availMStart + Math.min(mCount - 1, Math.floor((pos * mCount) / nonPunctRun.length));
        const m1 =
          availMStart +
          Math.min(mCount - 1, Math.max(0, Math.floor(((pos + 1) * mCount) / nonPunctRun.length) - 1));
        out[dIdx] = {
          word: dispTokens[dIdx],
          startSec: merged[m0].startSec,
          endSec: merged[Math.max(m0, m1)].endSec,
        };
      });
    }
    for (let k = dCursor; k < runEnd; k += 1) {
      if (out[k]) continue;
      if (dNorms[k].length === 0) {
        const prevT = k > 0 && out[k - 1] ? out[k - 1].endSec : spanStart;
        out[k] = { word: dispTokens[k], startSec: prevT, endSec: prevT };
      } else {
        const frac0 = (k - dCursor) / runCount;
        const frac1 = (k - dCursor + 1) / runCount;
        out[k] = {
          word: dispTokens[k],
          startSec: spanStart + frac0 * (spanEnd - spanStart),
          endSec: spanStart + frac1 * (spanEnd - spanStart),
        };
      }
    }
    dCursor = runEnd;
  }

  return out;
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

const TRANSITION_SFX_MAP: Record<string, string> = {
  paper_wipe: 'paper_flip',
  zoom_through: 'whoosh_soft',
  card_flip_slide: 'card_snap',
  iris_ink: 'brush_ink',
  curtain_split: 'whoosh_curtain',
  slide_up_snappy: 'pop_wood',
  pop_snap: 'pop_wood',
  wipe_left_fast: 'paper_flip',
};

const ACTION_FX_SFX_MAP: Record<string, string> = {
  coin_drop: 'coin_clink',
  cross_out: 'marker_cross',
  draw_circle: 'marker_circle',
  signal_cut: 'glitch_cut',
  rain_drops: 'brush_ink',
  highlight_arrow: 'marker_swipe',
  highlighter_swipe: 'marker_swipe',
};

function populateBeatSfxEvents(
  beats: Array<Record<string, any>>,
  hasSceneSfxIn: boolean
): void {
  interface CandidateSfx {
    beatIdx: number;
    sfx_id: string;
    sfxPublicPath: string;
    at_sec: number;
    volume: number;
    priority: number;
    kind: 'transition' | 'action' | 'highlight' | 'stamp' | 'custom';
  }
  const candidates: CandidateSfx[] = [];
  const pushIfValid = (
    beatIdx: number,
    sfxId: string | undefined,
    atSec: number,
    volume: number,
    priority: number,
    kind: CandidateSfx['kind']
  ) => {
    if (!sfxId) return;
    const url = resolveSharedSfxUrl(sfxId);
    if (!url) return;
    candidates.push({
      beatIdx,
      sfx_id: sfxId,
      sfxPublicPath: url,
      at_sec: Number(Math.max(0, atSec).toFixed(3)),
      volume,
      priority,
      kind,
    });
  };

  beats.forEach((b, beatIdx) => {
    b.sfxEvents = [];
    const bStart = Number(b.start_sec || 0);
    if (b.sfx) {
      pushIfValid(beatIdx, String(b.sfx), bStart, 0.18, 2, 'custom');
    } else if (b.layout !== 'studio_cutback' && bStart > 0.25) {
      const trSfx = TRANSITION_SFX_MAP[String(b.transition || '')];
      if (trSfx) pushIfValid(beatIdx, trSfx, bStart, 0.14, 1, 'transition');
    }
    if (b.highlight_word && b.highlight_at_sec != null) {
      pushIfValid(beatIdx, 'marker_swipe', Number(b.highlight_at_sec), 0.18, 2, 'highlight');
    }
    if (b.action_fx && typeof b.action_fx === 'object' && b.action_fx.trigger_sec != null) {
      const fxSfx = ACTION_FX_SFX_MAP[String(b.action_fx.type || '')] || 'pop_wood';
      pushIfValid(beatIdx, fxSfx, Number(b.action_fx.trigger_sec), 0.22, 3, 'action');
    }
    if (b.stamp_badge && typeof b.stamp_badge === 'object' && b.stamp_badge.appear_at_sec != null) {
      pushIfValid(beatIdx, 'stamp_thud', Number(b.stamp_badge.appear_at_sec), 0.2, 3, 'stamp');
    }
  });

  candidates.sort((a, b) => (a.at_sec !== b.at_sec ? a.at_sec - b.at_sec : b.priority - a.priority));

  const MIN_SFX_GAP = 1.2;
  const accepted: CandidateSfx[] = [];
  for (const cand of candidates) {
    if (hasSceneSfxIn && cand.at_sec < MIN_SFX_GAP) continue;
    const prev = accepted[accepted.length - 1];
    if (prev && cand.at_sec - prev.at_sec < MIN_SFX_GAP) {
      const prevPrev = accepted.length >= 2 ? accepted[accepted.length - 2] : null;
      if (
        cand.priority > prev.priority &&
        (!prevPrev || cand.at_sec - prevPrev.at_sec >= MIN_SFX_GAP)
      ) {
        accepted[accepted.length - 1] = cand;
      }
      continue;
    }
    accepted.push(cand);
  }

  for (const item of accepted) {
    beats[item.beatIdx].sfxEvents.push({
      sfx_id: item.sfx_id,
      sfxPublicPath: item.sfxPublicPath,
      at_sec: item.at_sec,
      volume: item.volume,
      kind: item.kind,
    });
  }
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
  const sharedObjectsDir = path.join(ASSETS_SHARED_DIR, 'objects');
  for (const ext of ['png', 'webp', 'jpg', 'jpeg', 'svg']) {
    const cand = path.join(sharedObjectsDir, `${safeAsset}.${ext}`);
    if (fs.existsSync(cand) && isPathInsideDir(sharedObjectsDir, cand)) {
      return `/api/shared-assets/objects/${encodeURIComponent(`${safeAsset}.${ext}`)}`;
    }
  }
  const sharedPlaceholdersDir = path.join(ASSETS_SHARED_DIR, 'placeholders');
  for (const ext of ['png', 'svg']) {
    const cand = path.join(sharedPlaceholdersDir, `${safeAsset}.${ext}`);
    if (fs.existsSync(cand) && isPathInsideDir(sharedPlaceholdersDir, cand)) {
      return `/api/shared-assets/placeholders/${encodeURIComponent(`${safeAsset}.${ext}`)}`;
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
  stageStates: EpisodeStageSummary;
  kaggleKernel: string;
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
  let totalDialogCount = 0;
  let readyAudioCount = 0;

  for (const scene of manifest.scenes || []) {
    const sceneId = String(scene.scene_id);
    const tScene = timings?.scenes?.[sceneId];
    const tLinesById = new Map<string, Record<string, any>>();
    for (const tl of tScene?.lines || []) tLinesById.set(String(tl.line_id), tl);

    const segments: Array<Record<string, any>> = [];
    let fallbackCursor = 0;

    for (const dl of scene.dialogues || []) {
      totalDialogCount += 1;
      const lid = String(dl.line_id);
      const lineInfo = tLinesById.get(lid);
      const disp = cleanText(
        String(dl.display_text || dl.text || lineInfo?.display_text || lineInfo?.text || '')
      );
      const ttsText = String(dl.tts_text || dl.text || lineInfo?.tts_text || disp);
      const emotionStyle = String(dl.emotion_style || lineInfo?.emotion_style || '');

      const directRawRel = path.join('audio', 'raw', `${sceneId}_${lid}.wav`);
      const directRawAbs = path.join(epDir, directRawRel);
      const wavRel = String(lineInfo?.wav_file || (fs.existsSync(directRawAbs) ? directRawRel : '')).replace(/\\/g, '/');
      const wavParts = wavRel.split('/').filter(Boolean);
      const wavAbs = wavParts.length >= 2 ? path.join(epDir, ...wavParts) : '';
      const wavExists = Boolean(wavAbs && fs.existsSync(wavAbs));
      if (wavExists) readyAudioCount += 1;

      const audioUrl =
        lineInfo?.play_audio !== false && wavExists
          ? `/api/episodes/${encodeURIComponent(safeEp)}/media/${wavParts.map(encodeURIComponent).join('/')}`
          : '';

      const rawWords = wordTimings[lid] || lineInfo?.words || [];
      const words = resolveWordTimingsWithDisplay(disp, rawWords);
      let visemes: Array<Record<string, any>> = [];
      const vPath = path.join(visemesDir, `${lid}.json`);
      if (fs.existsSync(vPath)) {
        visemes = safeReadJson<Record<string, any>>(vPath)?.mouthCues || [];
      }

      let startSec = Number(lineInfo?.start_sec ?? 0);
      let endSec = Number(lineInfo?.end_sec ?? 0);
      if (lineInfo && endSec > startSec) {
        fallbackCursor = endSec + Number(dl.pause_after_ms ?? 350) / 1000;
      } else {
        const estDur = Math.max(2.0, Math.min(18.0, disp.length * 0.068));
        startSec = Number(fallbackCursor.toFixed(2));
        endSec = Number((fallbackCursor + estDur).toFixed(2));
        fallbackCursor = endSec + Number(dl.pause_after_ms ?? 350) / 1000;
      }

      segments.push({
        line_id: lid,
        speaker: dl.speaker || lineInfo?.speaker || 'abah',
        text: disp,
        displayText: disp,
        ttsText,
        emotion: dl.emotion || lineInfo?.emotion || 'neutral',
        emotionStyle,
        camera_focus: dl.camera_focus || lineInfo?.camera_focus || null,
        gimmick: dl.gimmick || lineInfo?.gimmick || undefined,
        look_at_camera: dl.look_at_camera === true,
        startSec,
        endSec,
        audioPublicPath: audioUrl,
        audioOffsetSec: Number(lineInfo?.audio_offset_sec ?? 0),
        playAudio: lineInfo?.play_audio !== false && Boolean(audioUrl),
        visemes,
        words,
      });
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

    // Re-anchor beats onto actual segment bounds when manifest grid drifted from timings.json
    const alignedRawBeats = rawBeats.map((b) => ({ ...b }));
    if (alignedRawBeats.length > 0 && segments.length > 0) {
      const segById = new Map(segments.map((s) => [String(s.line_id), s]));
      const sceneDur = Math.max(...segments.map((s) => Number(s.endSec || 0)));
      const lastBeatEnd = Math.max(...alignedRawBeats.map((b) => Number(b.end_sec || 0)));
      let hasMismatch = sceneDur > 0 && lastBeatEnd < sceneDur - 2.0;
      let matchedCount = 0;
      for (const b of alignedRawBeats) {
        const lid = String(b.line_id || '');
        const seg = segById.get(lid);
        if (seg) {
          matchedCount += 1;
          const mid = 0.5 * (Number(b.start_sec || 0) + Number(b.end_sec || 0));
          if (mid < Number(seg.startSec) - 0.5 || mid > Number(seg.endSec) + 0.5) {
            hasMismatch = true;
          }
        }
      }
      if (matchedCount > 0 && hasMismatch) {
        let i = 0;
        const n = alignedRawBeats.length;
        while (i < n) {
          const lid = String(alignedRawBeats[i].line_id || '');
          let j = i + 1;
          while (j < n && String(alignedRawBeats[j].line_id || '') === lid) j += 1;
          const seg = segById.get(lid);
          if (seg) {
            const gStart = i > 0 ? Number(seg.startSec) : 0;
            const gEnd = j === n ? sceneDur : Number(seg.endSec);
            const span = Math.max(0.5, gEnd - gStart);
            const cnt = j - i;
            const step = span / cnt;
            for (let k = 0; k < cnt; k += 1) {
              alignedRawBeats[i + k].start_sec = Number((gStart + k * step).toFixed(3));
              alignedRawBeats[i + k].end_sec = Number(
                (k === cnt - 1 ? gEnd : gStart + (k + 1) * step).toFixed(3)
              );
            }
          }
          i = j;
        }
        alignedRawBeats[0].start_sec = 0;
        for (let k = 1; k < n; k += 1) {
          alignedRawBeats[k].start_sec = alignedRawBeats[k - 1].end_sec;
          if (Number(alignedRawBeats[k].end_sec) <= Number(alignedRawBeats[k].start_sec)) {
            alignedRawBeats[k].end_sec = Number(
              (Number(alignedRawBeats[k].start_sec) + 2.0).toFixed(3)
            );
          }
        }
        alignedRawBeats[n - 1].end_sec = Number(
          Math.max(sceneDur, Number(alignedRawBeats[n - 1].start_sec) + 0.5).toFixed(3)
        );
      }
    }

    const beats = alignedRawBeats.map((b, idx, all) => {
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
      if (bc.action_fx && typeof bc.action_fx === 'object') {
        const fxc = { ...bc.action_fx };
        if (fxc.trigger_sec == null) {
          if (fxc.sync_keyword) {
            const fxKwT = findKeywordTime(fxc.sync_keyword, segments, bc.line_id);
            if (fxKwT !== null && fxKwT < bEnd - 0.2) {
              fxc.trigger_sec = Number(Math.max(bc.start_sec, fxKwT).toFixed(3));
            }
          }
          if (fxc.trigger_sec == null) {
            fxc.trigger_sec = Number((bc.start_sec + 0.35).toFixed(3));
          }
        }
        bc.action_fx = fxc;
      }
      for (const side of ['contrast_left', 'contrast_right']) {
        if (bc[side] && typeof bc[side] === 'object') {
          const col = { ...bc[side] };
          if (col.asset_id) col.assetPublicPath = resolveEpisodeAssetUrl(safeEp, col.asset_id);
          bc[side] = col;
        }
      }
      return bc;
    });

    const sceneSfxInUrl = resolveSharedSfxUrl(scene.sfx_in);
    populateBeatSfxEvents(beats, Boolean(sceneSfxInUrl));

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
      sfxInPublicPath: sceneSfxInUrl,
      visual_props: visualProps,
      beats,
      segments,
    });
  }

  const assetMap = new Map<string, { assetId: string; url: string }>();
  const sharedObjectsDir = path.join(ASSETS_SHARED_DIR, 'objects');
  if (fs.existsSync(sharedObjectsDir)) {
    for (const f of fs
      .readdirSync(sharedObjectsDir)
      .filter((n) => /\.(png|jpg|jpeg|webp|svg)$/i.test(n))
      .sort()) {
      const aid = path.basename(f, path.extname(f));
      assetMap.set(aid, {
        assetId: aid,
        url: `/api/shared-assets/objects/${encodeURIComponent(f)}`,
      });
    }
  }
  const assetsDir = path.join(epDir, 'assets');
  if (fs.existsSync(assetsDir)) {
    for (const f of fs
      .readdirSync(assetsDir)
      .filter((n) => /\.(png|jpg|jpeg|webp|svg)$/i.test(n))
      .sort()) {
      const aid = path.basename(f, path.extname(f));
      assetMap.set(aid, {
        assetId: aid,
        url: `/api/episodes/${encodeURIComponent(safeEp)}/media/assets/${encodeURIComponent(f)}`,
      });
    }
  }
  const assets = Array.from(assetMap.values()).sort((a, b) => a.assetId.localeCompare(b.assetId));

  const scenesDir = path.join(epDir, 'scenes');
  const renderedSceneCount = fs.existsSync(scenesDir)
    ? fs.readdirSync(scenesDir).filter((f) => /^scene_\d+_.+\.mp4$/i.test(f)).length
    : 0;
  const manifestScenesCount = Array.isArray(manifest.scenes) ? manifest.scenes.length : 0;
  const hasWordTimings = fs.existsSync(path.join(epDir, 'word_timings.json'));
  const hasVideo = fs.existsSync(path.join(epDir, 'final_episode.mp4'));
  const statusJson = safeReadJson<Record<string, any>>(path.join(epDir, 'status.json'));
  const allAudioComplete = totalDialogCount > 0 && readyAudioCount >= totalDialogCount;
  const stageStates: EpisodeStageSummary = {
    manifest: manifestScenesCount > 0 ? 'done' : 'pending',
    audio: Boolean(timings) && allAudioComplete ? 'done' : 'pending',
    kaggle:
      hasWordTimings || statusJson?.stages?.['03_kaggle_burst']?.status === 'done'
        ? 'done'
        : 'pending',
    render:
      manifestScenesCount > 0 && renderedSceneCount >= manifestScenesCount ? 'done' : 'pending',
    mix: hasVideo ? 'done' : 'pending',
  };

  return {
    manifest,
    scenes: previewScenes,
    totalDurationSec: Number(totalDurationSec.toFixed(2)),
    hasTimings: Boolean(timings) && allAudioComplete,
    hasWordTimings,
    hasVideo,
    stageStates,
    kaggleKernel: (process.env.KAGGLE_KERNEL || 'thehanifz/saur-abah-burst-worker').trim(),
    assets,
  };
}

/** Benda 3D yang tersedia dan padanan SVG-nya di assets-shared/objects. */
const MODEL_3D_SVG: Record<string, string> = {
  koin: 'koin_500_perak',
  teko: 'teko_teh',
};

/** Ganti mode 2D/3D satu beat tanpa membuang layout & aset 2D yang tersimpan. */
export function applyBeatRenderMode(
  beat: Record<string, any>,
  mode: string | undefined,
  model: string | undefined
): void {
  if (mode === '3d') {
    if (beat.layout === 'studio_cutback') {
      throw new Error('Beat studio_cutback selalu 2D; pilih layout lain untuk memakai 3D.');
    }
    if (!model || !Object.hasOwn(MODEL_3D_SVG, model)) {
      throw new Error('Mode 3D membutuhkan benda: koin atau teko.');
    }
    beat.render_mode = '3d';
    beat.model_3d = model;
    return;
  }
  // Beat yang memang belum pernah 3D dibiarkan tanpa field tambahan.
  if (mode !== '2d' || (beat.render_mode !== '3d' && beat.layout !== 'object_3d')) return;
  beat.render_mode = '2d';
  if (beat.layout === 'object_3d') {
    beat.layout = 'center_callout';
    if (!beat.elements?.length && Object.hasOwn(MODEL_3D_SVG, beat.model_3d ?? '')) {
      beat.elements = [{ asset_id: MODEL_3D_SVG[beat.model_3d], x: 960, y: 560 }];
    }
  }
}

export function updateSceneManifest(
  episodeId: string,
  sceneId: string,
  patch: {
    dialogues?: Array<{
      line_id: string;
      display_text?: string;
      tts_text?: string;
      emotion?: string;
      camera_focus?: string | null;
    }>;
    beats?: Array<{
      beat_id?: string;
      headline?: string;
      sub_label?: string;
      layout?: string;
      render_mode?: string;
      model_3d?: string;
      transition?: string;
      frame_style?: string;
      highlight_word?: string;
      highlight_at_sec?: number;
      sync_keyword?: string;
      theme?: string;
      callouts?: Array<Record<string, any>>;
      flow_nodes?: Array<Record<string, any>>;
      route_stops?: Array<Record<string, any>>;
      milestones?: Array<Record<string, any>>;
      elements?: Array<{
        asset_id?: string;
        callout?: string;
        sync_keyword?: string;
        pivot?: string;
        secondary_motion?: string;
        frame_style?: string;
      }>;
    }>;
  }
): Record<string, any> {
  const safeEp = validateSafeId(episodeId, 'episode_id');
  const safeScene = validateSafeId(sceneId, 'scene_id');
  const epDir = path.join(EPISODES_DIR, safeEp);
  const manifestPath = path.join(epDir, 'episode_manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Manifest tidak ditemukan untuk episode "${safeEp}".`);
  }
  const manifest = safeReadJson<Record<string, any>>(manifestPath)!;
  const scenes: Array<Record<string, any>> = Array.isArray(manifest.scenes) ? manifest.scenes : [];
  const targetScene = scenes.find((s) => String(s.scene_id) === safeScene);
  if (!targetScene) {
    throw new Error(`Scene "${safeScene}" tidak ditemukan di episode "${safeEp}".`);
  }

  if (Array.isArray(patch.dialogues) && Array.isArray(targetScene.dialogues)) {
    const patchMap = new Map(patch.dialogues.map((d) => [String(d.line_id), d]));
    for (const dl of targetScene.dialogues as Array<Record<string, any>>) {
      const upd = patchMap.get(String(dl.line_id));
      if (!upd) continue;
      if (typeof upd.display_text === 'string' && upd.display_text.trim()) {
        dl.display_text = upd.display_text.trim();
        dl.text = upd.display_text.trim();
      }
      if (typeof upd.tts_text === 'string' && upd.tts_text.trim()) {
        dl.tts_text = upd.tts_text.trim();
      }
      if (typeof upd.emotion === 'string' && upd.emotion.trim()) {
        dl.emotion = upd.emotion.trim();
      }
      if (upd.camera_focus !== undefined) {
        if (upd.camera_focus === null || upd.camera_focus === '') {
          delete dl.camera_focus;
        } else {
          dl.camera_focus = upd.camera_focus;
        }
      }
    }
  }

  if (Array.isArray(patch.beats) && Array.isArray(targetScene.beats)) {
    targetScene.beats.forEach((b: Record<string, any>, bIdx: number) => {
      const upd = patch.beats![bIdx];
      if (!upd) return;
      if (typeof upd.headline === 'string') b.headline = upd.headline;
      if (typeof upd.sub_label === 'string') b.sub_label = upd.sub_label;
      if (typeof upd.layout === 'string' && upd.layout.trim()) b.layout = upd.layout.trim();
      applyBeatRenderMode(b, upd.render_mode, upd.model_3d);
      if (typeof upd.transition === 'string' && upd.transition.trim()) {
        b.transition = upd.transition.trim();
      }
      if (typeof upd.frame_style === 'string' && upd.frame_style.trim()) {
        b.frame_style = upd.frame_style.trim();
      }
      if (typeof upd.highlight_word === 'string') {
        if (upd.highlight_word.trim()) b.highlight_word = upd.highlight_word.trim();
        else delete b.highlight_word;
      }
      if (typeof upd.highlight_at_sec === 'number' && Number.isFinite(upd.highlight_at_sec)) {
        b.highlight_at_sec = upd.highlight_at_sec;
      }
      if (typeof upd.theme === 'string' && upd.theme) b.theme = upd.theme;
      if (Array.isArray(upd.callouts)) b.callouts = upd.callouts;
      if (Array.isArray(upd.flow_nodes)) b.flow_nodes = upd.flow_nodes;
      if (Array.isArray(upd.route_stops)) b.route_stops = upd.route_stops;
      if (Array.isArray(upd.milestones)) b.milestones = upd.milestones;
      if (typeof upd.sync_keyword === 'string') {
        if (upd.sync_keyword.trim()) b.sync_keyword = upd.sync_keyword.trim();
        else delete b.sync_keyword;
      }
      if (Array.isArray(upd.elements) && Array.isArray(b.elements)) {
        b.elements.forEach((el: Record<string, any>, eIdx: number) => {
          const eUpd = upd.elements![eIdx];
          if (!eUpd) return;
          if (typeof eUpd.asset_id === 'string' && eUpd.asset_id.trim()) {
            el.asset_id = validateSafeId(eUpd.asset_id, 'asset_id');
          }
          if (typeof eUpd.callout === 'string') {
            if (eUpd.callout.trim()) el.callout = eUpd.callout.trim();
            else delete el.callout;
          }
          if (typeof eUpd.sync_keyword === 'string') {
            if (eUpd.sync_keyword.trim()) el.sync_keyword = eUpd.sync_keyword.trim();
            else delete el.sync_keyword;
          }
        });
      }
    });
  }

  const tmpPath = path.join(epDir, 'episode_manifest.json.tmp');
  fs.writeFileSync(tmpPath, JSON.stringify(manifest, null, 2) + '\n', 'utf-8');
  fs.renameSync(tmpPath, manifestPath);
  return manifest;
}

export interface UploadAssetResult {
  assetId: string;
  filename: string;
  url: string;
  pathRel: string;
}

export function saveAssetsSpec(
  episodeId: string,
  assetsToGenerate: Array<Record<string, any>>
): Record<string, any> {
  const safeEp = validateSafeId(episodeId, 'episode_id');
  const epDir = path.join(EPISODES_DIR, safeEp);
  const manifestPath = path.join(epDir, 'episode_manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Manifest tidak ditemukan untuk episode "${safeEp}".`);
  }
  const manifest = safeReadJson<Record<string, any>>(manifestPath)!;
  manifest.assets_to_generate = assetsToGenerate.map((a, idx) => {
    const aid = validateSafeId(String(a.asset_id || `asset_${idx + 1}`), 'asset_id');
    return {
      asset_id: aid,
      prompt: String(a.prompt || '').trim(),
      negative_prompt: String(
        a.negative_prompt ||
          'cartoon, anime, blurry, watermark, text, typography, human fingers, background scenery'
      ).trim(),
      width: Number.isFinite(Number(a.width)) ? Number(a.width) : 1024,
      height: Number.isFinite(Number(a.height)) ? Number(a.height) : 1024,
    };
  });
  const tmpPath = path.join(epDir, 'episode_manifest.json.tmp');
  fs.writeFileSync(tmpPath, JSON.stringify(manifest, null, 2) + '\n', 'utf-8');
  fs.renameSync(tmpPath, manifestPath);
  return manifest;
}

export async function processUploadedAsset(
  episodeId: string,
  {
    assetId,
    filename,
    base64Data,
    removeBg = false,
  }: {
    assetId: string;
    filename: string;
    base64Data: string;
    removeBg?: boolean;
  }
): Promise<UploadAssetResult> {
  const safeEp = validateSafeId(episodeId, 'episode_id');
  const safeAsset = validateSafeId(assetId, 'asset_id');
  const epDir = path.join(EPISODES_DIR, safeEp);
  if (!isPathInsideDir(EPISODES_DIR, epDir) || !fs.existsSync(path.join(epDir, 'episode_manifest.json'))) {
    throw new Error(`Episode "${safeEp}" tidak ditemukan.`);
  }
  const ext = path.extname(path.basename(filename || 'image.png')).toLowerCase();
  if (!['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) {
    throw new Error('Hanya file gambar PNG, JPG, JPEG, atau WebP yang diizinkan.');
  }

  const rawB64 = String(base64Data || '').replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
  if (!rawB64) {
    throw new Error('Data gambar upload kosong.');
  }
  const buf = Buffer.from(rawB64, 'base64');
  if (buf.length === 0 || buf.length > 12 * 1024 * 1024) {
    throw new Error('Ukuran file gambar harus antara 1 byte hingga 12 MB.');
  }

  const assetsDir = path.join(epDir, 'assets');
  fs.mkdirSync(assetsDir, { recursive: true });
  const tmpInput = path.join(assetsDir, `.upload_${safeAsset}_${Date.now()}${ext}`);
  const finalOut = path.join(assetsDir, `${safeAsset}.png`);
  if (!isPathInsideDir(assetsDir, tmpInput) || !isPathInsideDir(assetsDir, finalOut)) {
    throw new Error('Path upload aset ditolak.');
  }

  const pyBin = resolveVenvPython();
  const helperScript = path.join(SCRIPTS_DIR, 'prepare_uploaded_asset.py');
  if (!isPathInsideDir(SCRIPTS_DIR, helperScript) || !fs.existsSync(helperScript)) {
    throw new Error('Script prepare_uploaded_asset.py tidak ditemukan.');
  }

  fs.writeFileSync(tmpInput, buf);
  try {
    const args = [helperScript, '--input', tmpInput, '--output', finalOut];
    if (removeBg) args.push('--remove-bg');

    await new Promise<void>((resolve, reject) => {
      const proc = spawn(pyBin, args, {
        cwd: SAUR_ABAH_ROOT,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let errOut = '';
      proc.stderr?.on('data', (b: Buffer) => (errOut += b.toString('utf8')));
      proc.stdout?.on('data', (b: Buffer) => (errOut += b.toString('utf8')));
      proc.on('error', reject);
      proc.on('exit', (code) => {
        if (code === 0) resolve();
        else reject(new Error(errOut.trim() || `Validasi gambar upload gagal (exit=${code}).`));
      });
    });

    return {
      assetId: safeAsset,
      filename: `${safeAsset}.png`,
      url: `/api/episodes/${encodeURIComponent(safeEp)}/media/assets/${encodeURIComponent(`${safeAsset}.png`)}?t=${Date.now()}`,
      pathRel: `assets/${safeAsset}.png`,
    };
  } finally {
    if (fs.existsSync(tmpInput)) {
      fs.unlinkSync(tmpInput);
    }
  }
}

export interface UploadAudioResult {
  sceneId: string;
  lineId: string;
  wavFile: string;
  durationSec: number;
  readyLines: number;
  totalLines: number;
  allComplete: boolean;
}

export async function processUploadedAudio(
  episodeId: string,
  {
    sceneId,
    lineId,
    filename,
    base64Data,
  }: {
    sceneId: string;
    lineId: string;
    filename: string;
    base64Data: string;
  }
): Promise<UploadAudioResult> {
  const safeEp = validateSafeId(episodeId, 'episode_id');
  const safeScene = validateSafeId(sceneId, 'scene_id');
  const safeLine = validateSafeId(lineId, 'line_id');
  const epDir = path.join(EPISODES_DIR, safeEp);
  if (!isPathInsideDir(EPISODES_DIR, epDir) || !fs.existsSync(path.join(epDir, 'episode_manifest.json'))) {
    throw new Error(`Episode "${safeEp}" tidak ditemukan.`);
  }

  const ext = path.extname(path.basename(filename || 'audio.wav')).toLowerCase();
  if (!['.wav', '.mp3', '.m4a', '.aac', '.ogg', '.flac', '.webm'].includes(ext)) {
    throw new Error('Hanya file audio WAV, MP3, M4A, OGG, AAC, FLAC, atau WebM yang diizinkan.');
  }

  const rawB64 = String(base64Data || '').replace(/^data:[^;]+;base64,/i, '');
  if (!rawB64) {
    throw new Error('Data file audio upload kosong.');
  }
  const buf = Buffer.from(rawB64, 'base64');
  if (buf.length === 0 || buf.length > 20 * 1024 * 1024) {
    throw new Error('Ukuran file audio harus antara 1 byte hingga 20 MB.');
  }

  const rawDir = path.join(epDir, 'audio', 'raw');
  fs.mkdirSync(rawDir, { recursive: true });
  const tmpInput = path.join(rawDir, `.upload_${safeScene}_${safeLine}_${Date.now()}${ext}`);
  if (!isPathInsideDir(rawDir, tmpInput)) {
    throw new Error('Path upload audio ditolak.');
  }

  const pyBin = resolveVenvPython();
  const helperScript = path.join(SCRIPTS_DIR, 'prepare_uploaded_audio.py');
  if (!isPathInsideDir(SCRIPTS_DIR, helperScript) || !fs.existsSync(helperScript)) {
    throw new Error('Script prepare_uploaded_audio.py tidak ditemukan.');
  }

  fs.writeFileSync(tmpInput, buf);
  try {
    const outJson = await new Promise<string>((resolve, reject) => {
      const proc = spawn(
        SAFE_RUN_SH,
        [
          pyBin,
          helperScript,
          '--episode-id',
          safeEp,
          '--scene-id',
          safeScene,
          '--line-id',
          safeLine,
          '--input',
          tmpInput,
        ],
        {
          cwd: SAUR_ABAH_ROOT,
          stdio: ['ignore', 'pipe', 'pipe'],
        }
      );
      let stdout = '';
      let stderr = '';
      proc.stdout?.on('data', (b: Buffer) => (stdout += b.toString('utf8')));
      proc.stderr?.on('data', (b: Buffer) => (stderr += b.toString('utf8')));
      proc.on('error', reject);
      proc.on('exit', (code) => {
        if (code === 0) resolve(stdout.trim());
        else reject(new Error(stderr.trim() || stdout.trim() || `Konversi audio gagal (exit=${code}).`));
      });
    });

    const parsed = JSON.parse(outJson.split(/\r?\n/).pop() || '{}') as Record<string, any>;
    return {
      sceneId: safeScene,
      lineId: safeLine,
      wavFile: String(parsed.wav_file || `audio/raw/${safeScene}_${safeLine}.wav`),
      durationSec: Number(parsed.duration_sec || 0),
      readyLines: Number(parsed.ready_lines || 0),
      totalLines: Number(parsed.total_lines || 0),
      allComplete: Boolean(parsed.all_complete),
    };
  } finally {
    if (fs.existsSync(tmpInput)) {
      fs.unlinkSync(tmpInput);
    }
  }
}

export const DRAFT_MANIFEST_PATH = path.join(
  SAUR_ABAH_ROOT,
  'studio-web',
  '.draft',
  'draft_manifest.json'
);

export function readDraftManifest(): Record<string, any> | null {
  return safeReadJson<Record<string, any>>(DRAFT_MANIFEST_PATH);
}

export function writeDraftManifest(draft: Record<string, any>): Record<string, any> {
  const dir = path.dirname(DRAFT_MANIFEST_PATH);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${DRAFT_MANIFEST_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(draft, null, 2) + '\n', 'utf-8');
  fs.renameSync(tmpPath, DRAFT_MANIFEST_PATH);
  return draft;
}

export function clearDraftManifest(): void {
  if (fs.existsSync(DRAFT_MANIFEST_PATH)) {
    fs.unlinkSync(DRAFT_MANIFEST_PATH);
  }
}

export function generateUniqueEpisodeId(title: string): string {
  fs.mkdirSync(EPISODES_DIR, { recursive: true });
  let maxNum = 0;
  for (const d of fs.readdirSync(EPISODES_DIR, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const m = /^ep(\d+)/i.exec(d.name);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  const nextNum = String(maxNum + 1).padStart(3, '0');
  const slug =
    String(title || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 42) || 'cerita_baru';

  const baseId = validateSafeId(`ep${nextNum}_${slug}`, 'episode_id');
  if (!fs.existsSync(path.join(EPISODES_DIR, baseId))) {
    return baseId;
  }
  for (let suffix = 2; suffix < 100; suffix += 1) {
    const cand = validateSafeId(`${baseId.slice(0, 56)}_${suffix}`, 'episode_id');
    if (!fs.existsSync(path.join(EPISODES_DIR, cand))) {
      return cand;
    }
  }
  throw new Error('Gagal membuat episode_id unik.');
}

function normalizeScriptScenes(
  scenesIn: Array<Record<string, any>>,
  existingScenes: Array<Record<string, any>> = []
): Array<Record<string, any>> {
  const existingById = new Map(existingScenes.map((s) => [String(s.scene_id), s]));
  return scenesIn.map((sc, sIdx) => {
    const sid = validateSafeId(String(sc.scene_id || `s${String(sIdx + 1).padStart(2, '0')}`), 'scene_id');
    const prev = existingById.get(sid) || {};
    const type = sc.type === 'motion_graphic' ? 'motion_graphic' : 'studio_podcast';
    const dialogues = (Array.isArray(sc.dialogues) ? sc.dialogues : []).map(
      (dl: Record<string, any>, dIdx: number) => {
        const lid = validateSafeId(
          String(dl.line_id || `${sid}_d${String(dIdx + 1).padStart(2, '0')}`),
          'line_id'
        );
        const speaker = String(dl.speaker || 'abah').toLowerCase() === 'cucu' ? 'cucu' : 'abah';
        const disp = String(dl.display_text || dl.text || dl.tts_text || '').trim();
        const tts = String(dl.tts_text || dl.text || dl.display_text || '').trim();
        if (!disp && !tts) {
          throw new Error(`Dialog ${sid}/${lid} tidak boleh kosong.`);
        }
        return {
          ...dl,
          line_id: lid,
          speaker,
          emotion: String(dl.emotion || 'neutral').trim() || 'neutral',
          tts_text: tts || disp,
          display_text: disp || tts,
          text: disp || tts,
          pause_after_ms: Number.isFinite(Number(dl.pause_after_ms))
            ? Math.max(0, Math.min(5000, Number(dl.pause_after_ms)))
            : 350,
        };
      }
    );
    if (dialogues.length === 0) {
      throw new Error(`Scene ${sid} wajib memiliki minimal 1 dialog.`);
    }
    const merged: Record<string, any> = {
      ...prev,
      ...sc,
      scene_id: sid,
      type,
      dialogues,
    };
    if (type === 'studio_podcast') {
      merged.camera = merged.camera || 'speaker_locked';
      merged.camera_mode = merged.camera_mode || 'speaker_locked';
    } else {
      merged.bg_theme = merged.bg_theme || 'paper_warm';
    }
    return merged;
  });
}

export function approveDraftScript({
  title,
  scenes,
  assets_to_generate,
  resolution,
}: {
  title: string;
  scenes: Array<Record<string, any>>;
  assets_to_generate?: Array<Record<string, any>>;
  resolution?: [number, number];
}): { episodeId: string; manifest: Record<string, any> } {
  const cleanTitle = String(title || '').trim() || 'POVcast Motion — Draf Baru';
  const episodeId = generateUniqueEpisodeId(cleanTitle);
  const epDir = path.join(EPISODES_DIR, episodeId);
  fs.mkdirSync(epDir, { recursive: true });

  const normalizedScenes = normalizeScriptScenes(scenes);
  const isVertical =
    Array.isArray(resolution) &&
    resolution.length === 2 &&
    Number(resolution[0]) === 1080 &&
    Number(resolution[1]) === 1920;
  const manifest = {
    episode_id: episodeId,
    title: cleanTitle,
    fps: 24,
    resolution: isVertical ? [1080, 1920] : [1920, 1080],
    assets_to_generate: Array.isArray(assets_to_generate) ? assets_to_generate : [],
    scenes: normalizedScenes,
  };
  const manifestPath = path.join(epDir, 'episode_manifest.json');
  const tmpPath = path.join(epDir, 'episode_manifest.json.tmp');
  fs.writeFileSync(tmpPath, JSON.stringify(manifest, null, 2) + '\n', 'utf-8');
  fs.renameSync(tmpPath, manifestPath);
  clearDraftManifest();
  return { episodeId, manifest };
}

export function updateEpisodeScript(
  episodeId: string,
  {
    title,
    scenes,
    resolution,
  }: {
    title?: string;
    scenes: Array<Record<string, any>>;
    resolution?: [number, number];
  }
): Record<string, any> {
  const safeEp = validateSafeId(episodeId, 'episode_id');
  const epDir = path.join(EPISODES_DIR, safeEp);
  const manifestPath = path.join(epDir, 'episode_manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Manifest tidak ditemukan untuk episode "${safeEp}".`);
  }
  const manifest = safeReadJson<Record<string, any>>(manifestPath)!;
  const existingScenes: Array<Record<string, any>> = Array.isArray(manifest.scenes)
    ? manifest.scenes
    : [];
  manifest.title = String(title || manifest.title || safeEp).trim();
  if (
    Array.isArray(resolution) &&
    resolution.length === 2 &&
    ((Number(resolution[0]) === 1920 && Number(resolution[1]) === 1080) ||
      (Number(resolution[0]) === 1080 && Number(resolution[1]) === 1920))
  ) {
    manifest.resolution = [Number(resolution[0]), Number(resolution[1])];
  }
  manifest.scenes = normalizeScriptScenes(scenes, existingScenes);

  const tmpPath = path.join(epDir, 'episode_manifest.json.tmp');
  fs.writeFileSync(tmpPath, JSON.stringify(manifest, null, 2) + '\n', 'utf-8');
  fs.renameSync(tmpPath, manifestPath);
  return manifest;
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
            tts_text: '<laugh> Wah, apa tuh, Jang? Sini Abah siapin kopinya dulu.',
            display_text: 'Wah, apa tuh, Jang? Sini Abah siapin kopinya dulu.',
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

  private appendLog(
    episodeId: string,
    line: string,
    stepRange?: { startPct: number; endPct: number }
  ): void {
    const clean = line.replace(/\r/g, '').trimEnd();
    if (!clean) return;
    const cur = this.getState(episodeId);
    const logs = [...cur.logs.slice(-140), clean];
    const patch: Partial<PipelineJobState> = { logs };

    const progMatch = /^(?:\[PROGRESS\s+(\d+)\/(\d+)\]\s*(.*)|\[(\d+)\/(\d+)\]\s+(.+))$/.exec(clean);
    if (progMatch && stepRange) {
      const doneNum = Number(progMatch[1] || progMatch[4]);
      const totalNum = Math.max(1, Number(progMatch[2] || progMatch[5]));
      const detail = (progMatch[3] || progMatch[6] || '').trim();
      const ratio = Math.max(0, Math.min(1, doneNum / totalNum));
      const span = Math.max(1, stepRange.endPct - stepRange.startPct);
      const interpolated = Math.min(99, Math.round(stepRange.startPct + ratio * span));
      if (interpolated > cur.progress) {
        patch.progress = interpolated;
      }
      if (detail) {
        patch.statusMessage = `${detail} (${doneNum}/${totalNum})`;
      }
    }

    this.updateState(episodeId, patch);
  }

  private buildStageCommands(
    episodeId: string,
    target: PipelineStageTarget,
    options?: {
      sceneId?: string;
      kaggleResume?: boolean;
      assetsOnly?: boolean;
      bgmDb?: number;
      roomToneDb?: number;
    }
  ): Array<{ stage: string; pct: number; script: string; args: string[] }> {
    const safeScene = options?.sceneId ? validateSafeId(options.sceneId, 'scene_id') : undefined;
    const kaggleArgs = ['--episode-id', episodeId];
    if (options?.kaggleResume) kaggleArgs.push('--resume');
    if (options?.assetsOnly) kaggleArgs.push('--assets-only');

    const mixArgs = ['--episode-id', episodeId];
    if (typeof options?.bgmDb === 'number' && Number.isFinite(options.bgmDb)) {
      const clampedBgm = Math.max(-45, Math.min(0, options.bgmDb));
      mixArgs.push('--bgm-db', String(clampedBgm));
    }
    if (typeof options?.roomToneDb === 'number' && Number.isFinite(options.roomToneDb)) {
      const clampedRt = Math.max(-60, Math.min(-15, options.roomToneDb));
      mixArgs.push('--room-tone-db', String(clampedRt));
    }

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
        args: kaggleArgs,
      },
      render: {
        stage: '04_render_scenes',
        pct: 85,
        script: '04_render_scenes.py',
        args: ['--episode-id', episodeId, '--engine', 'remotion', '--force'],
      },
      mix: {
        stage: '05_final_mix',
        pct: 100,
        script: '05_final_mix.py',
        args: mixArgs,
      },
    };
    if (target === 'full') {
      return [map.manifest, map.audio, map.kaggle, map.render, map.mix];
    }
    if (target === 'scene_audio') {
      if (!safeScene) throw new Error('sceneId wajib diisi untuk render suara per scene.');
      return [
        {
          stage: `02_audio_base (${safeScene})`,
          pct: 100,
          script: '02_audio_base.py',
          args: ['--episode-id', episodeId, '--engine', 'auto', '--scene', safeScene, '--force'],
        },
      ];
    }
    if (target === 'scene_render') {
      if (!safeScene) throw new Error('sceneId wajib diisi untuk rakit video per scene.');
      return [
        {
          stage: `04_render_scenes (${safeScene})`,
          pct: 100,
          script: '04_render_scenes.py',
          args: ['--episode-id', episodeId, '--engine', 'remotion', '--scene', safeScene, '--force'],
        },
      ];
    }
    if (target === 'scene_full') {
      if (!safeScene) throw new Error('sceneId wajib diisi untuk perbarui & render scene.');
      return [
        {
          stage: `02_audio_base (${safeScene})`,
          pct: 45,
          script: '02_audio_base.py',
          args: ['--episode-id', episodeId, '--engine', 'auto', '--scene', safeScene, '--force'],
        },
        {
          stage: `04_render_scenes (${safeScene})`,
          pct: 100,
          script: '04_render_scenes.py',
          args: ['--episode-id', episodeId, '--engine', 'remotion', '--scene', safeScene, '--force'],
        },
      ];
    }
    return [map[target]];
  }

  private runPythonGuarded(
    episodeId: string,
    scriptName: string,
    scriptArgs: string[],
    stepRange?: { startPct: number; endPct: number }
  ): Promise<void> {
    const pyBin = resolveVenvPython();
    const scriptPath = path.join(SCRIPTS_DIR, scriptName);
    if (!isPathInsideDir(SCRIPTS_DIR, scriptPath) || !fs.existsSync(scriptPath)) {
      return Promise.reject(new Error(`Script pipeline tidak ditemukan: ${scriptName}`));
    }

    return new Promise((resolve, reject) => {
      const remotionGl =
        process.env.REMOTION_GL || (fs.existsSync('/dev/dri/renderD128') ? 'egl' : 'swangle');
      const child = spawn(SAFE_RUN_SH, [pyBin, '-u', scriptPath, ...scriptArgs], {
        cwd: path.dirname(SCRIPTS_DIR),
        env: { ...process.env, PYTHONUNBUFFERED: '1', REMOTION_GL: remotionGl },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      this.activeChild = child;

      const onData = (buf: Buffer) => {
        for (const l of buf.toString('utf8').split(/\r?\n/)) {
          this.appendLog(episodeId, l, stepRange);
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

  async resetKaggleQueue(): Promise<{ ok: boolean; output: string }> {
    const kernelSlug = (process.env.KAGGLE_KERNEL || 'thehanifz/saur-abah-burst-worker').trim();
    if (!/^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+$/.test(kernelSlug)) {
      throw new Error('Slug KAGGLE_KERNEL tidak valid.');
    }
    const venvKaggle = path.join(SAUR_ABAH_ROOT, '.venv', 'bin', 'kaggle');
    const cli = fs.existsSync(venvKaggle) ? venvKaggle : 'kaggle';

    const env = { ...process.env };
    if (!env.KAGGLE_API_TOKEN && env.KAGGLE_WORKER_TOKEN?.startsWith('KGAT_')) {
      env.KAGGLE_API_TOKEN = env.KAGGLE_WORKER_TOKEN;
    }

    return new Promise((resolve, reject) => {
      const proc = spawn(cli, ['kernels', 'delete', '-y', kernelSlug], {
        cwd: SAUR_ABAH_ROOT,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let out = '';
      proc.stdout?.on('data', (b: Buffer) => (out += b.toString('utf8')));
      proc.stderr?.on('data', (b: Buffer) => (out += b.toString('utf8')));
      proc.on('error', reject);
      proc.on('exit', (code) => {
        if (code === 0 || out.toLowerCase().includes('not found')) {
          resolve({ ok: true, output: out.trim() || `Antrean kernel ${kernelSlug} sudah bersih.` });
        } else {
          reject(new Error(out.trim() || `Gagal mereset antrean Kaggle (exit=${code}).`));
        }
      });
    });
  }

  enqueue(
    episodeId: string,
    target: PipelineStageTarget,
    options?: {
      sceneId?: string;
      kaggleResume?: boolean;
      assetsOnly?: boolean;
      bgmDb?: number;
      roomToneDb?: number;
    }
  ): PipelineJobState {
    const safeEp = validateSafeId(episodeId, 'episode_id');
    if (this.activeEpisodeId) {
      throw new Error(
        `Proses lain untuk "${this.activeEpisodeId}" sedang berjalan. Tunggu selesai atau batalkan dulu.`
      );
    }
    this.activeEpisodeId = safeEp;
    this.cancelRequested = false;
    const steps = this.buildStageCommands(safeEp, target, options);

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
        for (let idx = 0; idx < steps.length; idx += 1) {
          const step = steps[idx];
          if (this.cancelRequested) break;
          const startPct = idx === 0 ? 5 : steps[idx - 1].pct;
          const endPct = steps.length === 1 ? 100 : step.pct;
          this.updateState(safeEp, {
            stage: step.stage,
            statusMessage: `Menjalankan ${step.script}...`,
          });
          this.appendLog(safeEp, `=== START ${step.stage} ===`);
          await this.runPythonGuarded(safeEp, step.script, step.args, { startPct, endPct });
          this.updateState(safeEp, { progress: endPct });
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
