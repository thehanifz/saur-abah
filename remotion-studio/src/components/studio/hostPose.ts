import type { SceneDialogueSegment, SpeakerId, VisemeCode } from '../../types';

export type HostBody = 'diam' | 'jelas' | 'melambai' | 'pegang' | 'seruput' | 'tawa';
export type HostHead = 'netral' | 'tawa' | 'keluh' | 'kaget' | 'kamera';
export type HostMouth = 'tutup' | 'kecil' | 'sedang' | 'lebar';

export interface HostPose {
  body: HostBody;
  head: HostHead;
  /** Paksa mata terpejam, untuk menutup pergantian kepala. */
  eyesClosed?: boolean;
}

/** Selingan ke pendengar yang sedang minum teh saat lawan bicaranya masih berbicara. */
export interface SipReaction {
  host: SpeakerId;
  startSec: number;
  endSec: number;
}

export type HostSegment = Pick<
  SceneDialogueSegment,
  'speaker' | 'startSec' | 'endSec' | 'emotion' | 'gimmick' | 'camera_focus' | 'look_at_camera' | 'words'
> & { ttsText?: string; rawText?: string };

export const SIP_REACTION_SEC = 2.4;
const SIP_LIFT_SEC = 0.5;
const SIP_LOWER_SEC = 0.6;
/** Lama mata terpejam di tiap sisi pergantian kepala menyamping <-> menatap kamera. */
const TURN_BLINK_SEC = 0.09;
const MIN_LINE_SEC = 5.5;
const MIN_GAP_SEC = 5;
const MIN_SAME_HOST_GAP_SEC = 25;

const VOCAL_TAG_RE = /\[[^\]]*\]|<[^>]*>/g;
const LAUGH_RE = /[[<]\s*(?:laughs?|laughing|laughter|chuckles?|giggles?)\s*[\]>]/i;
const GASP_RE = /[[<]\s*gasps?\s*[\]>]/i;

const MOUTH_BY_VISEME: Record<VisemeCode, HostMouth> = {
  X: 'tutup',
  A: 'tutup',
  B: 'kecil',
  F: 'kecil',
  G: 'kecil',
  H: 'kecil',
  C: 'sedang',
  E: 'sedang',
  D: 'lebar',
};

export function mouthForViseme(viseme: VisemeCode): HostMouth {
  return MOUTH_BY_VISEME[viseme] ?? 'tutup';
}

export function findActiveSegment<T extends { startSec: number; endSec: number }>(
  segments: readonly T[],
  tSec: number
): T | undefined {
  return segments.find((s) => tSec >= s.startSec && tSec <= s.endSec);
}

/** Perkirakan kapan tag tawa terdengar (detik relatif terhadap awal baris). */
export function getLaughWindow(seg: HostSegment): [number, number] | null {
  const raw = seg.rawText || seg.ttsText || '';
  const hit = LAUGH_RE.exec(raw);
  if (!hit) return null;
  const words = seg.words ?? [];
  const duration = seg.endSec - seg.startSec;
  const before = raw
    .slice(0, hit.index)
    .replace(VOCAL_TAG_RE, ' ')
    .split(/\s+/)
    .filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  if (before === 0) return [0, Math.min(1.2, Math.max(0.5, words[0]?.startSec ?? 0.8))];
  if (words.length === 0) return null;
  if (before >= words.length) {
    const from = Math.max(0, words[words.length - 1].endSec - 0.2);
    return duration - from >= 0.4 ? [from, duration] : null;
  }
  const end = words[before].startSec;
  const start = Math.max(words[before - 1].startSec + 0.35, end - 1.4);
  return end - start >= 0.4 ? [start, end] : null;
}

/**
 * Pilih selingan minum teh secara deterministik: hanya di baris panjang, dimulai di awal kata,
 * tidak menutup akhir kalimat (punchline), dan dilewati bila baris punya camera_focus eksplisit
 * atau pembicaranya sedang menatap kamera.
 */
