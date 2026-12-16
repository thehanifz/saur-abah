import React from 'react';
import { interpolate } from 'remotion';
import type { ThemePalette } from '../../theme';
import { snappySpring } from '../motion/motionPrimitives';

interface QuoteHighlightCardProps {
  quote: string;
  attribution?: string;
  highlightWord?: string;
  beatFrame: number;
  fps: number;
  palette: ThemePalette;
  isVertical: boolean;
}

/**
 * Editorial quote / punchline highlight card with large ink quotation SVG.
 */
export const QuoteHighlightCard: React.FC<QuoteHighlightCardProps> = ({
  quote,
  attribution,
  highlightWord,
  beatFrame,
  fps,
  palette,
  isVertical,
}) => {
  const cardSpring = snappySpring(beatFrame, fps, 0);
  const swipeProg = snappySpring(beatFrame, fps, 8);

  const renderQuote = () => {
    const target = (highlightWord || '').trim();
    if (!target) return quote;
    const idx = quote.toLowerCase().indexOf(target.toLowerCase());
    if (idx === -1) return quote;
    return (
      <>
        {quote.slice(0, idx)}
        <span
          style={{
            backgroundColor: palette.accentSoft,
            color: palette.accent,
            padding: '2px 10px',
            borderRadius: 10,
            display: 'inline-block',
            transform: `scale(${interpolate(swipeProg, [0, 1], [0.95, 1]).toFixed(3)})`,
          }}
        >
          {quote.slice(idx, idx + target.length)}
        </span>
        {quote.slice(idx + target.length)}
      </>
    );
  };

  return (
    <div
      style={{
        position: 'absolute',
        top: isVertical ? 320 : 250,
        left: isVertical ? 56 : 140,
        right: isVertical ? 56 : 140,
        bottom: isVertical ? 280 : 180,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: cardSpring,
        transform: `translateY(${interpolate(cardSpring, [0, 1], [20, 0]).toFixed(1)}px)`,
      }}
    >
      <div
        style={{
          position: 'relative',
          width: '100%',
          backgroundColor: palette.cardBg,
          border: `3px solid ${palette.cardBorder}`,
          borderLeft: `14px solid ${palette.accent}`,
          borderRadius: 28,
          padding: isVertical ? '44px 34px' : '54px 64px',
          boxShadow: palette.isDark
            ? '12px 14px 0px rgba(0,0,0,0.45)'
            : '12px 14px 0px rgba(153,61,34,0.16)',
        }}
      >
        <svg
          width="68"
          height="54"
          viewBox="0 0 68 54"
          style={{ position: 'absolute', top: -24, left: 36 }}
        >
          <path
            d="M14 50 C4 50 0 40 0 28 C0 13 10 4 24 0 L28 9 C18 13 14 20 14 26 L26 26 L26 50 Z M52 50 C42 50 38 40 38 28 C38 13 48 4 62 0 L66 9 C56 13 52 20 52 26 L64 26 L64 50 Z"
            fill={palette.accent}
          />
        </svg>

        <div
          style={{
            fontSize: isVertical ? 36 : 44,
            fontWeight: 800,
            lineHeight: 1.28,
            color: palette.text,
          }}
        >
          {renderQuote()}
        </div>

        {attribution && (
          <div
            style={{
              marginTop: 22,
              fontSize: isVertical ? 22 : 26,
              fontWeight: 700,
              color: palette.muted,
            }}
          >
            — {attribution}
          </div>
        )}
      </div>
    </div>
  );
};
