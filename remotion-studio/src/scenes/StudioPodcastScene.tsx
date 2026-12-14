import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { CharacterRig } from '../components/CharacterRig';
import type { SceneRenderProps, VisemeCode, VisemeCue } from '../types';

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
  segments,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentSec = frame / fps;

  const activeSegment = segments.find(
    (s) => currentSec >= s.startSec && currentSec <= s.endSec
  );

  // Speaker-locked framing: close-up 1.18x on active speaker; wide on gap > 0.6s or intro
  const useSpeakerLock = camera === 'speaker_locked' || camera_mode !== 'fixed';
  let effectiveCam: 'wide' | 'closeup_abah' | 'closeup_cucu' =
    camera === 'speaker_locked' ? 'wide' : camera;

  if (useSpeakerLock && segments.length > 0) {
    if (activeSegment) {
      effectiveCam =
        activeSegment.speaker === 'abah' ? 'closeup_abah' : 'closeup_cucu';
    } else {
      // Check if we are in a short <= 0.6s gap inside the same speaker or brief beat
      const prevSeg = [...segments].reverse().find((s) => s.endSec <= currentSec);
      const nextSeg = segments.find((s) => s.startSec >= currentSec);
      if (prevSeg && nextSeg && nextSeg.startSec - prevSeg.endSec <= 0.6) {
        effectiveCam =
          prevSeg.speaker === 'abah' ? 'closeup_abah' : 'closeup_cucu';
      } else {
        effectiveCam = 'wide';
      }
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

  // Camera transforms (1.18x subtle punch-in per skill_visual_director.md)
  let camTransform = 'translate(0px, 0px) scale(1)';
  if (effectiveCam === 'closeup_abah') {
    camTransform = 'translate(145px, 28px) scale(1.18)';
  } else if (effectiveCam === 'closeup_cucu') {
    camTransform = 'translate(-145px, 28px) scale(1.18)';
  }

  // Subtle ambient lamp flicker
  const lampPulse = 0.92 + Math.sin(frame / (fps * 1.8)) * 0.04;

  return (
    <AbsoluteFill style={{ backgroundColor: '#1d1410', overflow: 'hidden' }}>
      {/* Audio tracks */}
      {segments
        .filter((seg) => seg.playAudio !== false && Boolean(seg.audioPublicPath))
        .map((seg) => {
          const fromFrame = Math.max(0, Math.round(seg.startSec * fps));
          const durFrames = Math.max(
            1,
            Math.round((seg.endSec - seg.startSec) * fps)
          );
          return (
            <Sequence key={seg.line_id} from={fromFrame} durationInFrames={durFrames}>
              <Audio src={staticFile(seg.audioPublicPath)} />
            </Sequence>
          );
        })}

      {/* Camera stage */}
      <div
        style={{
          width: '100%',
          height: '100%',
          transform: camTransform,
          transformOrigin: 'center center',
        }}
      >
        <svg viewBox="0 0 1920 1080" width="1920" height="1080">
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

          {/* Characters */}
          <g transform="translate(560, 560)">
            <CharacterRig
              speaker="abah"
              viseme={abahViseme}
              frame={frame}
              fps={fps}
              isSpeaking={activeSegment?.speaker === 'abah'}
              emotion={activeSegment?.emotion}
              scale={1.32}
            />
          </g>

          <g transform="translate(1360, 560)">
            <CharacterRig
              speaker="cucu"
              viseme={cucuViseme}
              frame={frame}
              fps={fps}
              isSpeaking={activeSegment?.speaker === 'cucu'}
              emotion={activeSegment?.emotion}
              scale={1.32}
            />
          </g>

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

      {/* Active dialogue subtitle */}
      {activeSegment && (
        <div
          style={{
            position: 'absolute',
            bottom: 44,
            left: '50%',
            transform: 'translateX(-50%)',
            maxWidth: 1380,
            backgroundColor: 'rgba(18, 12, 9, 0.84)',
            border: '1px solid rgba(246, 213, 159, 0.25)',
            borderRadius: 16,
            padding: '16px 28px',
            color: '#faf4ea',
            fontFamily: 'sans-serif',
            fontSize: 30,
            lineHeight: 1.35,
            textAlign: 'center',
          }}
        >
          <span
            style={{
              color: activeSegment.speaker === 'abah' ? '#f6be72' : '#8ed0b5',
              fontWeight: 700,
              marginRight: 12,
            }}
          >
            {activeSegment.speaker === 'abah' ? 'Abah:' : 'Raka:'}
          </span>
          {activeSegment.text}
        </div>
      )}
    </AbsoluteFill>
  );
};
