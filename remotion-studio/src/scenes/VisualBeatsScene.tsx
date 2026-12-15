import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Img,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { CharacterRig } from '../components/CharacterRig';
import { resolveMediaSrc } from '../media';
import { getActiveSubtitleText } from '../subtitles';
import type {
  ActionFxSpec,
  BeatElement,
  SceneDialogueSegment,
  SceneRenderProps,
  VisemeCode,
  VisemeCue,
  VisualBeat,
} from '../types';

type ResolvedTheme = 'paper_warm' | 'dark_editorial' | 'sage_nostalgia' | 'sunset_sepia';

interface ThemePalette {
  id: ResolvedTheme;
  isDark: boolean;
  bgBase: string;
  bgGradient: string;
  text: string;
  muted: string;
  accent: string;
  accentSoft: string;
  cardBg: string;
  cardBorder: string;
  gridColor: string;
}

const THEME_PALETTES: Record<ResolvedTheme, ThemePalette> = {
  paper_warm: {
    id: 'paper_warm',
    isDark: false,
    bgBase: '#f4ecdc',
    bgGradient: 'radial-gradient(circle at 28% 25%, #fff9ed 0%, #f1e4cd 55%, #e4d2b4 100%)',
    text: '#261b14',
    muted: '#4d3b2d',
    accent: '#b55233',
    accentSoft: 'rgba(181, 82, 51, 0.14)',
    cardBg: 'rgba(255, 250, 241, 0.90)',
    cardBorder: 'rgba(181, 82, 51, 0.28)',
    gridColor: 'rgba(122, 86, 56, 0.10)',
  },
  sage_nostalgia: {
    id: 'sage_nostalgia',
    isDark: false,
    bgBase: '#e8eee1',
    bgGradient: 'radial-gradient(circle at 72% 24%, #f6faef 0%, #e5ecdc 55%, #d3dec8 100%)',
    text: '#1f2b24',
    muted: '#3c4d43',
    accent: '#356659',
    accentSoft: 'rgba(53, 102, 89, 0.14)',
    cardBg: 'rgba(250, 253, 246, 0.90)',
    cardBorder: 'rgba(53, 102, 89, 0.28)',
    gridColor: 'rgba(53, 102, 89, 0.09)',
  },
  sunset_sepia: {
    id: 'sunset_sepia',
    isDark: false,
    bgBase: '#f4dfcb',
    bgGradient: 'linear-gradient(165deg, #fff1df 0%, #f2d5b7 56%, #e4b991 100%)',
    text: '#2b1a12',
    muted: '#593b2c',
    accent: '#9c4527',
    accentSoft: 'rgba(156, 69, 39, 0.15)',
    cardBg: 'rgba(255, 247, 238, 0.89)',
    cardBorder: 'rgba(156, 69, 39, 0.30)',
    gridColor: 'rgba(120, 62, 34, 0.08)',
  },
  dark_editorial: {
    id: 'dark_editorial',
    isDark: true,
    bgBase: '#19221f',
    bgGradient: 'radial-gradient(circle at 35% 35%, #2a3934 0%, #19221f 62%, #111715 100%)',
    text: '#f7efe2',
    muted: '#cfd8d3',
    accent: '#e0914d',
    accentSoft: 'rgba(224, 145, 77, 0.18)',
    cardBg: 'rgba(31, 42, 38, 0.88)',
    cardBorder: 'rgba(224, 145, 77, 0.34)',
    gridColor: 'rgba(224, 145, 77, 0.08)',
  },
};

function resolveTheme(beatTheme?: string, sceneTheme?: string): ThemePalette {
  const raw = (beatTheme || sceneTheme || 'paper_warm').toLowerCase();
  if (raw === 'dark' || raw === 'dark_editorial') return THEME_PALETTES.dark_editorial;
  if (raw === 'sage' || raw === 'sage_nostalgia') return THEME_PALETTES.sage_nostalgia;
  if (raw === 'sunset' || raw === 'sunset_sepia') return THEME_PALETTES.sunset_sepia;
  return THEME_PALETTES.paper_warm;
}

function getVisemeAt(cues: VisemeCue[], localSec: number): VisemeCode {
  for (const c of cues) {
    if (localSec >= c.start && localSec <= c.end) return c.value;
  }
  return 'X';
}

const DEC_2026_WEEKS: Array<Array<number | null>> = [
  [null, null, 1, 2, 3, 4, 5],
  [6, 7, 8, 9, 10, 11, 12],
  [13, 14, 15, 16, 17, 18, 19],
  [20, 21, 22, 23, 24, 25, 26],
  [27, 28, 29, 30, 31, null, null],
];
const WEEKDAYS_ID = ['MIN', 'SEN', 'SEL', 'RAB', 'KAM', 'JUM', 'SAB'];

