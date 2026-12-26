import React from 'react';
import { interpolate } from 'remotion';
import type { ThemePalette } from '../../theme';
import type { DiagramPoint, FlowNodeItem } from '../../types';
import { snappySpring, STAGGER_STEP_FRAMES } from '../motion/motionPrimitives';

interface CauseEffectFlowProps {
  nodes?: FlowNodeItem[];
  legacyPoints?: DiagramPoint[];
  beatFrame: number;
  beatStartSec: number;
  fps: number;
  palette: ThemePalette;
  isVertical: boolean;
}

const STEP_GLYPHS = ['●', '◆', '▲', '★'];

/**
 * Cause-and-effect / process flow diagram with staggered cards and animated SVG connector arrows.
 */
export const CauseEffectFlow: React.FC<CauseEffectFlowProps> = ({
  nodes,
  legacyPoints,
  beatFrame,
  beatStartSec,
  fps,
  palette,
  isVertical,
}) => {
  const items: FlowNodeItem[] =
    nodes && nodes.length > 0
      ? nodes.slice(0, 4)
      : (legacyPoints ?? []).slice(0, 4).map((p) => ({
          title: p.title,
          subtitle: p.detail,
        }));

  if (items.length === 0) return null;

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
        justifyContent: 'center',
        gap: isVertical ? 14 : 20,
      }}
    >
      {items.map((node, idx) => {
        const delay =
          typeof node.appear_at_sec === 'number'
            ? Math.max(0, Math.round((node.appear_at_sec - beatStartSec) * fps))
            : idx * (STAGGER_STEP_FRAMES + 3);
        const cardProg = snappySpring(beatFrame, fps, delay);
        const arrowProg = snappySpring(beatFrame, fps, delay + 3);

        return (
          <React.Fragment key={idx}>
            <div
              style={{
                flex: 1,
                width: isVertical ? '100%' : undefined,
                minHeight: isVertical ? 120 : 280,
                backgroundColor: palette.cardBg,
                border: `2.5px solid ${palette.cardBorder}`,
                borderTop: `8px solid ${palette.accent}`,
                borderRadius: 22,
                padding: isVertical ? '24px 40px' : '28px 24px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: 10,
                opacity: cardProg,
                transform: `translateY(${interpolate(cardProg, [0, 1], [24, 0]).toFixed(1)}px) scale(${interpolate(cardProg, [0, 1], [0.95, 1]).toFixed(3)})`,
                boxShadow: palette.isDark
                  ? '0 18px 34px rgba(0,0,0,0.4)'
                  : '0 14px 28px rgba(72,44,22,0.12)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span
                  style={{
                    width: isVertical ? 52 : 34,
                    height: isVertical ? 52 : 34,
                    borderRadius: '50%',
                    backgroundColor: palette.accentSoft,
                    border: `2px solid ${palette.accent}`,
                    color: palette.accent,
                    fontSize: isVertical ? 26 : 16,
                    fontWeight: 900,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {node.icon || STEP_GLYPHS[idx % STEP_GLYPHS.length]}
                </span>
                <span
                  style={{
                    fontSize: isVertical ? 28 : 16,
                    fontWeight: 800,
                    letterSpacing: '0.05em',
                    color: palette.accent,
                    textTransform: 'uppercase',
                  }}
                >
                  Langkah {idx + 1}
                </span>
              </div>
              <div
                style={{
                  fontSize: isVertical ? 52 : 30,
                  fontWeight: 800,
                  lineHeight: 1.18,
                  color: palette.text,
                }}
              >
                {node.title}
              </div>
              {node.subtitle && (
                <div
                  style={{
                    fontSize: isVertical ? 36 : 22,
                    fontWeight: 600,
                    lineHeight: 1.32,
                    color: palette.muted,
                  }}
                >
                  {node.subtitle}
                </div>
              )}
            </div>

            {idx < items.length - 1 && (
              <svg
                width={isVertical ? 38 : 48}
                height={isVertical ? 34 : 44}
                viewBox={isVertical ? '0 0 38 34' : '0 0 48 44'}
                style={{ flexShrink: 0, opacity: arrowProg }}
              >
                {isVertical ? (
                  <path
                    d="M19 2 L19 28 M11 21 L19 30 L27 21"
                    fill="none"
                    stroke={palette.accent}
                    strokeWidth="4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray={60}
                    strokeDashoffset={60 * (1 - arrowProg)}
                  />
                ) : (
                  <path
                    d="M4 22 L40 22 M32 13 L42 22 L32 31"
                    fill="none"
                    stroke={palette.accent}
                    strokeWidth="4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray={70}
                    strokeDashoffset={70 * (1 - arrowProg)}
                  />
                )}
              </svg>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
};
