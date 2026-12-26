import React from 'react';
import { AbsoluteFill, Audio, Img, Sequence, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { BackgroundAtmosphere } from '../components/motion/BackgroundAtmosphere';
import { ActionFxOverlay } from '../components/motion/ActionFxOverlay';
import { BeatTransitionLayer } from '../components/motion/BeatTransitionLayer';
import { MiniHostPip } from '../components/motion/MiniHostPip';
import {
  popSpring,
  snappySpring,
  STAGGER_STEP_FRAMES,
} from '../components/motion/motionPrimitives';
import { PivotAssembly } from '../components/motion/PivotAssembly';
import { StudioCutbackLayer } from '../components/motion/StudioCutbackLayer';
import { Object3D } from '../components/three/Object3D';
import { CalendarDec2026SVG } from '../components/widgets/CalendarDec2026SVG';
import { CauseEffectFlow } from '../components/widgets/CauseEffectFlow';
import { HighlighterHeadline } from '../components/widgets/HighlighterHeadline';
import { LeaderCalloutDiagram } from '../components/widgets/LeaderCalloutDiagram';
import { MapRouteWidget } from '../components/widgets/MapRouteWidget';
import { PaperCutoutFrame } from '../components/widgets/PaperCutoutFrame';
import { QuoteHighlightCard } from '../components/widgets/QuoteHighlightCard';
import { TimelineTrackWidget } from '../components/widgets/TimelineTrackWidget';
import { effectiveBeatLayout } from '../beatMode';
import { resolveMediaSrc } from '../media';
import { getActiveSubtitleText } from '../subtitles';
import {
  buildSubtitleBoxStyle,
  DESIGN_COLORS,
  DESIGN_RADII,
  FONT_STACK,
  resolveDesignTheme,
  SAFE_AREA,
  type ThemePalette,
} from '../theme';
import type { BeatElement, SceneRenderProps, VisualBeat } from '../types';

/** Posisi & gerak bingkai untuk satu benda 3D di tengah kanvas. */
const OBJECT_3D_ELEMENT: BeatElement = {
  x: 960,
  y: 560,
  enter_anim: 'pop_bounce',
  secondary_motion: 'bob',
};

export const VisualBeatsScene: React.FC<SceneRenderProps> = ({
  beats: sceneBeats,
  visual_props,
  bg_theme,
  durationSec,
  sfxInPublicPath,
  segments,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const isVertical = width < height;
  const currentSec = frame / fps;

  const beats: VisualBeat[] = (
    sceneBeats && sceneBeats.length > 0
      ? sceneBeats
      : visual_props?.beats ?? []
  ).map((b) => ({ ...b, layout: effectiveBeatLayout(b) }));

  const activeBeatIndex = Math.max(
    0,
    beats.findIndex((b) => currentSec >= b.start_sec && currentSec < b.end_sec)
  );
  const activeBeat =
    beats[activeBeatIndex] ?? beats[beats.length - 1] ?? undefined;
  const prevBeat =
    activeBeatIndex > 0 ? beats[activeBeatIndex - 1] : undefined;

  const activeSegment = segments.find(
    (s) => currentSec >= s.startSec && currentSec <= s.endSec
  );

  const activePalette = resolveDesignTheme(activeBeat?.theme, bg_theme);
  const beatStartFrame = Math.round((activeBeat?.start_sec ?? 0) * fps);
  const beatFrame = Math.max(0, frame - beatStartFrame);
  const beatDurSec = Math.max(
    0.5,
    (activeBeat?.end_sec ?? 4) - (activeBeat?.start_sec ?? 0)
  );
  const beatProg = Math.min(1, beatFrame / (beatDurSec * fps));
  const showPipSpeaker =
    activeBeat?.layout !== 'studio_cutback' && Boolean(activeBeat?.pip_speaker);

  const drawCircleBeat = beats.find((b) => b.action_fx?.type === 'draw_circle');
  const drawCircleTrig = drawCircleBeat
    ? (drawCircleBeat.action_fx?.trigger_sec ?? drawCircleBeat.start_sec + 0.3)
    : 0;
  const calendarCircleProg = drawCircleBeat
    ? Math.max(0, Math.min(1, (currentSec - drawCircleTrig) / 0.55))
    : 0;

  const renderVisualContent = (
    el: BeatElement,
    sizeStyle: React.CSSProperties,
    highlightDay?: number
  ) => {
    if (el.widget === 'calendar_dec_2026' || el.asset_id === 'kalender_dinding_kertas') {
      return (
        <CalendarDec2026SVG
          circleProg={calendarCircleProg}
          highlightDay={highlightDay ?? 25}
        />
      );
    }
    if (el.assetPublicPath) {
      return <Img src={resolveMediaSrc(el.assetPublicPath)} style={sizeStyle} />;
    }
    return null;
  };

  const renderElement = (
    beat: VisualBeat,
    el: BeatElement,
    idx: number,
    totalCount: number,
    localBeatFrame: number,
    localBeatProg: number,
    palette: ThemePalette
  ) => {
    const beatStartSec = beat.start_sec ?? 0;
    const appearOffsetFrames =
      typeof el.appear_at_sec === 'number'
        ? Math.max(0, Math.round((el.appear_at_sec - beatStartSec) * fps))
        : idx * STAGGER_STEP_FRAMES;

    const elSpring = snappySpring(localBeatFrame, fps, appearOffsetFrames);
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
      sc *= interpolate(popSpring(localBeatFrame, fps, appearOffsetFrames), [0, 1], [0.45, 1.0]);
    } else {
      sc *= interpolate(localBeatProg, [0, 1], [1.0, 1.03]);
    }

    const left = isVertical
      ? totalCount === 1
        ? width * 0.5 + dx
        : width * 0.5 + (el.x - 960) * 0.42 + dx
      : el.x + dx;
    const top = isVertical
      ? totalCount === 1
        ? height * 0.52 + dy
        : height * 0.5 + (idx - (totalCount - 1) / 2) * 460 + dy
      : el.y + dy;

    const pedestalSize = totalCount === 1 ? (isVertical ? 620 : 420) : isVertical ? 380 : 350;
    const frameStyle = el.frame_style ?? beat.frame_style ?? (beat.layout === 'vox_collage' ? 'cutout' : 'pedestal');
    const secMotion = el.secondary_motion ?? (anim === 'drive_bounce' ? 'drive_bounce' : 'tilt_idle');
    const tiltAngles = [-2.2, 2.0, -1.2, 1.6];

    const innerImg =
      beat.layout === 'object_3d' && beat.model_3d ? (
        <Object3D
          model={beat.model_3d}
          beatFrame={localBeatFrame}
          fps={fps}
          size={Math.round(pedestalSize * 0.88)}
        />
      ) : (
        renderVisualContent(
          el,
          {
            width: '86%',
            height: '86%',
            objectFit: 'contain',
            filter: 'drop-shadow(0px 12px 18px rgba(20,14,10,0.22))',
          },
          beat.action_fx?.highlight_day
        )
      );

    const wrappedVisual =
      frameStyle === 'cutout' ? (
        <PaperCutoutFrame
          palette={palette}
          tiltDeg={tiltAngles[idx % tiltAngles.length]}
          width={pedestalSize}
          height={pedestalSize}
        >
          <PivotAssembly
            frame={frame}
            beatFrame={localBeatFrame}
            secondaryMotion={secMotion}
            pivot={el.pivot}
            lagFrames={idx * 3}
            showSparkle={idx === 0 && localBeatProg > 0.2}
            sparkleColor={palette.accent}
            style={{ width: '100%', height: '100%' }}
          >
            {innerImg}
          </PivotAssembly>
        </PaperCutoutFrame>
      ) : frameStyle === 'minimal' ? (
        <PivotAssembly
          frame={frame}
          beatFrame={localBeatFrame}
          secondaryMotion={secMotion}
          pivot={el.pivot}
          lagFrames={idx * 3}
          showSparkle={idx === 0 && localBeatProg > 0.2}
          sparkleColor={palette.accent}
          style={{ width: pedestalSize, height: pedestalSize }}
        >
          {innerImg}
        </PivotAssembly>
      ) : (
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
          <PivotAssembly
            frame={frame}
            beatFrame={localBeatFrame}
            secondaryMotion={secMotion}
            pivot={el.pivot}
            lagFrames={idx * 3}
            style={{ width: '100%', height: '100%' }}
          >
            {innerImg}
          </PivotAssembly>
        </div>
      );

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
        {wrappedVisual}
        {el.callout && (
          <div
            style={{
              marginTop: 14,
              padding: '7px 18px',
              backgroundColor: palette.cardBg,
              border: `2px solid ${palette.accent}`,
              borderRadius: 999,
              fontSize: isVertical ? 38 : 22,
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

  const renderEditorialCard = (
    beat: VisualBeat,
    beatIndex: number,
    localBeatFrame: number,
    localBeatProg: number,
    enterSpring: number,
    palette: ThemePalette
  ) => {
    const el = beat.elements?.[0];
    const points =
      beat.card_points && beat.card_points.length > 0
        ? beat.card_points
        : beat.note
          ? [beat.note]
          : [];
    const flipAssetRight = beatIndex % 2 === 1;
    const useCutout = (el?.frame_style ?? beat.frame_style) === 'cutout';

    return (
      <div
        style={{
          position: 'absolute',
          top: isVertical ? 310 : 230,
          left: isVertical ? 56 : 96,
          right: isVertical ? 56 : 96,
          bottom: isVertical ? 440 : 155,
          display: 'flex',
          flexDirection: isVertical ? 'column' : flipAssetRight ? 'row-reverse' : 'row',
          alignItems: 'center',
          gap: isVertical ? 24 : 44,
          opacity: enterSpring,
          transform: `translateY(${interpolate(enterSpring, [0, 1], [18, 0])}px)`,
        }}
      >
        <div
          style={{
            flex: isVertical ? '0 0 auto' : '0 0 43%',
            height: isVertical ? 600 : '100%',
            width: isVertical ? '100%' : undefined,
            backgroundColor: palette.cardBg,
            border: `2.5px solid ${palette.cardBorder}`,
            borderRadius: useCutout ? 18 : 30,
            transform: useCutout ? `rotate(${flipAssetRight ? 1.4 : -1.4}deg)` : undefined,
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
              transform: `scale(${interpolate(localBeatProg, [0, 1], [0.95, 1.05])})`,
            }}
          />
          {el && (
            <PivotAssembly
              frame={frame}
              beatFrame={localBeatFrame}
              secondaryMotion={el.secondary_motion ?? 'tilt_idle'}
              pivot={el.pivot}
              style={{ position: 'relative' }}
            >
              {renderVisualContent(
                el,
                {
                  width: isVertical ? 440 : 330,
                  height: isVertical ? 440 : 330,
                  objectFit: 'contain',
                  position: 'relative',
                  filter: 'drop-shadow(0px 14px 20px rgba(20,14,10,0.24))',
                },
                beat.action_fx?.highlight_day
              )}
            </PivotAssembly>
          )}
          {(el?.callout || beat.sub_label) && (
            <div
              style={{
                marginTop: 12,
                padding: '6px 18px',
                borderRadius: 999,
                backgroundColor: palette.accent,
                color: palette.isDark ? '#1a130e' : '#fff9f0',
                fontSize: isVertical ? 34 : 21,
                fontWeight: 800,
              }}
            >
              {el?.callout || beat.sub_label}
            </div>
          )}
        </div>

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
          {beat.sub_label && (
            <div
              style={{
                fontSize: isVertical ? 34 : 21,
                fontWeight: 800,
                letterSpacing: 1.2,
                textTransform: 'uppercase',
                color: palette.accent,
              }}
            >
              {beat.sub_label}
            </div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {points.map((pt, pi) => {
              const pSpring = snappySpring(localBeatFrame, fps, pi * 10);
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
                      width: isVertical ? 60 : 38,
                      height: isVertical ? 60 : 38,
                      borderRadius: '50%',
                      backgroundColor: palette.accentSoft,
                      border: `2px solid ${palette.accent}`,
                      color: palette.accent,
                      fontWeight: 900,
                      fontSize: isVertical ? 32 : 20,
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
                      fontSize: isVertical ? 46 : 34,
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
          {beat.note && points[0] !== beat.note && (
            <div
              style={{
                marginTop: 8,
                padding: '12px 18px',
                borderRadius: 16,
                backgroundColor: palette.accentSoft,
                color: palette.muted,
                fontSize: isVertical ? 36 : 24,
                fontWeight: 600,
                lineHeight: 1.35,
              }}
            >
              {beat.note}
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderBeatVisuals = (
    beat: VisualBeat,
    beatIndex: number,
    localBeatFrame: number
  ) => {
    const palette = resolveDesignTheme(beat.theme, bg_theme);
    const bDurSec = Math.max(0.5, (beat.end_sec ?? 4) - (beat.start_sec ?? 0));
    const localBeatProg = Math.min(1, localBeatFrame / (bDurSec * fps));
    const enterSpring = snappySpring(localBeatFrame, fps, 0);
    const isCutback = beat.layout === 'studio_cutback';
    const actionFx = beat.action_fx;
    const fxTrigSec = actionFx ? (actionFx.trigger_sec ?? beat.start_sec + 0.35) : 0;
    const fxProg = actionFx
      ? Math.max(0, Math.min(1, (currentSec - fxTrigSec) / 0.55))
      : 0;
    const hasCal = Boolean(
      beat.elements?.some(
        (el) => el.widget === 'calendar_dec_2026' || el.asset_id === 'kalender_dinding_kertas'
      )
    );

    if (isCutback) {
      return (
        <StudioCutbackLayer
          activeSegment={activeSegment}
          segments={segments}
          frame={frame}
          fps={fps}
          currentSec={currentSec}
          isVertical={isVertical}
        />
      );
    }

    const layout = beat.layout || 'center_callout';
    const headlineText = beat.headline ?? visual_props.headline ?? '';
    const highlightTarget = beat.highlight_word ?? beat.keyword ?? beat.sync_keyword;
    const highlightAtSec = beat.highlight_at_sec ?? beat.start_sec + 0.35;

    return (
      <div style={{ position: 'absolute', inset: 0 }}>
        <BackgroundAtmosphere
          palette={palette}
          frame={frame}
          beatProg={localBeatProg}
          width={width}
          height={height}
        />

        <HighlighterHeadline
          kicker={beat.kicker ?? beat.sub_label ?? 'POVCAST MOTION'}
          headline={headlineText}
          highlightWord={highlightTarget}
          currentSec={currentSec}
          highlightAtSec={highlightAtSec}
          palette={palette}
          isVertical={isVertical}
          style={{
            position: 'absolute',
            top: isVertical ? 54 : SAFE_AREA.marginY + 6,
            left: isVertical ? 48 : SAFE_AREA.marginX,
            right: showPipSpeaker
              ? isVertical
                ? 204
                : 260
              : isVertical
                ? 48
                : SAFE_AREA.marginX,
            opacity: enterSpring,
            transform: `translateY(${interpolate(enterSpring, [0, 1], [-20, 0])}px)`,
          }}
        />

        {layout === 'editorial_card' &&
          renderEditorialCard(
            beat,
            beatIndex,
            localBeatFrame,
            localBeatProg,
            enterSpring,
            palette
          )}

        {layout === 'blueprint_callout' && (
          <LeaderCalloutDiagram
            callouts={beat.callouts ?? []}
            beatFrame={localBeatFrame}
            beatStartSec={beat.start_sec ?? 0}
            currentSec={currentSec}
            fps={fps}
            palette={palette}
            isVertical={isVertical}
            width={width}
            height={height}
            centerContent={
              beat.elements?.[0] ? (
                <PivotAssembly
                  frame={frame}
                  beatFrame={localBeatFrame}
                  secondaryMotion={beat.elements[0].secondary_motion ?? 'tilt_idle'}
                  pivot={beat.elements[0].pivot}
                  showSparkle
                  sparkleColor={palette.accent}
                  style={{ width: '100%', height: '100%' }}
                >
                  {renderVisualContent(
                    beat.elements[0],
                    {
                      width: '90%',
                      height: '90%',
                      objectFit: 'contain',
                      filter: 'drop-shadow(0px 14px 20px rgba(20,14,10,0.22))',
                    },
                    beat.action_fx?.highlight_day
                  )}
                </PivotAssembly>
              ) : null
            }
          />
        )}

        {(layout === 'diagram_flow' || layout === 'process_flow') && (
          <CauseEffectFlow
            nodes={beat.flow_nodes}
            legacyPoints={beat.points}
            beatFrame={localBeatFrame}
            beatStartSec={beat.start_sec ?? 0}
            fps={fps}
            palette={palette}
            isVertical={isVertical}
          />
        )}

        {layout === 'map_route' && (
          <MapRouteWidget
            stops={beat.route_stops ?? []}
            beatFrame={localBeatFrame}
            beatProg={localBeatProg}
            fps={fps}
            palette={palette}
            isVertical={isVertical}
          />
        )}

        {layout === 'timeline_track' && (
          <TimelineTrackWidget
            milestones={beat.milestones ?? []}
            beatFrame={localBeatFrame}
            beatProg={localBeatProg}
            fps={fps}
            palette={palette}
            isVertical={isVertical}
          />
        )}

        {layout === 'quote_highlight' && (
          <QuoteHighlightCard
            quote={beat.note || beat.card_points?.[0] || headlineText}
            attribution={beat.sub_label}
            highlightWord={highlightTarget}
            beatFrame={localBeatFrame}
            fps={fps}
            palette={palette}
            isVertical={isVertical}
          />
        )}

        {layout === 'data_comparison' && (beat.bars?.length ?? 0) > 0 && (
          <div
            style={{
              position: 'absolute',
              top: isVertical ? 310 : 260,
              left: isVertical ? 56 : 120,
              right: isVertical ? 56 : 120,
              bottom: isVertical ? 440 : 170,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              gap: 28,
            }}
          >
            {(beat.bars ?? []).map((bar, bi) => {
              const bSpring = snappySpring(localBeatFrame, fps, bi * 6);
              const pct = Math.max(0, Math.min(100, Number(bar.pct) || 0));
              return (
                <div key={bi} style={{ opacity: bSpring }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: isVertical ? 40 : 28,
                      fontWeight: 800,
                      color: palette.text,
                      marginBottom: 10,
                    }}
                  >
                    <span>{bar.label}</span>
                    <span style={{ color: bar.color || palette.accent }}>{pct}%</span>
                  </div>
                  <div
                    style={{
                      height: 36,
                      borderRadius: 999,
                      backgroundColor: palette.cardBg,
                      border: `2px solid ${palette.cardBorder}`,
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        height: '100%',
                        width: `${(pct * bSpring).toFixed(2)}%`,
                        backgroundColor: bar.color || palette.accent,
                        borderRadius: 999,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {layout === 'split_contrast' && (
          <div
            style={{
              position: 'absolute',
              top: isVertical ? 310 : 230,
              left: isVertical ? 56 : 96,
              right: isVertical ? 56 : 96,
              bottom: isVertical ? 440 : 155,
              display: 'flex',
              flexDirection: isVertical ? 'column' : 'row',
              gap: isVertical ? 24 : 52,
              alignItems: 'stretch',
            }}
          >
            {[beat.contrast_left, beat.contrast_right].map((col, ci) =>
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
                    alignItems: isVertical ? 'center' : undefined,
                    boxShadow: '0 16px 36px rgba(20, 14, 10, 0.14)',
                  }}
                >
                  <div style={{ fontSize: isVertical ? 52 : 32, fontWeight: 800, color: palette.text, marginBottom: 16 }}>
                    {col.title}
                  </div>
                  {col.assetPublicPath && (
                    <Img
                      src={resolveMediaSrc(col.assetPublicPath)}
                      style={{
                        width: isVertical ? 310 : 220,
                        height: isVertical ? 310 : 220,
                        objectFit: 'contain',
                        marginBottom: 14,
                      }}
                    />
                  )}
                  {(col.items ?? []).map((it, ii) => (
                    <div
                      key={ii}
                      style={{
                        fontSize: isVertical ? 38 : 26,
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

        {layout === 'object_3d' &&
          beat.model_3d &&
          renderElement(beat, OBJECT_3D_ELEMENT, 0, 1, localBeatFrame, localBeatProg, palette)}

        {![
          'object_3d',
          'editorial_card',
          'split_contrast',
          'blueprint_callout',
          'diagram_flow',
          'process_flow',
          'map_route',
          'timeline_track',
          'quote_highlight',
          'data_comparison',
        ].includes(layout) &&
          beat.elements?.map((el, idx, arr) =>
            renderElement(beat, el, idx, arr.length, localBeatFrame, localBeatProg, palette)
          )}

        {![
          'editorial_card',
          'split_contrast',
          'quote_highlight',
        ].includes(layout) &&
          beat.note && (
            <div
              style={{
                position: 'absolute',
                bottom: isVertical ? 440 : 148,
                left: '50%',
                transform: 'translateX(-50%)',
                maxWidth: isVertical ? '86%' : 980,
                padding: '10px 26px',
                borderRadius: 999,
                backgroundColor: palette.cardBg,
                border: `2px solid ${palette.cardBorder}`,
                color: palette.text,
                fontSize: isVertical ? 38 : 26,
                fontWeight: 700,
                textAlign: 'center',
                boxShadow: '0 8px 20px rgba(0,0,0,0.10)',
              }}
            >
              {beat.note}
            </div>
          )}

        <ActionFxOverlay
          fx={actionFx}
          fxProg={fxProg}
          hasCalendarWidget={hasCal}
          palette={palette}
          isVertical={isVertical}
          width={width}
          height={height}
        />

        {beat.stamp_badge && currentSec >= beat.stamp_badge.appear_at_sec && (
          <div
            style={{
              position: 'absolute',
              top: isVertical ? (showPipSpeaker ? 235 : 225) : showPipSpeaker ? 252 : 210,
              right: isVertical ? 48 : 110,
              padding: isVertical ? '10px 20px' : '16px 28px',
              border: `${isVertical ? 4 : 5}px solid ${DESIGN_COLORS.primary}`,
              borderRadius: DESIGN_RADII.md,
              backgroundColor: '#FFF6E8',
              color: DESIGN_COLORS.primary,
              fontSize: isVertical ? 44 : 36,
              fontWeight: 800,
              transform: 'rotate(-6deg)',
              boxShadow: '0 10px 26px rgba(0,0,0,0.2)',
              zIndex: 6,
            }}
          >
            {beat.stamp_badge.text}
          </div>
        )}
      </div>
    );
  };

  return (
    <AbsoluteFill
      style={{
        backgroundColor: activePalette.bgBase,
        fontFamily: FONT_STACK,
        overflow: 'hidden',
      }}
    >
      {/* Visual Beat Layer ONLY inside 9-frame overlap transition */}
      {activeBeat && (
        <BeatTransitionLayer
          activeBeat={activeBeat}
          activeBeatIndex={activeBeatIndex}
          prevBeat={prevBeat}
          prevBeatIndex={activeBeatIndex > 0 ? activeBeatIndex - 1 : undefined}
          beatFrame={beatFrame}
          fps={fps}
          width={width}
          height={height}
          renderBeat={renderBeatVisuals}
        />
      )}

      {/* Audio Sequences (NEVER duplicated inside BeatTransitionLayer) */}
      {sfxInPublicPath && (
        <Sequence from={0} durationInFrames={Math.round(1.6 * fps)}>
          <Audio src={resolveMediaSrc(sfxInPublicPath)} volume={0.16} />
        </Sequence>
      )}

      {beats.some((b) => Array.isArray(b.sfxEvents))
        ? beats.flatMap((b, bIdx) =>
            (b.sfxEvents || []).map((ev, eIdx) => (
              <Sequence
                key={`sfx-${b.beat_id ?? bIdx}-${ev.sfx_id}-${eIdx}`}
                from={Math.max(0, Math.round(Number(ev.at_sec || 0) * fps))}
                durationInFrames={Math.round(1.6 * fps)}
              >
                <Audio
                  src={resolveMediaSrc(ev.sfxPublicPath)}
                  volume={typeof ev.volume === 'number' ? ev.volume : 0.18}
                />
              </Sequence>
            ))
          )
        : beats.map((b, idx) =>
            b.sfxPublicPath ? (
              <Sequence
                key={`sfx-${b.beat_id ?? idx}`}
                from={Math.max(0, Math.round(b.start_sec * fps))}
                durationInFrames={Math.round(1.6 * fps)}
              >
                <Audio src={resolveMediaSrc(b.sfxPublicPath)} volume={0.18} />
              </Sequence>
            ) : null
          )}

      {(() => {
        const isSharedSceneAudio =
          segments.length > 1 &&
          segments.every((s, i) => (i === 0 ? s.playAudio !== false : s.playAudio === false));
        const sharedDurFrames = Math.max(
          1,
          Math.round(
            (durationSec || segments[segments.length - 1]?.endSec || durationInFrames / fps) * fps
          )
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

      {/* Top thin beat progress rail rendered ONCE */}
      {activeBeat?.layout !== 'studio_cutback' && beats.length > 1 && (
        <div
          style={{
            position: 'absolute',
            top: isVertical ? 36 : 42,
            left: isVertical ? 48 : SAFE_AREA.marginX,
            right: showPipSpeaker
              ? isVertical
                ? 204
                : 260
              : isVertical
                ? 48
                : SAFE_AREA.marginX,
            display: 'flex',
            gap: 6,
            zIndex: 7,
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
                  borderRadius: DESIGN_RADII.full,
                  backgroundColor: activePalette.isDark
                    ? 'rgba(255,255,255,0.14)'
                    : 'rgba(60,40,20,0.12)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: done ? '100%' : current ? `${Math.round(beatProg * 100)}%` : '0%',
                    backgroundColor: activePalette.accent,
                  }}
                />
              </div>
            );
          })}
        </div>
      )}

      {/* Mini Host Cam PiP rendered ONCE */}
      {showPipSpeaker && (
        <MiniHostPip
          activeSegment={activeSegment}
          frame={frame}
          fps={fps}
          currentSec={currentSec}
          palette={activePalette}
          isVertical={isVertical}
        />
      )}

      {/* Subtitle rendered ONCE */}
      {(() => {
        const subText = getActiveSubtitleText(activeSegment, currentSec);
        if (!subText) return null;
        return <div style={buildSubtitleBoxStyle(isVertical)}>{subText}</div>;
      })()}
    </AbsoluteFill>
  );
};