const CalendarDec2026SVG: React.FC<{
  circleProg?: number;
  highlightDay?: number;
}> = ({ circleProg = 0, highlightDay = 25 }) => {
  // Find exact cell center for highlightDay (default Dec 25, 2026 -> row 3, col 5)
  let targetRow = 3;
  let targetCol = 5;
  DEC_2026_WEEKS.forEach((wk, ri) => {
    wk.forEach((d, ci) => {
      if (d === highlightDay) {
        targetRow = ri;
        targetCol = ci;
      }
    });
  });

  const cellW = 42;
  const cellH = 34;
  const gridX = 24;
  const gridY = 122;
  const cx = gridX + targetCol * cellW + cellW / 2;
  const cy = gridY + targetRow * cellH + cellH / 2;
  const ringLen = 148;
  const dashOffset = ringLen * (1 - Math.max(0, Math.min(1, circleProg)));

  return (
    <svg viewBox="0 0 340 320" style={{ width: '92%', height: '92%', overflow: 'visible' }}>
      {/* Hanging string & nail */}
      <line x1="170" y1="8" x2="108" y2="34" stroke="#7c563a" strokeWidth="3" />
      <line x1="170" y1="8" x2="232" y2="34" stroke="#7c563a" strokeWidth="3" />
      <circle cx="170" cy="8" r="5" fill="#4f3422" />

      {/* Paper backing shadow */}
      <rect x="20" y="34" width="306" height="276" rx="14" fill="rgba(52,32,18,0.16)" />
      {/* Vintage cream sheet */}
      <rect x="14" y="28" width="306" height="276" rx="14" fill="#fff9ed" stroke="#8a5a3c" strokeWidth="3" />
      {/* Wooden top bar */}
      <rect x="12" y="26" width="310" height="14" rx="6" fill="#6f4329" />
      {/* Red December header */}
      <rect x="22" y="46" width="290" height="44" rx="8" fill="#b55233" />
      <text x="38" y="75" fill="#fff8ef" fontSize="22" fontWeight="900" fontFamily="sans-serif" letterSpacing="1.5">
        DESEMBER
      </text>
      <text x="296" y="75" textAnchor="end" fill="#ffd9b3" fontSize="20" fontWeight="800" fontFamily="sans-serif">
        2026
      </text>

      {/* Weekday headers */}
      {WEEKDAYS_ID.map((dayName, ci) => (
        <text
          key={dayName}
          x={gridX + ci * cellW + cellW / 2}
          y={112}
          textAnchor="middle"
          fontSize="12"
          fontWeight="800"
          fontFamily="sans-serif"
          fill={ci === 0 || ci === 6 ? '#b55233' : '#5e4331'}
        >
          {dayName}
        </text>
      ))}
      <line x1="22" y1="118" x2="312" y2="118" stroke="rgba(138,90,60,0.28)" strokeWidth="1.5" />

      {/* Dates grid */}
      {DEC_2026_WEEKS.map((wk, ri) =>
        wk.map((d, ci) => {
          if (d === null) return null;
          const x = gridX + ci * cellW + cellW / 2;
          const y = gridY + ri * cellH + 22;
          const isTarget = d === highlightDay;
          return (
            <g key={`${ri}-${ci}`}>
              {isTarget && circleProg > 0.05 && (
                <circle
                  cx={x}
                  cy={y - 6}
                  r="16"
                  fill="rgba(201, 42, 42, 0.14)"
                />
              )}
              <text
                x={x}
                y={y}
                textAnchor="middle"
                fontSize={isTarget && circleProg > 0.1 ? '17' : '15'}
                fontWeight={isTarget ? '900' : '700'}
                fontFamily="sans-serif"
                fill={
                  isTarget && circleProg > 0.1
                    ? '#c92a2a'
                    : ci === 0 || ci === 6
                      ? '#b55233'
                      : '#2b1d14'
                }
              >
                {d}
              </text>
            </g>
          );
        })
      )}

      {/* Animated red pencil ink circle around target date */}
      {circleProg > 0.01 && (
        <g>
          <ellipse
            cx={cx}
            cy={cy - 1}
            rx={21}
            ry={16}
            fill="none"
            stroke="#c92a2a"
            strokeWidth="4.2"
            strokeLinecap="round"
            strokeDasharray={ringLen}
            strokeDashoffset={dashOffset}
            transform={`rotate(-8 ${cx} ${cy - 1})`}
          />
          {/* Stylized red pencil pointing at circled date */}
          <g
            transform={`translate(${cx + 22}, ${cy - 18}) rotate(-36)`}
            opacity={Math.min(1, circleProg * 2.2)}
          >
            <rect x="0" y="-6" width="54" height="12" rx="3" fill="#d93829" stroke="#7c1d13" strokeWidth="1.8" />
            <polygon points="0,-6 -12,0 0,6" fill="#f3cfa4" stroke="#7c1d13" strokeWidth="1.5" />
            <polygon points="-7,-2.5 -12,0 -7,2.5" fill="#c92a2a" />
            <rect x="50" y="-6" width="8" height="12" rx="2" fill="#e8b89a" stroke="#7c1d13" strokeWidth="1.5" />
          </g>
        </g>
      )}
    </svg>
  );
};

