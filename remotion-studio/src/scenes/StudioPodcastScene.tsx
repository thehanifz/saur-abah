import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Sequence,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { CharacterRig } from '../components/CharacterRig';
import { resolveMediaSrc } from '../media';
import { getActiveSubtitleText } from '../subtitles';
import type { SceneDialogueSegment, SceneRenderProps, VisemeCode, VisemeCue } from '../types';

const EMPHASIS_EMOTIONS = new Set([
  'complaining',
  'surprised',
  'mischievous',
  'punchline',
  'closing',
]);

type ResolvedCam = 'wide' | 'closeup_abah' | 'closeup_cucu';

function getTargetCameraAt(
  segments: SceneDialogueSegment[],
  tSec: number,
  camera: string,
  cameraMode?: string
): ResolvedCam {
  if (cameraMode === 'fixed' && camera !== 'speaker_locked') {
    return (camera === 'closeup_abah' || camera === 'closeup_cucu') ? camera : 'wide';
  }
  const active = segments.find((s) => tSec >= s.startSec && tSec <= s.endSec);
  if (!active) {
    return 'wide';
  }
  if (
    active.camera_focus === 'wide' ||
    active.camera_focus === 'closeup_abah' ||
    active.camera_focus === 'closeup_cucu'
  ) {
    return active.camera_focus;
  }
  const emotion = (active.emotion || 'neutral').trim().toLowerCase();
  if (EMPHASIS_EMOTIONS.has(emotion)) {
    return active.speaker === 'abah' ? 'closeup_abah' : 'closeup_cucu';
  }
  return 'wide';
}

function getCameraCoords(cam: ResolvedCam, isVertical: boolean, studioBg = false): [number, number, number] {
  if (studioBg && !isVertical) {
    // Full focus on the speaker: zoom in and center them in frame
    if (cam === 'closeup_abah') return [969, -78, 1.9];
    if (cam === 'closeup_cucu') return [-969, -78, 1.9];
    return [0, 0, 1.0];
  }
  if (isVertical) {
    if (cam === 'closeup_abah') return [390, 20, 1.08];
    if (cam === 'closeup_cucu') return [-390, 20, 1.08];
    return [0, 0, 1.0];
  }
  if (cam === 'closeup_abah') return [125, 24, 1.15];
  if (cam === 'closeup_cucu') return [-125, 24, 1.15];
  return [0, 0, 1.0];
}

function getActiveViseme(cues: VisemeCue[], localSec: number): VisemeCode {
  for (const cue of cues) {
    if (localSec >= cue.start && localSec <= cue.end) {
      return cue.value;
    }
  }
  return 'X';
}

