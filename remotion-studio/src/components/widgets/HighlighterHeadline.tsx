import React from 'react';
import { Easing, interpolate } from 'remotion';
import type { ThemePalette } from '../../theme';

interface HighlighterHeadlineProps {
  kicker?: string;
  headline: string;
  highlightWord?: string;
  currentSec: number;
  highlightAtSec: number;
  palette: ThemePalette;
  isVertical: boolean;
  style?: React.CSSProperties;
}

/**
 * Editorial kicker + headline with an animated angled SVG highlighter swipe behind the target word.
 */
export const HighlighterHeadline: React.FC<HighlighterHeadlineProps> = ({
  kicker,
  headline,
  highlightWord,
  currentSec,
  highlightAtSec,
  palette,
  isVertical,
  style,
}) => {
  const swipeProg = highlightWord
    ? interpolate(currentSec - highlightAtSec, [0, 0.42], [0, 1], {
        easing: Easing.out(Easing.cubic),
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      })
    : 0;

  const renderHighlightedText = () => {
    const target = (highlightWord || '').trim();
    if (!target) return headline;
    const idx = headline.toLowerCase().indexOf(target.toLowerCase());
    if (idx === -1) return headline;

    const before = headline.slice(0, idx);
    const match = headline.slice(idx, idx + target.length);
    const after = headline.slice(idx + target.length);
    const swipeColor = palette.isDark
      ? 'rgba(224, 145, 77, 0.42)'
      : 'rgba(255, 210, 72, 0.68)';

    return (
      <>
        {before}
        <span style={{ position: 'relative', display: 'inline-block', padding: '0 6px' }}>
          <span
            aria-hidden
            style={{
              position: 'absolute',
              left: -2,
              right: -2,
              bottom: 2,
              height: '58%',
              backgroundColor: swipeColor,
              borderRadius: 6,
              transformOrigin: 'left center',
              transform: `scaleX(${swipeProg.toFixed(3)}) skewX(-6deg)`,
              zIndex: 0,
            }}
          />
          <span style={{ position: 'relative', zIndex: 1 }}>{match}</span>
        </span>
        {after}
      </>
    );
  };

  return (
    <div style={style}>
      <div
        style={{
          display: 'inline-block',
          backgroundColor: palette.accent,
          color: palette.isDark ? '#1B1410' : '#FFF8EF',
          padding: '7px 18px',
          borderRadius: 9999,
          fontSize: isVertical ? 28 : 20,
          fontWeight: 800,
          letterSpacing: '0.04em',
          marginBottom: 10,
        }}
      >
        {kicker || 'POVCAST MOTION'}
      </div>
      <h1
        style={{
          margin: 0,
          fontSize: isVertical ? 68 : 56,
          fontWeight: 800,
          lineHeight: 1.12,
          color: palette.text,
        }}
      >
        {renderHighlightedText()}
      </h1>
    </div>
  );
};
