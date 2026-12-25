import React from 'react';
import { resolveMediaSrc } from '../../media';
import { FONT_STACK } from '../../theme';
import { CupSteam } from './HostIllustration';
import { useImageGate } from './useImageGate';

const BACKDROP = 'saung/latar.jpg';
const INK = '#2B1D12';

/** Pusat cahaya tiga lampu gantung pada ilustrasi latar 1920x1080. */
const LANTERNS = [
  [823, 210],
  [947, 228],
  [1067, 116],
] as const;

export const SaungDefs: React.FC<{ idPrefix: string }> = ({ idPrefix }) => (
  <defs>
    <radialGradient id={`${idPrefix}-glow`}>
      <stop offset="0" stopColor="#FFE3A0" stopOpacity={0.85} />
      <stop offset="0.4" stopColor="#FFC766" stopOpacity={0.3} />
      <stop offset="1" stopColor="#FFB347" stopOpacity={0} />
    </radialGradient>
    <radialGradient id={`${idPrefix}-shadow`}>
      <stop offset="0" stopColor="#1E0F06" stopOpacity={0.55} />
      <stop offset="0.6" stopColor="#1E0F06" stopOpacity={0.28} />
      <stop offset="1" stopColor="#1E0F06" stopOpacity={0} />
    </radialGradient>
    <linearGradient id={`${idPrefix}-board`} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor="#7A4A28" />
      <stop offset="1" stopColor="#55301A" />
    </linearGradient>
    <linearGradient id={`${idPrefix}-mic`} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor="#5B5450" />
      <stop offset="0.45" stopColor="#35302D" />
      <stop offset="1" stopColor="#1D1917" />
    </linearGradient>
    <radialGradient id={`${idPrefix}-vignette`} cx="50%" cy="46%" r="72%">
      <stop offset="0.62" stopColor="#140A04" stopOpacity={0} />
      <stop offset="1" stopColor="#140A04" stopOpacity={0.42} />
    </radialGradient>
  </defs>
);

/** Ilustrasi saung + cahaya lampu, papan nama, dan bayangan duduk kedua karakter. */
export const SaungBackdrop: React.FC<{ tSec: number; idPrefix: string }> = ({ tSec, idPrefix }) => {
  const onLoad = useImageGate(1, 'latar saung');
  const sway = Math.sin(tSec * 0.9) * 0.5;
  return (
    <g>
      <image
        href={resolveMediaSrc(BACKDROP)}
        width={1920}
        height={1080}
        preserveAspectRatio="none"
        onLoad={() => onLoad(BACKDROP)}
        onError={() => {
          throw new Error(`Latar saung tidak ditemukan: ${BACKDROP}`);
        }}
      />

      {/* Papan nama digantung di bawah atap ijuk */}
      <g transform={`rotate(${sway.toFixed(3)} 960 300)`}>
        <path d="M 850 330 L 850 398 M 1070 330 L 1070 398" stroke="#3A2415" strokeWidth={4} />
        <rect x={812} y={396} width={296} height={62} rx={9} fill={`url(#${idPrefix}-board)`} stroke={INK} strokeWidth={3} />
        <path d="M 826 413 Q 950 406 1094 415 M 826 443 Q 980 450 1094 441" fill="none" stroke="#3F2212" strokeWidth={1.6} opacity={0.6} />
        <text
          x={960}
          y={437}
          textAnchor="middle"
          fontFamily={FONT_STACK}
          fontSize={27}
          fontWeight={800}
          letterSpacing={2}
          fill="#FBE9C8"
        >
          POVCAST MOTION
        </text>
      </g>

      {LANTERNS.map(([x, y], i) => {
        const flicker = 0.62 + 0.1 * Math.sin(tSec * 1.7 + i * 2.1) + 0.05 * Math.sin(tSec * 5.3 + i);
        return <circle key={x} cx={x} cy={y} r={150} fill={`url(#${idPrefix}-glow)`} opacity={flicker} />;
      })}

      <ellipse cx={470} cy={800} rx={300} ry={210} fill={`url(#${idPrefix}-shadow)`} />
      <ellipse cx={1450} cy={800} rx={300} ry={210} fill={`url(#${idPrefix}-shadow)`} />
    </g>
  );
};

const CUP_COLORS = {
  abah: { body: '#A9805F', shade: '#7E593E', light: '#CDA684', tea: '#6B2F14' },
  cucu: { body: '#E2DAC8', shade: '#B9AE98', light: '#F8F3E7', tea: '#4A2A18' },
} as const;

