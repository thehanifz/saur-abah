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
import { resolveMediaSrc } from '../media';
import type { SceneRenderProps } from '../types';

export const ScaleComparisonScene: React.FC<SceneRenderProps> = ({
  visual_props,
  segments,
  sfxInPublicPath,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentSec = frame / fps;

  const activeSegment = segments.find(
    (s) => currentSec >= s.startSec && currentSec <= s.endSec
  );

  const headerEnter = spring({
    frame,
    fps,
    config: { damping: 16, stiffness: 120 },
  });

  const assetFloat = Math.sin(frame / (fps * 0.8)) * 10;
  const assetScale = spring({
    frame: Math.max(0, frame - 6),
    fps,
    config: { damping: 14, stiffness: 110 },
  });

  const bars = visual_props.bars ?? [];
  const maxPct = Math.max(1, ...bars.map((b) => b.pct));

  return (
    <AbsoluteFill
      style={{
        backgroundColor: '#f5efe2',
        fontFamily: 'sans-serif',
        overflow: 'hidden',
      }}
    >
      {/* Subtle editorial grid background */}
      <svg
        viewBox="0 0 1920 1080"
        width="1920"
        height="1080"
        style={{ position: 'absolute', inset: 0, opacity: 0.25 }}
      >
        {Array.from({ length: 24 }).map((_, i) => (
          <line
            key={`v-${i}`}
            x1={i * 80}
            y1={0}
            x2={i * 80}
            y2={1080}
            stroke="#c9b89c"
            strokeWidth={1.5}
          />
        ))}
        {Array.from({ length: 14 }).map((_, i) => (
          <line
            key={`h-${i}`}
            x1={0}
            y1={i * 80}
            x2={1920}
            y2={i * 80}
            stroke="#c9b89c"
            strokeWidth={1.5}
          />
        ))}
      </svg>

      {/* Transition SFX */}
      {sfxInPublicPath && (
        <Sequence from={0} durationInFrames={Math.round(1.5 * fps)}>
          <Audio src={resolveMediaSrc(sfxInPublicPath)} volume={0.35} />
        </Sequence>
      )}

      {/* Dialogue Audio */}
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
              <Audio src={resolveMediaSrc(seg.audioPublicPath)} startFrom={Math.max(0, Math.round((seg.audioOffsetSec ?? 0) * fps))} />
            </Sequence>
          );
        })}

      {/* Headline */}
      <div
        style={{
          position: 'absolute',
          top: 72,
          left: 110,
          right: 110,
          transform: `translateY(${interpolate(headerEnter, [0, 1], [-40, 0])}px)`,
          opacity: headerEnter,
        }}
      >
        <div
          style={{
            display: 'inline-block',
            backgroundColor: '#b55233',
            color: '#fff8ef',
            fontSize: 22,
            fontWeight: 700,
            padding: '8px 18px',
            borderRadius: 999,
            letterSpacing: 1.2,
            marginBottom: 16,
          }}
        >
          PERBANDINGAN SKALA
        </div>
        <h1
          style={{
            margin: 0,
            fontSize: 64,
            fontWeight: 800,
            color: '#261b14',
            lineHeight: 1.15,
          }}
        >
          {visual_props.headline ?? 'Perbandingan Skala'}
        </h1>
      </div>

      {/* Main 2-column content */}
      <div
        style={{
          position: 'absolute',
          top: 280,
          left: 110,
          right: 110,
          bottom: 200,
          display: 'flex',
          gap: 72,
          alignItems: 'center',
        }}
      >
        {/* Left: 2D Cutout Illustration */}
        <div
          style={{
            flex: '0 0 540px',
            height: 520,
            backgroundColor: '#efe3cd',
            border: '3px solid #d5c1a0',
            borderRadius: 32,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 22px 50px rgba(45, 30, 18, 0.12)',
            transform: `scale(${assetScale}) translateY(${assetFloat}px)`,
          }}
        >
          {visual_props.assetPublicPath ? (
            <Img
              src={resolveMediaSrc(visual_props.assetPublicPath)}
              style={{ width: 410, height: 410, objectFit: 'contain' }}
            />
          ) : (
            <div style={{ color: '#6b5340', fontSize: 28, fontWeight: 700 }}>
              {visual_props.asset_id ?? 'Ilustrasi 2D'}
            </div>
          )}
        </div>

        {/* Right: Animated comparison bars */}
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            gap: 42,
          }}
        >
          {bars.map((bar, idx) => {
            const barDelay = 16 + idx * 18;
            const prog = spring({
              frame: Math.max(0, frame - barDelay),
              fps,
              config: { damping: 18, stiffness: 80 },
            });
            const normalizedPct = Math.max(4, (bar.pct / maxPct) * 100) * prog;
            const barColor = bar.color ?? (idx === 0 ? '#b55233' : '#356659');

            return (
              <div key={bar.label} style={{ opacity: Math.min(1, prog * 1.4) }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    marginBottom: 14,
                    fontSize: 34,
                    fontWeight: 700,
                    color: '#2c1f16',
                  }}
                >
                  <span>{bar.label}</span>
                  <span style={{ color: barColor }}>
                    {Math.round(bar.pct * prog)}%
                  </span>
                </div>
                <div
                  style={{
                    width: '100%',
                    height: 56,
                    backgroundColor: '#e4d5bc',
                    borderRadius: 16,
                    overflow: 'hidden',
                    border: '2px solid #cbb695',
                  }}
                >
                  <div
                    style={{
                      width: `${normalizedPct}%`,
                      height: '100%',
                      backgroundColor: barColor,
                      borderRadius: 14,
                    }}
                  />
                </div>
              </div>
            );
          })}

          {visual_props.highlight_note && (
            <div
              style={{
                marginTop: 8,
                padding: '20px 26px',
                backgroundColor: '#fff8ec',
                borderLeft: '8px solid #b55233',
                borderRadius: 12,
                fontSize: 28,
                fontWeight: 600,
                color: '#3f2e22',
              }}
            >
              {visual_props.highlight_note}
            </div>
          )}
        </div>
      </div>

      {/* Kinetic Caption */}
      {activeSegment && (
        <div
          style={{
            position: 'absolute',
            bottom: 44,
            left: '50%',
            transform: 'translateX(-50%)',
            maxWidth: 1420,
            backgroundColor: 'rgba(34, 24, 18, 0.9)',
            borderRadius: 16,
            padding: '16px 30px',
            color: '#fcf7ee',
            fontSize: 30,
            lineHeight: 1.35,
            textAlign: 'center',
          }}
        >
          {activeSegment.text}
        </div>
      )}
    </AbsoluteFill>
  );
};