export function computeSipReactions(segments: readonly HostSegment[]): SipReaction[] {
  const out: SipReaction[] = [];
  for (const seg of segments) {
    const duration = seg.endSec - seg.startSec;
    if (duration < MIN_LINE_SEC) continue;
    if (seg.camera_focus && seg.camera_focus !== 'auto') continue;
    if (seg.look_at_camera) continue;
    const host: SpeakerId = seg.speaker === 'abah' ? 'cucu' : 'abah';
    const latest = duration - SIP_REACTION_SEC - 1.2;
    const target = Math.min(duration * 0.42, latest);
    const starts = (seg.words ?? [])
      .map((w) => w.startSec)
      .filter((s) => s >= 1.5 && s <= latest);
    const offset = starts.length
      ? starts.reduce((best, s) => (Math.abs(s - target) < Math.abs(best - target) ? s : best))
      : target;
    const startSec = seg.startSec + offset;
    const last = out[out.length - 1];
    if (last && startSec - last.endSec < MIN_GAP_SEC) continue;
    const lastSame = [...out].reverse().find((r) => r.host === host);
    if (lastSame && startSec - lastSame.endSec < MIN_SAME_HOST_GAP_SEC) continue;
    out.push({ host, startSec, endSec: startSec + SIP_REACTION_SEC });
  }
  return out;
}

export function getSipReactionAt(
  reactions: readonly SipReaction[],
  tSec: number
): SipReaction | undefined {
  return reactions.find((r) => tSec >= r.startSec && tSec < r.endSec);
}

/** Kepala menatap kamera sepanjang baris; masuk & keluarnya ditutup satu kedipan. */
function getCameraLook(u: number, duration: number): Pick<HostPose, 'head' | 'eyesClosed'> {
  const edge = Math.min(u, duration - u);
  return {
    head: edge < TURN_BLINK_SEC ? 'netral' : 'kamera',
    eyesClosed: edge < TURN_BLINK_SEC * 2,
  };
}

/** Pose utuh karakter pada waktu tSec. Badan (gestur) dan kepala (ekspresi) dipilih terpisah. */
export function getHostPose(
  who: SpeakerId,
  seg: HostSegment | undefined,
  reactions: readonly SipReaction[],
  tSec: number,
  isVertical: boolean
): HostPose {
  if (!seg || seg.speaker !== who) {
    const sip = getSipReactionAt(reactions, tSec);
    if (sip?.host !== who) return { body: 'diam', head: 'netral' };
    const u = tSec - sip.startSec;
    const sipping = u >= SIP_LIFT_SEC && u < SIP_REACTION_SEC - SIP_LOWER_SEC;
    return { body: sipping ? 'seruput' : 'pegang', head: 'netral' };
  }

  const u = tSec - seg.startSec;
  const duration = seg.endSec - seg.startSec;
  const emotion = (seg.emotion || 'warm').trim().toLowerCase();

  const laugh = getLaughWindow(seg);
  if (laugh && u >= laugh[0] && u < laugh[1]) return { body: 'tawa', head: 'tawa' };

  let head: HostHead = 'netral';
  if (who === 'cucu') {
    const gasps = GASP_RE.test(seg.rawText || seg.ttsText || '');
    if ((gasps || emotion === 'surprised' || emotion === 'punchline') && u < 1.6) head = 'kaget';
    else if (emotion === 'complaining') head = 'keluh';
  }

  const face = seg.look_at_camera ? getCameraLook(u, duration) : { head };

  const gimmick = seg.gimmick;
  if (gimmick === 'sip_tea') return { body: 'pegang', ...face };
  if (gimmick === 'rest') return { body: 'diam', ...face };
  if (!gimmick && (emotion === 'nostalgic' || emotion === 'reflective')) {
    return { body: 'pegang', ...face };
  }
  if (gimmick === 'wave') {
    if (u >= 1.8) return { body: 'diam', ...face };
    // Tangan Abah yang melambai berada di luar bingkai close-up 9:16.
    return { body: who === 'abah' && isVertical ? 'jelas' : 'melambai', ...face };
  }

  // Gestur menjelaskan muncul 3 detik dari tiap 6 detik; sisanya tangan diam.
  const cycle = Math.floor(u / 6) * 6;
  const inGesture = u - cycle >= 0.3 && u - cycle < 3.3 && cycle + 1.5 < duration;
  if (!inGesture) return { body: 'diam', ...face };
  return { body: 'jelas', ...face };
}

export function isHoldingCup(pose: HostPose): boolean {
  return pose.body === 'pegang' || pose.body === 'seruput';
}
