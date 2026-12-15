import type { SceneDialogueSegment, WordTiming } from './types';

function cleanSubtitleText(raw: string): string {
  return String(raw || '')
    .replace(/\|[^|]*\|/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+-\s*/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function mergeHyphenWords(words: WordTiming[]): WordTiming[] {
  const merged: WordTiming[] = [];
  for (const w of words) {
    const token = String(w.word || '').trim();
    if (!token) continue;
    if (token.startsWith('-') && merged.length > 0) {
      const prev = merged[merged.length - 1];
      merged[merged.length - 1] = {
        word: `${prev.word}${token}`,
        startSec: prev.startSec,
        endSec: Math.max(prev.endSec, w.endSec),
      };
    } else {
      merged.push({
        word: token,
        startSec: Number(w.startSec || 0),
        endSec: Number(w.endSec || 0),
      });
    }
  }
  return merged;
}

function alignDisplayWords(displayText: string, rawWords: WordTiming[]): WordTiming[] {
  const merged = mergeHyphenWords(rawWords);
  if (merged.length === 0) return [];
  const dispTokens = cleanSubtitleText(displayText).split(/\s+/).filter(Boolean);
  if (dispTokens.length === 0) return merged;
  if (dispTokens.length === merged.length) {
    return merged.map((m, idx) => ({
      word: dispTokens[idx],
      startSec: m.startSec,
      endSec: m.endSec,
    }));
  }
  const nM = merged.length;
  const nD = dispTokens.length;
  return dispTokens.map((tok, i) => {
    const j0 = Math.min(nM - 1, Math.floor((i * nM) / nD));
    const j1 = Math.min(nM - 1, Math.max(j0, Math.floor(((i + 1) * nM) / nD) - 1));
    return {
      word: tok,
      startSec: merged[j0].startSec,
      endSec: merged[j1].endSec,
    };
  });
}

interface Cue {
  start: number;
  end: number;
  text: string;
}

export function buildShortSubtitleCues(seg: SceneDialogueSegment): Cue[] {
  const text = cleanSubtitleText(seg.displayText || seg.text || '');
  if (!text) return [];

  const segStart = Number(seg.startSec || 0);
  const segEnd = Number(seg.endSec || segStart);
  const wordsMeta = seg.words || [];

  if (wordsMeta.length > 0) {
    const aligned = alignDisplayWords(text, wordsMeta);
    if (aligned.length === 0) return [];

    const cues: Cue[] = [];
    let bufWords: string[] = [];
    let bufStart = segStart + aligned[0].startSec;
    let prevEnd = bufStart;
    let bufLen = 0;

    for (const item of aligned) {
      const w = item.word.trim();
      if (!w) continue;
      const wStart = segStart + item.startSec;
      const wEnd = segStart + item.endSec;
      const gap = wStart - prevEnd;
      const wouldLen = bufLen + (bufWords.length > 0 ? 1 : 0) + w.length;

      if (
        bufWords.length > 0 &&
        !w.startsWith('-') &&
        (gap >= 0.18 || bufWords.length >= 5 || wouldLen > 36)
      ) {
        cues.push({
          start: bufStart,
          end: Math.max(bufStart + 0.15, prevEnd + 0.06),
          text: cleanSubtitleText(bufWords.join(' ')),
        });
        bufWords = [w];
        bufStart = wStart;
        bufLen = w.length;
      } else {
        if (bufWords.length === 0) bufStart = wStart;
        bufWords.push(w);
        bufLen = wouldLen;
      }
      prevEnd = wEnd;
    }

    if (bufWords.length > 0) {
      cues.push({
        start: bufStart,
        end: Math.min(segEnd, Math.max(bufStart + 0.2, prevEnd + 0.12)),
        text: cleanSubtitleText(bufWords.join(' ')),
      });
    }
    return cues;
  }

  // Fallback without word timings: split cleanly into 5-word / 36-char chunks across segStart..segEnd
  const tokens = text.split(/\s+/).filter(Boolean);
  const groups: string[] = [];
  let cur: string[] = [];
  let curLen = 0;
  for (const tok of tokens) {
    const nextLen = curLen + (cur.length > 0 ? 1 : 0) + tok.length;
    if (cur.length > 0 && (cur.length >= 5 || nextLen > 36)) {
      groups.push(cur.join(' '));
      cur = [tok];
      curLen = tok.length;
    } else {
      cur.push(tok);
      curLen = nextLen;
    }
  }
  if (cur.length > 0) groups.push(cur.join(' '));

  const span = Math.max(0.5, segEnd - segStart);
  const totalChars = Math.max(1, groups.reduce((acc, g) => acc + g.length, 0));
  let cursor = segStart;
  return groups.map((g, idx) => {
    const share = (g.length / totalChars) * span;
    const end = idx === groups.length - 1 ? segEnd : cursor + share;
    const cue = { start: cursor, end, text: g };
    cursor = end;
    return cue;
  });
}

export function getActiveSubtitleText(
  seg: SceneDialogueSegment | undefined,
  currentSec: number
): string | null {
  if (!seg) return null;
  const cues = buildShortSubtitleCues(seg);
  const hit = cues.find((c) => currentSec >= c.start && currentSec <= c.end);
  return hit ? hit.text : null;
}