const ActionFxOverlay: React.FC<{
  fx?: ActionFxSpec | null;
  fxProg: number;
  hasCalendarWidget: boolean;
  palette: ThemePalette;
  isVertical: boolean;
  width: number;
  height: number;
}> = ({ fx, fxProg, hasCalendarWidget, palette, isVertical, width, height }) => {
  if (!fx || fxProg <= 0.01) return null;

  if (fx.type === 'rain_drops') {
    const drops = Array.from({ length: 18 }, (_, i) => {
      const rx = ((i * 113 + 70) % (width - 140)) + 70;
      const offset = ((fxProg * 260 + i * 67) % (height * 0.65));
      return { x: rx, y: 120 + offset };
    });
    return (
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 4 }}
      >
        {drops.map((d, idx) => (
          <line
            key={idx}
            x1={d.x}
            y1={d.y}
            x2={d.x - 10}
            y2={d.y + 32}
            stroke="rgba(72, 138, 199, 0.48)"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
        ))}
      </svg>
    );
  }

  if (fx.type === 'draw_circle' && hasCalendarWidget) {
    // Handled natively around exact target cell inside CalendarDec2026SVG
    return null;
  }

  const cx = width * 0.5;
  const cy = isVertical ? height * 0.52 : height * 0.54;

  if (fx.type === 'draw_circle') {
    const ringLen = 1100;
    return (
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 6 }}
      >
        <ellipse
          cx={cx}
          cy={cy}
          rx={185}
          ry={155}
          fill="none"
          stroke="#c92a2a"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={ringLen}
          strokeDashoffset={ringLen * (1 - fxProg)}
        />
      </svg>
    );
  }

  if (fx.type === 'cross_out') {
    const p1 = Math.min(1, fxProg * 2);
    const p2 = Math.max(0, Math.min(1, (fxProg - 0.5) * 2));
    const lineLen = 340;
    return (
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 6 }}
      >
        <line
          x1={cx - 120}
          y1={cy - 120}
          x2={cx + 120}
          y2={cy + 120}
          stroke="#c92a2a"
          strokeWidth="16"
          strokeLinecap="round"
          strokeDasharray={lineLen}
          strokeDashoffset={lineLen * (1 - p1)}
        />
        <line
          x1={cx + 120}
          y1={cy - 120}
          x2={cx - 120}
          y2={cy + 120}
          stroke="#c92a2a"
          strokeWidth="16"
          strokeLinecap="round"
          strokeDasharray={lineLen}
          strokeDashoffset={lineLen * (1 - p2)}
        />
      </svg>
    );
  }

  if (fx.type === 'signal_cut') {
    return (
      <div
        style={{
          position: 'absolute',
          top: isVertical ? height * 0.44 : 330,
          left: '50%',
          transform: `translateX(-50%) scale(${0.7 + 0.3 * Math.min(1, fxProg * 1.8)})`,
          padding: '10px 26px',
          borderRadius: 16,
          backgroundColor: '#c92a2a',
          color: '#fff9f2',
          fontSize: 30,
          fontWeight: 900,
          border: '3px solid #fff5eb',
          boxShadow: '0 12px 28px rgba(150,20,20,0.35)',
          zIndex: 6,
        }}
      >
        ⚡ {fx.label || 'SAMBUNGAN PUTUS!'}
      </div>
    );
  }

  if (fx.type === 'coin_drop') {
    const dropY = interpolate(Math.min(1, fxProg), [0, 1], [-120, 40]);
    return (
      <div
        style={{
          position: 'absolute',
          top: cy - 200 + dropY,
          left: cx,
          transform: 'translateX(-50%)',
          width: 72,
          height: 72,
          borderRadius: '50%',
          backgroundColor: '#e8b339',
          border: '4px solid #8a5b11',
          color: '#4f3204',
          fontSize: 20,
          fontWeight: 900,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: '0 8px 18px rgba(0,0,0,0.22)',
          zIndex: 6,
        }}
      >
        Rp100
      </div>
    );
  }

  if (fx.type === 'highlight_arrow') {
    const arrowLen = 220;
    return (
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 6 }}
      >
        <path
          d={`M ${cx - 250} ${cy - 160} Q ${cx - 170} ${cy - 190}, ${cx - 110} ${cy - 105}`}
          fill="none"
          stroke={palette.accent}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={arrowLen}
          strokeDashoffset={arrowLen * (1 - fxProg)}
        />
      </svg>
    );
  }

  return null;
};

const BackgroundAtmosphere: React.FC<{
  palette: ThemePalette;
  frame: number;
  beatProg: number;
  width: number;
  height: number;
}> = ({ palette, frame, beatProg, width, height }) => {
  const bgDriftScale = interpolate(beatProg, [0, 1], [1.0, 1.035]);
  const floatA = Math.sin(frame * 0.028) * 14;
  const floatB = Math.cos(frame * 0.022) * 18;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        transform: `scale(${bgDriftScale})`,
        background: palette.bgGradient,
        overflow: 'hidden',
      }}
    >
      {/* Editorial subtle dot / drafting grid */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage:
            palette.id === 'dark_editorial'
              ? `linear-gradient(${palette.gridColor} 1px, transparent 1px), linear-gradient(90deg, ${palette.gridColor} 1px, transparent 1px)`
              : `radial-gradient(${palette.gridColor} 1.6px, transparent 1.6px)`,
          backgroundSize: palette.id === 'dark_editorial' ? '48px 48px' : '28px 28px',
        }}
      />

      {/* Warm notebook margin lines on paper_warm */}
      {palette.id === 'paper_warm' && (
        <div
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: Math.round(width * 0.052),
            width: 3,
            borderLeft: '2px solid rgba(181, 82, 51, 0.14)',
            borderRight: '1px solid rgba(181, 82, 51, 0.08)',
          }}
        />
      )}

      {/* Atmospheric layered hills / horizon silhouette on sage & sunset */}
      {(palette.id === 'sage_nostalgia' || palette.id === 'sunset_sepia') && (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
          preserveAspectRatio="none"
        >
          {palette.id === 'sunset_sepia' && (
            <circle
              cx={width * 0.78}
              cy={height * 0.24 + floatA * 0.3}
              r={Math.min(width, height) * 0.14}
              fill="rgba(255, 224, 168, 0.45)"
            />
          )}
          <path
            d={`M 0 ${height * 0.80} Q ${width * 0.26} ${height * 0.70}, ${width * 0.56} ${height * 0.79} T ${width} ${height * 0.74} L ${width} ${height} L 0 ${height} Z`}
            fill={
              palette.id === 'sage_nostalgia'
                ? 'rgba(130, 158, 122, 0.16)'
                : 'rgba(196, 132, 86, 0.16)'
            }
          />
          <path
            d={`M 0 ${height * 0.88} Q ${width * 0.34} ${height * 0.82}, ${width * 0.68} ${height * 0.89} T ${width} ${height * 0.85} L ${width} ${height} L 0 ${height} Z`}
            fill={
              palette.id === 'sage_nostalgia'
                ? 'rgba(92, 122, 89, 0.15)'
                : 'rgba(166, 98, 56, 0.18)'
            }
          />
        </svg>
      )}

      {/* Soft ambient bokeh & warm window light */}
      <div
        style={{
          position: 'absolute',
          top: -120 + floatA,
          left: -80 + floatB,
          width: 480,
          height: 480,
          borderRadius: '50%',
          background: palette.isDark
            ? 'radial-gradient(circle, rgba(224,145,77,0.14) 0%, transparent 70%)'
            : 'radial-gradient(circle, rgba(255,246,214,0.65) 0%, transparent 70%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          bottom: -140 - floatB * 0.5,
          right: -90 - floatA * 0.5,
          width: 520,
          height: 520,
          borderRadius: '50%',
          background: palette.isDark
            ? 'radial-gradient(circle, rgba(53,102,89,0.22) 0%, transparent 72%)'
            : 'radial-gradient(circle, rgba(181,82,51,0.10) 0%, transparent 72%)',
        }}
      />

      {/* Editorial inset frame */}
      <div
        style={{
          position: 'absolute',
          inset: 20,
          borderRadius: 24,
          border: `1.5px solid ${palette.cardBorder}`,
          pointerEvents: 'none',
        }}
      />
    </div>
  );
};