/** Cangkir keramik di meja; bentuk & warnanya sama dengan cangkir pada pose pegang/seruput. */
const TableCup: React.FC<{ who: 'abah' | 'cucu'; x: number; y: number; tSec: number }> = ({ who, x, y, tSec }) => {
  const c = CUP_COLORS[who];
  const side = who === 'abah' ? -1 : 1;
  return (
    <g transform={`translate(${x}, ${y})`}>
      <ellipse cx={6} cy={2} rx={40} ry={8} fill="#1E0F06" opacity={0.35} />
      <g transform={`scale(${side}, 1)`}>
        <path d="M 28 -38 C 50 -42, 50 -12, 22 -14" fill="none" stroke={INK} strokeWidth={10} strokeLinecap="round" />
        <path d="M 28 -38 C 50 -42, 50 -12, 22 -14" fill="none" stroke={c.body} strokeWidth={5.4} strokeLinecap="round" />
      </g>
      <path d="M -33 -46 C -32 -18, -22 -4, -15 -2 L 15 -2 C 22 -4, 32 -18, 33 -46 Z" fill={c.body} stroke={INK} strokeWidth={2.4} strokeLinejoin="round" />
      <path d="M 14 -44 C 14 -20, 8 -8, 2 -3 L 14 -3 C 21 -5, 31 -18, 32 -45 Z" fill={c.shade} opacity={0.75} />
      <path d="M -25 -36 C -23 -22, -18 -13, -14 -9" fill="none" stroke={c.light} strokeWidth={3.4} strokeLinecap="round" />
      <ellipse cx={0} cy={-46} rx={33} ry={7.4} fill={c.light} stroke={INK} strokeWidth={2.2} />
      <ellipse cx={0} cy={-45} rx={27} ry={5} fill={c.tea} />
      <g transform="translate(0, -48) scale(0.8)">
        <CupSteam tSec={tSec} />
      </g>
    </g>
  );
};

export const SaungTableCups: React.FC<{ tSec: number; abah: boolean; cucu: boolean }> = ({ tSec, abah, cucu }) => (
  <g>
    {abah && <TableCup who="abah" x={818} y={856} tSec={tSec} />}
    {cucu && <TableCup who="cucu" x={1096} y={856} tSec={tSec} />}
  </g>
);

/** Mikrofon podcast dengan tiang lantai di sisi luar tiap kursi. */
const Mic: React.FC<{ idPrefix: string }> = ({ idPrefix }) => (
  <g strokeLinecap="round" strokeLinejoin="round">
    <path d="M 196 1100 L 208 664 L 384 594" fill="none" stroke="#120D0A" strokeWidth={13} />
    <path d="M 196 1100 L 208 664 L 384 594" fill="none" stroke="#3B3430" strokeWidth={8} />
    <path d="M 205 660 L 380 590" fill="none" stroke="#7A6E66" strokeWidth={2} />
    <circle cx={208} cy={664} r={12} fill="#4A423D" stroke="#120D0A" strokeWidth={2.6} />
    <circle cx={205} cy={661} r={4} fill="#8C8078" />
    <g transform="translate(400, 588) rotate(-22)">
      <rect x={-36} y={-17} width={46} height={34} rx={10} fill={`url(#${idPrefix}-mic)`} stroke="#120D0A" strokeWidth={2.6} />
      <rect x={4} y={-19} width={34} height={38} rx={15} fill="#6A625C" stroke="#120D0A" strokeWidth={2.6} />
      <path d="M 12 -17 V 17 M 20 -18 V 18 M 28 -17 V 17 M 6 -8 H 36 M 5 1 H 37 M 6 10 H 36" stroke="#2A2421" strokeWidth={1.3} opacity={0.8} />
      <path d="M 10 -13 Q 20 -17 30 -12" fill="none" stroke="#B9AFA6" strokeWidth={2} />
      <rect x={0} y={-18} width={5} height={36} rx={2} fill="#C99B52" stroke="#120D0A" strokeWidth={1.4} />
      <path d="M -28 -11 H -6" stroke="#8C8078" strokeWidth={2.2} />
    </g>
  </g>
);

export const SaungMics: React.FC<{ idPrefix: string }> = ({ idPrefix }) => (
  <g>
    <Mic idPrefix={idPrefix} />
    <g transform="translate(1920, 0) scale(-1, 1)">
      <Mic idPrefix={idPrefix} />
    </g>
  </g>
);

/** Debu halus melayang di cahaya sore; deterministik per frame. */
export const SaungAir: React.FC<{ tSec: number }> = ({ tSec }) => (
  <g>
    {Array.from({ length: 16 }, (_, i) => {
      const seed = (i * 0.618034) % 1;
      const life = (tSec * (0.025 + seed * 0.02) + seed) % 1;
      const x = 260 + ((i * 397) % 1400) + Math.sin(tSec * 0.4 + i) * 26;
      return (
        <circle
          key={i}
          cx={x}
          cy={900 - life * 620}
          r={1.6 + seed * 1.8}
          fill="#FFF0C4"
          opacity={Math.sin(life * Math.PI) * 0.5}
        />
      );
    })}
  </g>
);

export const SaungVignette: React.FC<{ idPrefix: string }> = ({ idPrefix }) => (
  <rect width={1920} height={1080} fill={`url(#${idPrefix}-vignette)`} />
);