export const StudioPodcastScene: React.FC<SceneRenderProps> = ({
  episode_title,
  camera,
  camera_mode,
  visual_props,
  durationSec,
  segments,
}) => {
  const studioBg = visual_props?.studio_bg;
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const isVertical = width < height;
  const currentSec = frame / fps;

  const activeSegment = segments.find(
    (s) => currentSec >= s.startSec && currentSec <= s.endSec
  );

  // Dynamic framing: wide default on 16:9, active speaker focus on 9:16 vertical, smooth 9-frame ease-in-out
  const effectiveDefaultPreset = (tSec: number): ResolvedCam => {
    if (isVertical) {
      const active = segments.find((s) => tSec >= s.startSec && tSec <= s.endSec);
      if (active) return active.speaker === 'abah' ? 'closeup_abah' : 'closeup_cucu';
      return 'wide';
    }
    return getTargetCameraAt(segments, tSec, camera, camera_mode);
  };

  const transitionFrames = 9;
  let curCoords = getCameraCoords(effectiveDefaultPreset(0), isVertical, Boolean(studioBg));
  let fromCoords = curCoords;
  let toCoords = curCoords;
  let activePreset = effectiveDefaultPreset(0);
  let transFrame = transitionFrames;
  for (let fi = 0; fi <= frame; fi += 1) {
    const preset = effectiveDefaultPreset(fi / fps);
    if (preset !== activePreset) {
      fromCoords = curCoords;
      toCoords = getCameraCoords(preset, isVertical, Boolean(studioBg));
      activePreset = preset;
      transFrame = 0;
    }
    if (transFrame < transitionFrames) {
      transFrame += 1;
      const p = 0.5 * (1 - Math.cos(Math.PI * Math.min(1, transFrame / transitionFrames)));
      curCoords = [
        fromCoords[0] + (toCoords[0] - fromCoords[0]) * p,
        fromCoords[1] + (toCoords[1] - fromCoords[1]) * p,
        fromCoords[2] + (toCoords[2] - fromCoords[2]) * p,
      ];
    } else {
      curCoords = toCoords;
    }
  }

  const abahViseme: VisemeCode =
    activeSegment?.speaker === 'abah'
      ? getActiveViseme(activeSegment.visemes, currentSec - activeSegment.startSec)
      : 'X';

  const cucuViseme: VisemeCode =
    activeSegment?.speaker === 'cucu'
      ? getActiveViseme(activeSegment.visemes, currentSec - activeSegment.startSec)
      : 'X';

  const camTransform = `translate(${curCoords[0].toFixed(2)}px, ${curCoords[1].toFixed(2)}px) scale(${curCoords[2].toFixed(4)})`;

  // Subtle ambient lamp flicker
  const lampPulse = 0.92 + Math.sin(frame / (fps * 1.8)) * 0.04;

  return (
    <AbsoluteFill style={{ backgroundColor: '#1d1410', overflow: 'hidden' }}>
      {/* Audio tracks */}
      {(() => {
        const isSharedSceneAudio =
          segments.length > 1 &&
          segments.every((s, i) => (i === 0 ? s.playAudio !== false : s.playAudio === false));
        const sharedDurFrames = Math.max(
          1,
          Math.round((durationSec || segments[segments.length - 1]?.endSec || durationInFrames / fps) * fps)
        );
        return segments
          .filter((seg) => seg.playAudio !== false && Boolean(seg.audioPublicPath))
          .map((seg) => {
            const fromFrame = Math.max(0, Math.round(seg.startSec * fps));
            const durFrames = isSharedSceneAudio
              ? sharedDurFrames
              : Math.max(1, Math.round((seg.endSec - seg.startSec) * fps));
            return (
              <Sequence key={seg.line_id} from={fromFrame} durationInFrames={durFrames}>
                <Audio
                  src={resolveMediaSrc(seg.audioPublicPath)}
                  startFrom={Math.max(0, Math.round((seg.audioOffsetSec ?? 0) * fps))}
                />
              </Sequence>
            );
          });
      })()}

      {/* Camera stage */}
      <div
        style={{
          width: '100%',
          height: '100%',
          transform: camTransform,
          transformOrigin: 'center center',
        }}
      >
        <svg
          viewBox="0 0 1920 1080"
          width="100%"
          height="100%"
          preserveAspectRatio={isVertical ? 'xMidYMid slice' : 'xMidYMid meet'}
          style={{ overflow: 'visible' }}
        >
          <defs>
            <radialGradient id="warmLamp" cx="50%" cy="18%" r="65%">
              <stop offset="0%" stopColor="#ffcf87" stopOpacity={0.42 * lampPulse} />
              <stop offset="45%" stopColor="#d97f38" stopOpacity={0.14 * lampPulse} />
              <stop offset="100%" stopColor="#1d1410" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="wallGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2a1d17" />
              <stop offset="100%" stopColor="#17100c" />
            </linearGradient>
            <linearGradient id="deskGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#5c3a24" />
              <stop offset="100%" stopColor="#3b2314" />
            </linearGradient>
          </defs>

          {studioBg ? (
            <image href={resolveMediaSrc(studioBg)} x={-140} y={-79} width={2200} height={1238} preserveAspectRatio="xMidYMid slice" />
          ) : null}
          {!studioBg && (<>
          {/* Back wall */}
          <rect width="1920" height="1080" fill="url(#wallGrad)" />

          {/* Acoustic wood slats */}
          <g opacity="0.28">
            {Array.from({ length: 18 }).map((_, i) => (
              <rect
                key={i}
                x={80 + i * 102}
                y={60}
                width={32}
                height={760}
                rx={4}
                fill="#4a3022"
              />
            ))}
          </g>

          {/* Warm studio neon/wood sign */}
          <g transform="translate(960, 185)">
            <rect
              x={-215}
              y={-46}
              width={430}
              height={88}
              rx={18}
              fill="#231712"
              stroke="#d99b52"
              strokeWidth={3}
              opacity={0.9}
            />
            <text
              x={0}
              y={10}
              textAnchor="middle"
              fill="#f6d59f"
              fontSize="34"
              fontWeight="700"
              fontFamily="sans-serif"
              letterSpacing="2"
            >
              CERITA DARI ABAH
            </text>
          </g>

          {/* Bookshelf & warm decor */}
          <g transform="translate(830, 310)" opacity={0.85}>
            <rect x={0} y={0} width={260} height={14} rx={4} fill="#5b3a27" />
            <rect x={24} y={-68} width={22} height={68} rx={3} fill="#9c4f38" />
            <rect x={50} y={-80} width={24} height={80} rx={3} fill="#c48f45" />
            <rect x={78} y={-60} width={20} height={60} rx={3} fill="#4a6f62" />
            {/* Potted plant */}
            <rect x={190} y={-40} width={44} height={40} rx={6} fill="#9e5a3c" />
            <path d="M 212 -40 Q 192 -82 178 -68 Q 198 -48 212 -40 Z" fill="#4f7a56" />
            <path d="M 212 -40 Q 214 -92 228 -78 Q 222 -52 212 -40 Z" fill="#639168" />
          </g>

          {/* Ambient lamp glow */}
          <rect width="1920" height="1080" fill="url(#warmLamp)" />

          {/* Hanging warm lamp fixture */}
          <line x1="960" y1="0" x2="960" y2="75" stroke="#110c0a" strokeWidth={6} />
          <path d="M 905 110 L 930 72 L 990 72 L 1015 110 Z" fill="#2b211c" />
          <ellipse cx="960" cy="112" rx="30" ry="9" fill="#ffe1a8" />

          </>)}
          {studioBg && (
            <g fill="#1a0f08" opacity={0.32}>
              <ellipse cx={450} cy={918} rx={225} ry={36} />
              <ellipse cx={1470} cy={918} rx={225} ry={36} />
            </g>
          )}
          {/* Characters */}
          <g transform={studioBg ? "translate(450, 560)" : "translate(560, 560)"}>
            <CharacterRig
              speaker="abah"
              viseme={abahViseme}
              frame={frame}
              fps={fps}
              isSpeaking={activeSegment?.speaker === 'abah'}
              emotion={activeSegment?.emotion}
              scale={studioBg ? 1.18 : 1.32}
              seated={Boolean(studioBg)}
              facing={studioBg ? 'right' : undefined}
            />
          </g>

          <g transform={studioBg ? "translate(1470, 560)" : "translate(1360, 560)"}>
            <CharacterRig
              speaker="cucu"
              viseme={cucuViseme}
              frame={frame}
              fps={fps}
              isSpeaking={activeSegment?.speaker === 'cucu'}
              emotion={activeSegment?.emotion}
              scale={studioBg ? 1.18 : 1.32}
              seated={Boolean(studioBg)}
              facing={studioBg ? 'left' : undefined}
            />
          </g>

          {studioBg && <rect width="1920" height="1080" fill="url(#warmLamp)" pointerEvents="none" />}
          {!studioBg && (<>
          {/* Podcast table */}
          <rect x={140} y={785} width={1640} height={36} rx={10} fill="url(#deskGrad)" />
          <rect x={170} y={821} width={1580} height={260} fill="#2b1a10" />

          {/* Condenser microphones on desk */}
          <g transform="translate(690, 785)">
            <rect x={-26} y={-8} width={52} height={10} rx={4} fill="#222" />
            <path d="M 0 -8 L -18 -95 L -42 -125" stroke="#2c2c2c" strokeWidth={8} fill="none" strokeLinecap="round" />
            <rect x={-62} y={-148} width={34} height={54} rx={15} fill="#3a3a3a" transform="rotate(-35 -45 -121)" />
          </g>
          <g transform="translate(1230, 785)">
            <rect x={-26} y={-8} width={52} height={10} rx={4} fill="#222" />
            <path d="M 0 -8 L 18 -95 L 42 -125" stroke="#2c2c2c" strokeWidth={8} fill="none" strokeLinecap="round" />
            <rect x={28} y={-148} width={34} height={54} rx={15} fill="#3a3a3a" transform="rotate(35 45 -121)" />
          </g>

          {/* Warm tea mugs */}
          <g transform="translate(835, 750)">
            <rect x={0} y={0} width={36} height={35} rx={6} fill="#e6d6bf" />
            <path d="M 36 8 C 48 8, 48 27, 36 27" stroke="#e6d6bf" strokeWidth={5} fill="none" />
          </g>
          <g transform="translate(1055, 750)">
            <rect x={0} y={0} width={36} height={35} rx={6} fill="#c47449" />
            <path d="M 36 8 C 48 8, 48 27, 36 27" stroke="#c47449" strokeWidth={5} fill="none" />
          </g>
          </>)}
        </svg>
      </div>

      {/* Subtle episode badge top-left */}
      <div
        style={{
          position: 'absolute',
          top: 34,
          left: 44,
          backgroundColor: 'rgba(24, 16, 12, 0.72)',
          border: '1px solid rgba(246, 213, 159, 0.3)',
          borderRadius: 12,
          padding: '10px 18px',
          color: '#f6d59f',
          fontFamily: 'sans-serif',
          fontSize: 20,
          fontWeight: 600,
        }}
      >
        {episode_title}
      </div>

      {/* Active dialogue subtitle (short anti-spoiler phrase synced to word timings) */}
      {(() => {
        const subText = getActiveSubtitleText(activeSegment, currentSec);
        if (!subText) return null;
        return (
          <div
            style={{
              position: 'absolute',
              bottom: isVertical ? 140 : 44,
              left: '50%',
              transform: 'translateX(-50%)',
              maxWidth: isVertical ? '88%' : 1380,
              backgroundColor: 'rgba(18, 12, 9, 0.84)',
              border: '1px solid rgba(246, 213, 159, 0.25)',
              borderRadius: 16,
              padding: '16px 28px',
              color: '#faf4ea',
              fontFamily: 'sans-serif',
              fontSize: isVertical ? 34 : 30,
              lineHeight: 1.35,
              textAlign: 'center',
            }}
          >
            {subText}
          </div>
        );
      })()}
    </AbsoluteFill>
  );
};