const StudioCutbackLayer: React.FC<{
  studioBg: string;
  activeSegment?: SceneDialogueSegment;
  frame: number;
  fps: number;
  currentSec: number;
  isVertical: boolean;
}> = ({ studioBg, activeSegment, frame, fps, currentSec, isVertical }) => {
  const spk = activeSegment?.speaker === 'abah' ? 'abah' : 'cucu';
  const abahViseme: VisemeCode =
    activeSegment && activeSegment.speaker === 'abah'
      ? getVisemeAt(activeSegment.visemes ?? [], currentSec - activeSegment.startSec)
      : 'X';
  const cucuViseme: VisemeCode =
    activeSegment && activeSegment.speaker === 'cucu'
      ? getVisemeAt(activeSegment.visemes ?? [], currentSec - activeSegment.startSec)
      : 'X';

  const zoomTransform = isVertical
    ? spk === 'abah'
      ? 'translate(320px, 15px) scale(1.12)'
      : 'translate(-320px, 15px) scale(1.12)'
    : spk === 'abah'
      ? 'translate(420px, -35px) scale(1.38)'
      : 'translate(-420px, -35px) scale(1.38)';

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        transform: zoomTransform,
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
        <image
          href={resolveMediaSrc(studioBg)}
          x={-140}
          y={-79}
          width={2200}
          height={1238}
          preserveAspectRatio="xMidYMid slice"
        />
        <g fill="#1a0f08" opacity={0.32}>
          <ellipse cx={450} cy={918} rx={225} ry={36} />
          <ellipse cx={1470} cy={918} rx={225} ry={36} />
        </g>
        <g transform="translate(450, 560)">
          <CharacterRig
            speaker="abah"
            viseme={abahViseme}
            frame={frame}
            fps={fps}
            isSpeaking={activeSegment?.speaker === 'abah'}
            emotion={activeSegment?.emotion}
            scale={1.18}
            seated
            facing="right"
          />
        </g>
        <g transform="translate(1470, 560)">
          <CharacterRig
            speaker="cucu"
            viseme={cucuViseme}
            frame={frame}
            fps={fps}
            isSpeaking={activeSegment?.speaker === 'cucu'}
            emotion={activeSegment?.emotion}
            scale={1.18}
            seated
            facing="left"
          />
        </g>
      </svg>
    </div>
  );
};

const MiniHostPip: React.FC<{
  activeSegment?: SceneDialogueSegment;
  frame: number;
  fps: number;
  currentSec: number;
  palette: ThemePalette;
  isVertical: boolean;
}> = ({ activeSegment, frame, fps, currentSec, palette, isVertical }) => {
  const speaker = activeSegment?.speaker === 'cucu' ? 'cucu' : 'abah';
  const viseme = activeSegment
    ? getVisemeAt(activeSegment.visemes ?? [], currentSec - activeSegment.startSec)
    : 'X';
  const size = isVertical ? 148 : 176;

  return (
    <div
      style={{
        position: 'absolute',
        top: isVertical ? 36 : 46,
        right: isVertical ? 36 : 52,
        width: size,
        height: size,
        borderRadius: 24,
        overflow: 'hidden',
        border: `3px solid ${palette.accent}`,
        backgroundColor: '#2a1c13',
        boxShadow: '0 14px 30px rgba(15, 10, 6, 0.30)',
        zIndex: 5,
      }}
    >
      <svg viewBox="0 0 320 320" width="100%" height="100%">
        <image
          href={resolveMediaSrc('studio-saung-flat.jpg')}
          x={-160}
          y={-40}
          width={640}
          height={360}
          preserveAspectRatio="xMidYMid slice"
          opacity={0.92}
        />
        <g transform="translate(160, 215)">
          <CharacterRig
            speaker={speaker}
            viseme={viseme}
            frame={frame}
            fps={fps}
            isSpeaking={Boolean(activeSegment)}
            emotion={activeSegment?.emotion}
            scale={0.82}
            seated
            facing={speaker === 'abah' ? 'right' : 'left'}
          />
        </g>
      </svg>
      <div
        style={{
          position: 'absolute',
          bottom: 8,
          left: '50%',
          transform: 'translateX(-50%)',
          padding: '2px 10px',
          borderRadius: 999,
          backgroundColor: 'rgba(18, 12, 9, 0.82)',
          color: '#f8ebd4',
          fontSize: 13,
          fontWeight: 700,
          letterSpacing: 0.4,
          whiteSpace: 'nowrap',
        }}
      >
        {speaker === 'abah' ? 'Abah · Saung' : 'Jang · Saung'}
      </div>
    </div>
  );
};

