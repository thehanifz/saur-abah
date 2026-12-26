import React from 'react';
import { Easing, interpolate } from 'remotion';
import type { ThemePalette } from '../../theme';
import type { TimelineMilestoneItem } from '../../types';
import { snappySpring, STAGGER_STEP_FRAMES } from '../motion/motionPrimitives';

interface TimelineTrackWidgetProps {
  milestones: TimelineMilestoneItem[];
  beatFrame: number;
  beatProg: number;
  fps: number;
  palette: ThemePalette;
  isVertical: boolean;
}

/**
 * Chronological timeline rail (horizontal on 16:9, vertical on 9:16)
 * with sequential node reveal and progress sweep.
 */
export const TimelineTrackWidget: React.FC<TimelineTrackWidgetProps> = ({
  milestones,
  beatFrame,
  beatProg,
  fps,
  palette,
  isVertical,
}) => {
  const items: TimelineMilestoneItem[] =
    milestones.length > 0
      ? milestones.slice(0, 4)
      : [
          { marker: 'Tahap 1', title: 'Awal Mula', detail: 'Titik awal cerita' },
          { marker: 'Tahap 2', title: 'Perkembangan', detail: 'Perubahan utama' },
          { marker: 'Tahap 3', title: 'Sekarang', detail: 'Kondisi hari ini', active: true },
        ];

  const railProg = interpolate(beatProg, [0.05, 0.72], [0, 1], {
    easing: Easing.out(Easing.cubic),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <div
      style={{
        position: 'absolute',
        top: isVertical ? 310 : 250,
        left: isVertical ? 56 : 96,
        right: isVertical ? 56 : 96,
        bottom: isVertical ? 440 : 165,
        display: 'flex',
        flexDirection: isVertical ? 'column' : 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: isVertical ? 18 : 26,
        padding: isVertical ? '16px 12px' : '24px 12px',
      }}
    >
      {/* Animated timeline rail */}
      <div
        style={{
          position: 'absolute',
          ...(isVertical
            ? {
                left: 42,
                top: 48,
                bottom: 48,
                width: 6,
              }
            : {
                left: 60,
                right: 60,
                top: '50%',
                height: 6,
                transform: 'translateY(-50%)',
              }),
          backgroundColor: palette.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(60,36,20,0.14)',
          borderRadius: 999,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: isVertical ? '100%' : `${Math.round(railProg * 100)}%`,
            height: isVertical ? `${Math.round(railProg * 100)}%` : '100%',
            backgroundColor: palette.accent,
          }}
        />
      </div>

      {items.map((m, idx) => {
        const cardSpring = snappySpring(beatFrame, fps, idx * (STAGGER_STEP_FRAMES + 2));
        const isHot = Boolean(m.active) || idx === items.length - 1;

        return (
          <div
            key={idx}
            style={{
              position: 'relative',
              zIndex: 2,
              flex: isVertical ? '0 0 auto' : 1,
              width: isVertical ? '100%' : undefined,
              paddingLeft: isVertical ? 70 : 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: isVertical ? 'flex-start' : 'center',
              justifyContent: 'center',
              opacity: cardSpring,
              transform: `translateY(${interpolate(cardSpring, [0, 1], [18, 0]).toFixed(1)}px)`,
            }}
          >
            {/* Milestone node dot */}
            <div
              style={{
                position: isVertical ? 'absolute' : 'relative',
                left: isVertical ? 14 : undefined,
                top: isVertical ? '50%' : undefined,
                transform: isVertical ? 'translateY(-50%)' : undefined,
                width: isHot ? 36 : 28,
                height: isHot ? 36 : 28,
                borderRadius: '50%',
                backgroundColor: isHot ? palette.accent : palette.cardBg,
                border: `4px solid ${palette.accent}`,
                marginBottom: isVertical ? 0 : 18,
                boxShadow: isHot ? `0 0 0 8px ${palette.accentSoft}` : undefined,
              }}
            />

            <div
              style={{
                width: '100%',
                backgroundColor: palette.cardBg,
                border: `2.5px solid ${isHot ? palette.accent : palette.cardBorder}`,
                borderRadius: 20,
                padding: isVertical ? '32px 36px' : '22px 22px',
                boxShadow: '0 12px 26px rgba(24,14,8,0.12)',
              }}
            >
              <div
                style={{
                  display: 'inline-block',
                  padding: '4px 12px',
                  borderRadius: 999,
                  backgroundColor: palette.accentSoft,
                  color: palette.accent,
                  fontSize: isVertical ? 28 : 16,
                  fontWeight: 800,
                  marginBottom: 8,
                }}
              >
                {m.marker}
              </div>
              <div
                style={{
                  fontSize: isVertical ? 50 : 26,
                  fontWeight: 800,
                  lineHeight: 1.2,
                  color: palette.text,
                  marginBottom: m.detail ? 6 : 0,
                }}
              >
                {m.title}
              </div>
              {m.detail && (
                <div
                  style={{
                    fontSize: isVertical ? 36 : 20,
                    fontWeight: 600,
                    lineHeight: 1.3,
                    color: palette.muted,
                  }}
                >
                  {m.detail}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
