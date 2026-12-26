import type React from 'react';

export type ResolvedTheme = 'paper_warm' | 'dark_editorial' | 'sage_nostalgia' | 'sunset_sepia';

export interface ThemePalette {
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

export const FONT_STACK = '"Liberation Sans", "DejaVu Sans", sans-serif';

export const DESIGN_COLORS = {
  primary: '#993D22',
  accent: '#E0914D',
  ink: '#261B14',
  paper: '#F4ECDC',
  danger: '#C92A2A',
} as const;

export const SAFE_AREA = {
  marginX: 96, // 5% of 1920px
  marginY: 54, // 5% of 1080px
  verticalBottom: 260,
} as const;

export const DESIGN_RADII = {
  sm: 12,
  md: 16,
  lg: 28,
  full: 9999,
} as const;

export const DESIGN_MOTION = {
  transitionFrames: 9,
  springSnappy: { damping: 16, stiffness: 180 },
  staggerFrames: 4,
} as const;

export const THEME_PALETTES: Record<ResolvedTheme, ThemePalette> = {
  paper_warm: {
    id: 'paper_warm',
    isDark: false,
    bgBase: '#F4ECDC',
    bgGradient: 'radial-gradient(circle at 28% 25%, #FFF9ED 0%, #F1E4CD 55%, #E4D2B4 100%)',
    text: '#261B14',
    muted: '#4D3B2D',
    accent: '#993D22',
    accentSoft: 'rgba(153, 61, 34, 0.14)',
    cardBg: 'rgba(255, 250, 241, 0.94)',
    cardBorder: 'rgba(153, 61, 34, 0.30)',
    gridColor: 'rgba(122, 86, 56, 0.10)',
  },
  sage_nostalgia: {
    id: 'sage_nostalgia',
    isDark: false,
    bgBase: '#E8EEE1',
    bgGradient: 'radial-gradient(circle at 72% 24%, #F6FAEF 0%, #E5ECDC 55%, #D3DEC8 100%)',
    text: '#1F2B24',
    muted: '#3C4D43',
    accent: '#2C594D',
    accentSoft: 'rgba(44, 89, 77, 0.14)',
    cardBg: 'rgba(250, 253, 246, 0.94)',
    cardBorder: 'rgba(44, 89, 77, 0.30)',
    gridColor: 'rgba(44, 89, 77, 0.09)',
  },
  sunset_sepia: {
    id: 'sunset_sepia',
    isDark: false,
    bgBase: '#F4DFCB',
    bgGradient: 'linear-gradient(165deg, #FFF1DF 0%, #F2D5B7 56%, #E4B991 100%)',
    text: '#2B1A12',
    muted: '#593B2C',
    accent: '#8A391E',
    accentSoft: 'rgba(138, 57, 30, 0.15)',
    cardBg: 'rgba(255, 247, 238, 0.93)',
    cardBorder: 'rgba(138, 57, 30, 0.32)',
    gridColor: 'rgba(120, 62, 34, 0.08)',
  },
  dark_editorial: {
    id: 'dark_editorial',
    isDark: true,
    bgBase: '#19221F',
    bgGradient: 'radial-gradient(circle at 35% 35%, #2A3934 0%, #19221F 62%, #111715 100%)',
    text: '#F7EFE2',
    muted: '#CFD8D3',
    accent: '#E0914D',
    accentSoft: 'rgba(224, 145, 77, 0.18)',
    cardBg: 'rgba(31, 42, 38, 0.92)',
    cardBorder: 'rgba(224, 145, 77, 0.36)',
    gridColor: 'rgba(224, 145, 77, 0.08)',
  },
};

export function resolveDesignTheme(beatTheme?: string, sceneTheme?: string): ThemePalette {
  const raw = (beatTheme || sceneTheme || 'paper_warm').toLowerCase();
  if (raw === 'dark' || raw === 'dark_editorial') return THEME_PALETTES.dark_editorial;
  if (raw === 'sage' || raw === 'sage_nostalgia') return THEME_PALETTES.sage_nostalgia;
  if (raw === 'sunset' || raw === 'sunset_sepia') return THEME_PALETTES.sunset_sepia;
  return THEME_PALETTES.paper_warm;
}

export function buildSubtitleBoxStyle(isVertical: boolean): React.CSSProperties {
  return {
    position: 'absolute',
    bottom: isVertical ? SAFE_AREA.verticalBottom : SAFE_AREA.marginY,
    left: '50%',
    transform: 'translateX(-50%)',
    width: 'max-content',
    maxWidth: isVertical ? '88%' : 1080,
    backgroundColor: 'rgba(16, 11, 8, 0.90)',
    border: '1.5px solid rgba(246, 213, 159, 0.36)',
    borderRadius: DESIGN_RADII.md,
    padding: '15px 30px',
    color: '#FAF4EA',
    fontFamily: FONT_STACK,
    fontSize: isVertical ? 50 : 36,
    fontWeight: 600,
    lineHeight: 1.28,
    textAlign: 'center',
    boxShadow: '0 10px 26px rgba(10, 6, 4, 0.36)',
    zIndex: 8,
  };
}
