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
  let joinNext = false;
  for (const w of words) {
    const token = String(w.word || '').trim();
    if (!token) continue;
    const isContinuation = token.startsWith('-') || /^\.[0-9]/.test(token) || joinNext;
    if (isContinuation && merged.length > 0) {
      const prev = merged[merged.length - 1];
      merged[merged.length - 1] = {
        word: `${prev.word}${token}`,
        startSec: prev.startSec,
        endSec: Math.max(prev.endSec, Number(w.endSec || prev.endSec)),
      };
    } else {
      merged.push({
        word: token,
        startSec: Number(w.startSec || 0),
        endSec: Number(w.endSec || 0),
      });
    }
    joinNext = token.endsWith('-');
  }
  return merged;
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
  // Ordered character LCS ratio for slight pronunciation spelling variations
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

  // Monotonic DP alignment over non-punctuation display tokens so splits (e.g. Rp15.000 / —) never drift
  const dNorms = dispTokens.map(normalizeAlignToken);
  const dIndices = dNorms.map((n, idx) => (n ? idx : -1)).filter((idx) => idx >= 0);
  if (dIndices.length === 0) return merged;

  const mNorms = merged.map((m) => normalizeAlignToken(m.word));
  const nD = dIndices.length;
  const nM = merged.length;
  const cols = nM + 1;
  const dp = new Float64Array((nD + 1) * cols);
  const parent = new Int8Array((nD + 1) * cols); // 1=diag(match), 2=up(skip D), 3=left(skip M)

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

  const out: WordTiming[] = new Array(dispTokens.length);
  // Assign anchored matches first & fill unanchored gaps proportionally between neighboring anchors
  const anchors = matchedMForD
    .map((mIdx, dIdx) => ({ dIdx, mIdx }))
    .filter((a) => a.mIdx >= 0);

  if (anchors.length === 0) {
    const totalD = dispTokens.length;
    return dispTokens.map((tok, i) => {
      const j0 = Math.min(nM - 1, Math.floor((i * nM) / totalD));
      const j1 = Math.min(nM - 1, Math.max(j0, Math.floor(((i + 1) * nM) / totalD) - 1));
      return { word: tok, startSec: merged[j0].startSec, endSec: merged[j1].endSec };
    });
  }

  // Span each anchored display token up to right before next matched M when intermediate M words were absorbed (e.g. "15"+"ribu" or "P"+"of"+"Cash")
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

  // Fill leading, internal, and trailing unanchored runs smoothly within local bounds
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
        const cueEnd =
          wStart > bufStart
            ? Math.min(wStart, Math.max(bufStart + 0.08, prevEnd + 0.06))
            : Math.max(bufStart + 0.08, prevEnd + 0.06);
        cues.push({
          start: bufStart,
          end: cueEnd,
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