export const VisualBeatsScene: React.FC<SceneRenderProps> = ({
  beats: sceneBeats,
  visual_props,
  bg_theme,
  durationSec,
  segments,
  sfxInPublicPath,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const isVertical = width < height;
  const currentSec = frame / fps;

  const beats: VisualBeat[] =
    sceneBeats && sceneBeats.length > 0
      ? sceneBeats
      : visual_props.beats ?? [];

  const activeBeatIndex = Math.max(
    0,
    beats.findIndex((b) => currentSec >= b.start_sec && currentSec < b.end_sec)
  );
  const activeBeat =
    beats.find((b) => currentSec >= b.start_sec && currentSec < b.end_sec) ??
    beats[beats.length - 1];

  const activeSegment = segments.find(
    (s) => currentSec >= s.startSec && currentSec <= s.endSec
  );

  const palette = resolveTheme(activeBeat?.theme, bg_theme);

  const beatStartFrame = Math.round((activeBeat?.start_sec ?? 0) * fps);
  const beatFrame = Math.max(0, frame - beatStartFrame);
  const beatDurSec = Math.max(
    0.5,
    (activeBeat?.end_sec ?? 4) - (activeBeat?.start_sec ?? 0)
  );
  const beatProg = Math.min(1, beatFrame / (beatDurSec * fps));

  const enterSpring = spring({
    frame: beatFrame,
    fps,
    config: { damping: 16, stiffness: 180 },
  });

  const isStudioCutback = activeBeat?.layout === 'studio_cutback';
  const showPipSpeaker = !isStudioCutback && Boolean(activeBeat?.pip_speaker);
  const actionFx = activeBeat?.action_fx;
  const fxTriggerSec = actionFx ? (actionFx.trigger_sec ?? (activeBeat?.start_sec ?? 0) + 0.35) : 0;
  const fxProg =
    actionFx && currentSec >= fxTriggerSec
      ? Math.min(1, (currentSec - fxTriggerSec) / 0.55)
      : 0;
  const hasCalendarWidget = Boolean(
    activeBeat?.elements?.some(
      (e) => e.widget === 'calendar_dec_2026' || e.asset_id === 'kalender_dinding_kertas'
    )
  );

  const drawCircleBeat = beats.find((b) => b.action_fx?.type === 'draw_circle');
  const drawCircleTrig = drawCircleBeat
    ? (drawCircleBeat.action_fx?.trigger_sec ?? drawCircleBeat.start_sec + 0.35)
    : 0;
  const calendarCircleProg = drawCircleBeat
    ? currentSec >= drawCircleTrig
      ? Math.min(1, (currentSec - drawCircleTrig) / 0.55)
      : 0
    : 1;

  const renderVisualContent = (el: BeatElement, sizeStyle: React.CSSProperties) => {
    if (el.widget === 'calendar_dec_2026' || el.asset_id === 'kalender_dinding_kertas') {
      return (
        <CalendarDec2026SVG
          circleProg={calendarCircleProg}
          highlightDay={drawCircleBeat?.action_fx?.highlight_day ?? actionFx?.highlight_day ?? 25}
        />
      );
    }
    if (el.assetPublicPath) {
      return <Img src={resolveMediaSrc(el.assetPublicPath)} style={sizeStyle} />;
    }
    return null;
  };

  const renderElement = (el: BeatElement, idx: number, totalCount: number) => {
    const beatStartSec = activeBeat?.start_sec ?? 0;
    const appearOffsetFrames =
      el.appear_at_sec != null
        ? Math.max(0, Math.round((el.appear_at_sec - beatStartSec) * fps))
        : idx * 4;
    if (beatFrame < appearOffsetFrames) {
      return null;
    }
    const elSpring = spring({
      frame: Math.max(0, beatFrame - appearOffsetFrames),
      fps,
      config: { damping: 16, stiffness: 180 },
    });
    const anim = el.enter_anim ?? 'drop_spring';
    const singleBoost = totalCount === 1 ? 1.24 : 1.0;
    let dx = 0;
    let dy = 0;
    let sc = (el.scale ?? 1.0) * singleBoost;

    if (anim === 'drop_spring') {
      dy = interpolate(elSpring, [0, 1], [-75, 0]);
    } else if (anim === 'slide_in_left') {
      dx = interpolate(elSpring, [0, 1], [-240, 0]);
    } else if (anim === 'slide_in_right') {
      dx = interpolate(elSpring, [0, 1], [240, 0]);
    } else if (anim === 'pop_bounce') {
      sc *= interpolate(elSpring, [0, 1], [0.45, 1.0]);
    } else if (anim === 'drive_bounce') {
      dx = Math.sin(beatFrame * 0.25) * 10;
      dy = Math.abs(Math.sin(beatFrame * 0.5)) * -6;
    } else {
      sc *= interpolate(beatProg, [0, 1], [1.0, 1.03]);
    }

    const left = isVertical
      ? totalCount === 1
        ? width * 0.5 + dx
        : width * 0.5 + (el.x - 960) * 0.42 + dx
      : el.x + dx;
    const top = isVertical
      ? totalCount === 1
        ? height * 0.52 + dy
        : height * 0.50 + (idx - (totalCount - 1) / 2) * 240 + dy
      : el.y + dy;

    const pedestalSize = totalCount === 1 ? (isVertical ? 380 : 420) : isVertical ? 260 : 350;

    return (
      <div
        key={`${el.asset_id ?? idx}-${idx}`}
        style={{
          position: 'absolute',
          left,
          top,
          transform: `translate(-50%, -50%) scale(${sc})`,
          opacity: elSpring,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
        }}
      >
        <div
          style={{
            position: 'relative',
            width: pedestalSize,
            height: pedestalSize,
            borderRadius: totalCount === 1 ? '50%' : 32,
            backgroundColor: palette.cardBg,
            border: `2.5px solid ${palette.cardBorder}`,
            boxShadow: palette.isDark
              ? '0 22px 44px rgba(0,0,0,0.45)'
              : '0 20px 40px rgba(72, 44, 22, 0.14)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
          }}
        >
          {renderVisualContent(el, {
            width: '86%',
            height: '86%',
            objectFit: 'contain',
            filter: 'drop-shadow(0px 12px 18px rgba(20,14,10,0.22))',
          })}
        </div>
        {el.callout && (
          <div
            style={{
              marginTop: 14,
              padding: '7px 18px',
              backgroundColor: palette.cardBg,
              border: `2px solid ${palette.accent}`,
              borderRadius: 999,
              fontSize: 22,
              fontWeight: 700,
              color: palette.text,
              textAlign: 'center',
              whiteSpace: 'nowrap',
              boxShadow: '0 6px 16px rgba(0,0,0,0.12)',
            }}
          >
            {el.callout}
          </div>
        )}
      </div>
    );
  };

  const renderEditorialCard = () => {
    if (!activeBeat || activeBeat.layout !== 'editorial_card') return null;
    const el = activeBeat.elements?.[0];
    const points =
      activeBeat.card_points && activeBeat.card_points.length > 0
        ? activeBeat.card_points
        : activeBeat.note
          ? [activeBeat.note]
          : [];
    const flipAssetRight = activeBeatIndex % 2 === 1;

    return (
      <div
        style={{
          position: 'absolute',
          top: isVertical ? 300 : 230,
          left: isVertical ? 56 : 96,
          right: isVertical ? 56 : 96,
          bottom: isVertical ? 230 : 155,
          display: 'flex',
          flexDirection: isVertical ? 'column' : flipAssetRight ? 'row-reverse' : 'row',
          alignItems: 'center',
          gap: isVertical ? 24 : 44,
          opacity: enterSpring,
          transform: `translateY(${interpolate(enterSpring, [0, 1], [18, 0])}px)`,
        }}
      >
        {/* Left/Right Illustrated Showcase Pedestal */}
        <div
          style={{
            flex: isVertical ? '0 0 auto' : '0 0 43%',
            height: isVertical ? 380 : '100%',
            width: isVertical ? '100%' : undefined,
            backgroundColor: palette.cardBg,
            border: `2.5px solid ${palette.cardBorder}`,
            borderRadius: 30,
            boxShadow: palette.isDark
              ? '0 24px 48px rgba(0,0,0,0.45)'
              : '0 20px 44px rgba(72,44,22,0.14)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 28,
            position: 'relative',
          }}
        >
          <div
            style={{
              position: 'absolute',
              width: isVertical ? 260 : 340,
              height: isVertical ? 260 : 340,
              borderRadius: '50%',
              background: `radial-gradient(circle, ${palette.accentSoft} 0%, transparent 72%)`,
              transform: `scale(${interpolate(beatProg, [0, 1], [0.95, 1.05])})`,
            }}
          />
          {el &&
            renderVisualContent(el, {
              width: isVertical ? 260 : 330,
              height: isVertical ? 260 : 330,
              objectFit: 'contain',
              position: 'relative',
              filter: 'drop-shadow(0px 14px 20px rgba(20,14,10,0.24))',
            })}
          {(el?.callout || activeBeat.sub_label) && (
            <div
              style={{
                marginTop: 12,
                padding: '6px 18px',
                borderRadius: 999,
                backgroundColor: palette.accent,
                color: palette.isDark ? '#1a130e' : '#fff9f0',
                fontSize: 21,
                fontWeight: 800,
              }}
            >
              {el?.callout || activeBeat.sub_label}
            </div>
          )}
        </div>

        {/* Editorial Fact / Story Points Card */}
        <div
          style={{
            flex: 1,
            width: isVertical ? '100%' : undefined,
            minHeight: isVertical ? undefined : 420,
            backgroundColor: palette.cardBg,
            border: `2.5px solid ${palette.cardBorder}`,
            borderRadius: 30,
            padding: isVertical ? 30 : 46,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 22,
            boxShadow: '0 14px 32px rgba(20, 14, 10, 0.10)',
          }}
        >
          {activeBeat.sub_label && (
            <div
              style={{
                fontSize: 21,
                fontWeight: 800,
                letterSpacing: 1.2,
                textTransform: 'uppercase',
                color: palette.accent,
              }}
            >
              {activeBeat.sub_label}
            </div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {points.map((pt, pi) => {
              const pSpring = spring({
                frame: Math.max(0, beatFrame - pi * 10),
                fps,
                config: { damping: 18, stiffness: 170 },
              });
              return (
                <div
                  key={pi}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 16,
                    opacity: pSpring,
                    transform: `translateX(${interpolate(pSpring, [0, 1], [18, 0])}px)`,
                  }}
                >
                  <span
                    style={{
                      flexShrink: 0,
                      width: 38,
                      height: 38,
                      borderRadius: '50%',
                      backgroundColor: palette.accentSoft,
                      border: `2px solid ${palette.accent}`,
                      color: palette.accent,
                      fontWeight: 900,
                      fontSize: 20,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginTop: 2,
                    }}
                  >
                    {pi + 1}
                  </span>
                  <span
                    style={{
                      fontSize: isVertical ? 28 : 34,
                      fontWeight: 600,
                      lineHeight: 1.32,
                      color: palette.text,
                    }}
                  >
                    {pt}
                  </span>
                </div>
              );
            })}
          </div>
          {activeBeat.note && points[0] !== activeBeat.note && (
            <div
              style={{
                marginTop: 8,
                padding: '12px 18px',
                borderRadius: 16,
                backgroundColor: palette.accentSoft,
                color: palette.muted,
                fontSize: isVertical ? 22 : 24,
                fontWeight: 600,
                lineHeight: 1.35,
              }}
            >
              {activeBeat.note}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <AbsoluteFill style={{ backgroundColor: palette.bgBase, fontFamily: 'sans-serif', overflow: 'hidden' }}>
      {isStudioCutback ? (
        <StudioCutbackLayer
          studioBg="studio-saung-flat.jpg"
          activeSegment={activeSegment}
          frame={frame}
          fps={fps}
          currentSec={currentSec}
          isVertical={isVertical}
        />
      ) : (
        <BackgroundAtmosphere
          palette={palette}
          frame={frame}
          beatProg={beatProg}
          width={width}
          height={height}
        />
      )}

      {sfxInPublicPath && (
        <Sequence from={0} durationInFrames={Math.round(1.5 * fps)}>
          <Audio src={resolveMediaSrc(sfxInPublicPath)} volume={0.251} />
        </Sequence>
      )}

      {beats.map((b, idx) =>
        b.sfxPublicPath ? (
          <Sequence
            key={`sfx-${b.beat_id ?? idx}`}
            from={Math.max(0, Math.round(b.start_sec * fps))}
            durationInFrames={Math.round(1.2 * fps)}
          >
            <Audio src={resolveMediaSrc(b.sfxPublicPath)} volume={0.251} />
          </Sequence>
        ) : null
      )}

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
          .map((seg) => (
            <Sequence
              key={seg.line_id}
              from={Math.max(0, Math.round(seg.startSec * fps))}
              durationInFrames={
                isSharedSceneAudio
                  ? sharedDurFrames
                  : Math.max(1, Math.round((seg.endSec - seg.startSec) * fps))
              }
            >
              <Audio
                src={resolveMediaSrc(seg.audioPublicPath)}
                startFrom={Math.max(0, Math.round((seg.audioOffsetSec ?? 0) * fps))}
              />
            </Sequence>
          ));
      })()}

      {/* Top thin beat progress rail */}
      {!isStudioCutback && beats.length > 1 && (
        <div
          style={{
            position: 'absolute',
            top: 28,
            left: isVertical ? 48 : 96,
            right: showPipSpeaker ? 250 : isVertical ? 48 : 96,
            display: 'flex',
            gap: 6,
            zIndex: 4,
          }}
        >
          {beats.map((b, bi) => {
            const done = bi < activeBeatIndex;
            const current = bi === activeBeatIndex;
            return (
              <div
                key={b.beat_id ?? bi}
                style={{
                  flex: 1,
                  height: 4,
                  borderRadius: 999,
                  backgroundColor: palette.isDark
                    ? 'rgba(255,255,255,0.14)'
                    : 'rgba(60,40,20,0.12)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: done ? '100%' : current ? `${Math.round(beatProg * 100)}%` : '0%',
                    backgroundColor: palette.accent,
                  }}
                />
              </div>
            );
          })}
        </div>
      )}

      {/* Headline */}
      {!isStudioCutback && activeBeat && (
        <div
          style={{
            position: 'absolute',
            top: 48,
            left: isVertical ? 48 : 96,
            right: showPipSpeaker ? 250 : isVertical ? 48 : 96,
            opacity: enterSpring,
            transform: `translateY(${interpolate(enterSpring, [0, 1], [-20, 0])}px)`,
          }}
        >
          <div
            style={{
              display: 'inline-block',
              backgroundColor: palette.accent,
              color: palette.isDark ? '#1b1410' : '#fff8ef',
              padding: '7px 18px',
              borderRadius: 999,
              fontSize: 20,
              fontWeight: 800,
              marginBottom: 10,
            }}
          >
            {activeBeat.kicker ?? activeBeat.sub_label ?? 'CERITA DARI ABAH'}
          </div>
          <h1
            style={{
              margin: 0,
              fontSize: isVertical ? 42 : 48,
              fontWeight: 800,
              lineHeight: 1.15,
              color: palette.text,
            }}
          >
            {activeBeat.headline ?? visual_props.headline ?? ''}
          </h1>
        </div>
      )}

      {/* Rich Editorial Card layout OR Element Stage */}
      {!isStudioCutback && activeBeat?.layout === 'editorial_card' && renderEditorialCard()}

      {!isStudioCutback &&
        activeBeat?.layout !== 'editorial_card' &&
        activeBeat?.layout !== 'split_contrast' &&
        activeBeat?.elements?.map((el, idx, arr) => renderElement(el, idx, arr.length))}

      {/* Note ribbon on single center_callout if note is present */}
      {!isStudioCutback &&
        activeBeat?.layout !== 'editorial_card' &&
        activeBeat?.layout !== 'split_contrast' &&
        activeBeat?.note && (
          <div
            style={{
              position: 'absolute',
              bottom: isVertical ? 240 : 148,
              left: '50%',
              transform: 'translateX(-50%)',
              maxWidth: isVertical ? '86%' : 980,
              padding: '10px 26px',
              borderRadius: 999,
              backgroundColor: palette.cardBg,
              border: `2px solid ${palette.cardBorder}`,
              color: palette.text,
              fontSize: isVertical ? 24 : 26,
              fontWeight: 700,
              textAlign: 'center',
              boxShadow: '0 8px 20px rgba(0,0,0,0.10)',
            }}
          >
            {activeBeat.note}
          </div>
        )}

      {/* Split contrast (Dulu vs Sekarang) */}
      {!isStudioCutback && activeBeat?.layout === 'split_contrast' && (
        <div
          style={{
            position: 'absolute',
            top: isVertical ? 300 : 230,
            left: isVertical ? 56 : 96,
            right: isVertical ? 56 : 96,
            bottom: isVertical ? 220 : 155,
            display: 'flex',
            flexDirection: isVertical ? 'column' : 'row',
            gap: isVertical ? 24 : 52,
            alignItems: 'stretch',
          }}
        >
          {[activeBeat.contrast_left, activeBeat.contrast_right].map((col, ci) =>
            col ? (
              <div
                key={ci}
                style={{
                  flex: 1,
                  backgroundColor: palette.cardBg,
                  border: `3px solid ${ci === 0 ? '#356659' : '#b55233'}`,
                  borderRadius: 28,
                  padding: isVertical ? 24 : 36,
                  opacity: enterSpring,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  boxShadow: '0 16px 36px rgba(20, 14, 10, 0.14)',
                }}
              >
                <div style={{ fontSize: 32, fontWeight: 800, color: palette.text, marginBottom: 16 }}>
                  {col.title}
                </div>
                {col.assetPublicPath && (
                  <Img
                    src={resolveMediaSrc(col.assetPublicPath)}
                    style={{
                      width: isVertical ? 170 : 220,
                      height: isVertical ? 170 : 220,
                      objectFit: 'contain',
                      marginBottom: 14,
                    }}
                  />
                )}
                {(col.items ?? []).map((it, ii) => (
                  <div
                    key={ii}
                    style={{
                      fontSize: isVertical ? 23 : 26,
                      fontWeight: 600,
                      color: palette.muted,
                      marginBottom: 10,
                    }}
                  >
                    • {it}
                  </div>
                ))}
              </div>
            ) : null
          )}
        </div>
      )}

      {/* Action FX Overlay (draw_circle / cross_out / signal_cut / rain_drops / coin_drop) */}
      {!isStudioCutback && (
        <ActionFxOverlay
          fx={actionFx}
          fxProg={fxProg}
          hasCalendarWidget={hasCalendarWidget}
          palette={palette}
          isVertical={isVertical}
          width={width}
          height={height}
        />
      )}

      {/* Mini Host Cam PiP in upper-right when enabled */}
      {showPipSpeaker && (
        <MiniHostPip
          activeSegment={activeSegment}
          frame={frame}
          fps={fps}
          currentSec={currentSec}
          palette={palette}
          isVertical={isVertical}
        />
      )}

      {/* Anti-spoiler stamp badge */}
      {!isStudioCutback &&
        activeBeat?.stamp_badge &&
        currentSec >= activeBeat.stamp_badge.appear_at_sec && (
          <div
            style={{
              position: 'absolute',
              top: showPipSpeaker ? 252 : 210,
              right: 110,
              padding: '16px 28px',
              border: '5px solid #b55233',
              borderRadius: 18,
              backgroundColor: '#fff6e8',
              color: '#b55233',
              fontSize: 34,
              fontWeight: 900,
              transform: 'rotate(-6deg)',
              boxShadow: '0 10px 26px rgba(0,0,0,0.2)',
              zIndex: 6,
            }}
          >
            {activeBeat.stamp_badge.text}
          </div>
        )}

      {/* Subtitle (short anti-spoiler phrase synced to word timings) */}
      {(() => {
        const subText = getActiveSubtitleText(activeSegment, currentSec);
        if (!subText) return null;
        return (
          <div
            style={{
              position: 'absolute',
              bottom: isVertical ? 140 : 42,
              left: '50%',
              transform: 'translateX(-50%)',
              maxWidth: isVertical ? '88%' : 1320,
              backgroundColor: 'rgba(18, 12, 9, 0.86)',
              border: '1px solid rgba(246, 213, 159, 0.25)',
              borderRadius: 16,
              padding: '14px 26px',
              color: '#faf4ea',
              fontSize: isVertical ? 34 : 28,
              textAlign: 'center',
              zIndex: 8,
            }}
          >
            {subText}
          </div>
        );
      })()}
    </AbsoluteFill>
  );
};
