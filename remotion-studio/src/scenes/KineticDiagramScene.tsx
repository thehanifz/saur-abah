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

export const KineticDiagramScene: React.FC<SceneRenderProps> = ({
  visual_props,
  segments,
  durationSec,
  sfxInPublicPath,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentSec = frame / fps;

  const activeSegment = segments.find(
    (s) => currentSec >= s.startSec && currentSec <= s.endSec
  );

  const points = visual_props.points ?? [];
  const intervalSec = points.length > 0 ? Math.max(4, durationSec / points.length) : 6;
  const activePointIdx =
    points.length > 0
      ? Math.min(points.length - 1, Math.floor(currentSec / intervalSec))
      : -1;

  const titleEnter = spring({
    frame,
    fps,
    config: { damping: 16, stiffness: 120 },
  });

  const pulseScale = 1 + Math.sin(frame / (fps * 0.7)) * 0.025;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: '#1e2624',
        fontFamily: 'sans-serif',
        overflow: 'hidden',
      }}
    >
      {/* Subtle warm radial glow */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(circle at 28% 52%, rgba(217, 134, 67, 0.22), transparent 55%)',
        }}
      />

      {sfxInPublicPath && (
        <Sequence from={0} durationInFrames={Math.round(1.5 * fps)}>
          <Audio src={resolveMediaSrc(sfxInPublicPath)} volume={0.35} />
        </Sequence>
      )}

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
          top: 68,
          left: 110,
          right: 110,
          opacity: titleEnter,
          transform: `translateY(${interpolate(titleEnter, [0, 1], [-30, 0])}px)`,
        }}
      >
        <div
          style={{
            display: 'inline-block',
            backgroundColor: '#d98643',
            color: '#1b1410',
            fontSize: 22,
            fontWeight: 800,
            padding: '7px 18px',
            borderRadius: 999,
            letterSpacing: 1.2,
            marginBottom: 14,
          }}
        >
          DIAGRAM KONSEP
        </div>
        <h1
          style={{
            margin: 0,
            fontSize: 58,
            fontWeight: 800,
            color: '#f7efe2',
          }}
        >
          {visual_props.headline ?? 'Cara Kerja Konsep'}
        </h1>
      </div>

      {/* Main layout */}
      <div
        style={{
          position: 'absolute',
          top: 260,
          left: 110,
          right: 110,
          bottom: 190,
          display: 'flex',
          gap: 64,
          alignItems: 'center',
        }}
      >
        {/* Left cutout visual */}
        <div
          style={{
            flex: '0 0 500px',
            height: 500,
            borderRadius: 36,
            backgroundColor: '#283330',
            border: '2px solid rgba(246, 213, 159, 0.25)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transform: `scale(${pulseScale})`,
          }}
        >
          {visual_props.assetPublicPath ? (
            <Img
              src={resolveMediaSrc(visual_props.assetPublicPath)}
              style={{ width: 390, height: 390, objectFit: 'contain' }}
            />
          ) : (
            <div style={{ color: '#d8cbb7', fontSize: 28, fontWeight: 700 }}>
              {visual_props.asset_id ?? 'Diagram Visual'}
            </div>
          )}
        </div>

        {/* Right sequential callout cards (change focus every 5-8s) */}
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            gap: 26,
          }}
        >
          {points.map((pt, idx) => {
            const appearFrame = Math.round(idx * intervalSec * fps * 0.45);
            const cardProg = spring({
              frame: Math.max(0, frame - appearFrame),
              fps,
              config: { damping: 16, stiffness: 100 },
            });
            const isActive = idx === activePointIdx;

            return (
              <div
                key={pt.title}
                style={{
                  opacity: cardProg,
                  transform: `translateX(${interpolate(cardProg, [0, 1], [45, 0])}px) scale(${isActive ? 1.02 : 1})`,
                  backgroundColor: isActive ? '#31403b' : '#242e2b',
                  border: isActive
                    ? '2px solid #f0b36e'
                    : '2px solid rgba(255,255,255,0.08)',
                  borderRadius: 20,
                  padding: '24px 30px',
                }}
              >
                <div
                  style={{
                    fontSize: 30,
                    fontWeight: 800,
                    color: isActive ? '#f6c585' : '#e5dac8',
                    marginBottom: 8,
                  }}
                >
                  {idx + 1}. {pt.title}
                </div>
                <div
                  style={{
                    fontSize: 24,
                    color: '#cfd6d2',
                    lineHeight: 1.4,
                  }}
                >
                  {pt.detail}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Caption */}
      {activeSegment && (
        <div
          style={{
            position: 'absolute',
            bottom: 42,
            left: '50%',
            transform: 'translateX(-50%)',
            maxWidth: 1420,
            backgroundColor: 'rgba(13, 17, 16, 0.88)',
            border: '1px solid rgba(240, 179, 110, 0.28)',
            borderRadius: 16,
            padding: '16px 30px',
            color: '#faf4ea',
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
