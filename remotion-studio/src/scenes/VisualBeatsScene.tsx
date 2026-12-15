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
import type { BeatElement, SceneRenderProps, VisualBeat } from '../types';

export const VisualBeatsScene: React.FC<SceneRenderProps> = ({
  beats: sceneBeats,
  visual_props,
  bg_theme,
  segments,
  sfxInPublicPath,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isVertical = width < height;
  const currentSec = frame / fps;

  const beats: VisualBeat[] =
    sceneBeats && sceneBeats.length > 0
      ? sceneBeats
      : visual_props.beats ?? [];

  const activeBeat =
    beats.find((b) => currentSec >= b.start_sec && currentSec < b.end_sec) ??
    beats[beats.length - 1];

  const activeSegment = segments.find(
    (s) => currentSec >= s.startSec && currentSec <= s.endSec
  );

  const isDark =
    activeBeat?.theme === 'dark' ||
    activeBeat?.theme === 'dark_editorial' ||
    bg_theme === 'dark_editorial';

  const beatStartFrame = Math.round((activeBeat?.start_sec ?? 0) * fps);
  const beatFrame = Math.max(0, frame - beatStartFrame);
  const beatDurSec = Math.max(
    0.5,
    (activeBeat?.end_sec ?? 4) - (activeBeat?.start_sec ?? 0)
  );
  const beatProg = Math.min(1, beatFrame / (beatDurSec * fps));

  // Snappy spring (6-10 frames, no over-bouncing)
  const enterSpring = spring({
    frame: beatFrame,
    fps,
    config: { damping: 16, stiffness: 180 },
  });

  // Continuous micro-motion (1.00 -> 1.04) so no frame is dead
  const bgDriftScale = interpolate(beatProg, [0, 1], [1.0, 1.04]);

  const bgColor = isDark ? '#1c2320' : '#f5efe2';
  const textColor = isDark ? '#f7efe2' : '#261b14';
  const mutedColor = isDark ? '#cfd6d2' : '#4a382a';
  const accentColor = isDark ? '#d98643' : '#b55233';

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
    const singleBoost = totalCount === 1 ? 1.35 : 1.0;
    let dx = 0;
    let dy = 0;
    let sc = (el.scale ?? 1.0) * singleBoost;

    if (anim === 'drop_spring') {
      dy = interpolate(elSpring, [0, 1], [-85, 0]);
    } else if (anim === 'slide_in_left') {
      dx = interpolate(elSpring, [0, 1], [-260, 0]);
    } else if (anim === 'slide_in_right') {
      dx = interpolate(elSpring, [0, 1], [260, 0]);
    } else if (anim === 'pop_bounce') {
      sc *= interpolate(elSpring, [0, 1], [0.4, 1.0]);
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

    return (
      <div
        key={`${el.asset_id ?? idx}-${idx}`}
        style={{
          position: 'absolute',
          left,
          top,
          transform: `translate(-50%, -50%) scale(${sc})`,
          opacity: elSpring,
        }}
      >
        {el.assetPublicPath && (
          <Img
            src={resolveMediaSrc(el.assetPublicPath)}
            style={{
              width: 320,
              height: 320,
              objectFit: 'contain',
              filter: 'drop-shadow(0px 14px 20px rgba(20,14,10,0.28))',
            }}
          />
        )}
        {el.callout && (
          <div
            style={{
              marginTop: 8,
              padding: '6px 14px',
              backgroundColor: isDark ? 'rgba(24,30,28,0.9)' : '#fff9ee',
              border: `2px solid ${accentColor}`,
              borderRadius: 12,
              fontSize: 22,
              fontWeight: 700,
              color: textColor,
              textAlign: 'center',
              whiteSpace: 'nowrap',
            }}
          >
            {el.callout}
          </div>
        )}
      </div>
    );
  };

  return (
    <AbsoluteFill style={{ backgroundColor: bgColor, fontFamily: 'sans-serif', overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          transform: `scale(${bgDriftScale})`,
          background: isDark
            ? 'radial-gradient(circle at 35% 45%, #323f3a 0%, #1c2320 75%)'
            : 'radial-gradient(circle at 50% 45%, #faf4e8 0%, #ede2cd 90%)',
        }}
      />

      {sfxInPublicPath && (
        <Sequence from={0} durationInFrames={Math.round(1.5 * fps)}>
          <Audio src={resolveMediaSrc(sfxInPublicPath)} volume={0.251} />
        </Sequence>
      )}

      {beats.map((b, i) =>
        b.sfxPublicPath ? (
          <Sequence
            key={`sfx-${b.beat_id ?? i}`}
            from={Math.max(0, Math.round(b.start_sec * fps))}
            durationInFrames={Math.round(1.2 * fps)}
          >
            <Audio src={resolveMediaSrc(b.sfxPublicPath)} volume={0.251} />
          </Sequence>
        ) : null
      )}

      {segments
        .filter((seg) => seg.playAudio !== false && Boolean(seg.audioPublicPath))
        .map((seg) => (
          <Sequence
            key={seg.line_id}
            from={Math.max(0, Math.round(seg.startSec * fps))}
            durationInFrames={Math.max(1, Math.round((seg.endSec - seg.startSec) * fps))}
          >
            <Audio src={resolveMediaSrc(seg.audioPublicPath)} />
          </Sequence>
        ))}

      {/* Headline */}
      {activeBeat && (
        <div
          style={{
            position: 'absolute',
            top: 56,
            left: 100,
            right: 100,
            opacity: enterSpring,
            transform: `translateY(${interpolate(enterSpring, [0, 1], [-24, 0])}px)`,
          }}
        >
          <div
            style={{
              display: 'inline-block',
              backgroundColor: accentColor,
              color: isDark ? '#1b1410' : '#fff8ef',
              padding: '7px 18px',
              borderRadius: 999,
              fontSize: 20,
              fontWeight: 800,
              marginBottom: 10,
            }}
          >
            {activeBeat.kicker ?? activeBeat.sub_label ?? 'CERITA ABAH'}
          </div>
          <h1 style={{ margin: 0, fontSize: 52, fontWeight: 800, color: textColor }}>
            {activeBeat.headline ?? visual_props.headline ?? ''}
          </h1>
        </div>
      )}

      {/* Elements assembly */}
      {activeBeat?.elements?.map((el, idx, arr) => renderElement(el, idx, arr.length))}

      {/* Split contrast (no fake percentages) */}
      {activeBeat?.layout === 'split_contrast' && (
        <div
          style={{
            position: 'absolute',
            top: isVertical ? 320 : 250,
            left: isVertical ? 64 : 110,
            right: isVertical ? 64 : 110,
            bottom: isVertical ? 230 : 190,
            display: 'flex',
            flexDirection: isVertical ? 'column' : 'row',
            gap: isVertical ? 24 : 48,
          }}
        >
          {[activeBeat.contrast_left, activeBeat.contrast_right].map((col, ci) =>
            col ? (
              <div
                key={ci}
                style={{
                  flex: 1,
                  backgroundColor: isDark ? 'rgba(40,51,48,0.88)' : 'rgba(255,249,238,0.92)',
                  border: `3px solid ${ci === 0 ? '#356659' : '#b55233'}`,
                  borderRadius: 28,
                  padding: 36,
                  opacity: enterSpring,
                }}
              >
                <div style={{ fontSize: 34, fontWeight: 800, color: textColor, marginBottom: 20 }}>
                  {col.title}
                </div>
                {col.assetPublicPath && (
                  <Img
                    src={resolveMediaSrc(col.assetPublicPath)}
                    style={{ width: 220, height: 220, objectFit: 'contain', marginBottom: 16 }}
                  />
                )}
                {(col.items ?? []).map((it, ii) => (
                  <div key={ii} style={{ fontSize: 26, color: mutedColor, marginBottom: 10 }}>
                    • {it}
                  </div>
                ))}
              </div>
            ) : null
          )}
        </div>
      )}

      {/* Anti-spoiler stamp badge */}
      {activeBeat?.stamp_badge && currentSec >= activeBeat.stamp_badge.appear_at_sec && (
        <div
          style={{
            position: 'absolute',
            top: 230,
            right: 120,
            padding: '16px 28px',
            border: '5px solid #b55233',
            borderRadius: 18,
            backgroundColor: '#fff6e8',
            color: '#b55233',
            fontSize: 34,
            fontWeight: 900,
            transform: 'rotate(-6deg)',
            boxShadow: '0 10px 26px rgba(0,0,0,0.2)',
          }}
        >
          {activeBeat.stamp_badge.text}
        </div>
      )}

      {/* Subtitle */}
      {activeSegment && (
        <div
          style={{
            position: 'absolute',
            bottom: isVertical ? 140 : 42,
            left: '50%',
            transform: 'translateX(-50%)',
            maxWidth: isVertical ? '88%' : 1320,
            backgroundColor: 'rgba(18, 12, 9, 0.86)',
            borderRadius: 16,
            padding: '14px 26px',
            color: '#faf4ea',
            fontSize: isVertical ? 34 : 28,
            textAlign: 'center',
          }}
        >
          {activeSegment.text}
        </div>
      )}
    </AbsoluteFill>
  );
};
