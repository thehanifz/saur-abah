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

      <ellipse cx={440} cy={800} rx={300} ry={210} fill={`url(#${idPrefix}-shadow)`} />
      <ellipse cx={1480} cy={800} rx={300} ry={210} fill={`url(#${idPrefix}-shadow)`} />
    </g>
  );
};

/** Potongan cangkir dari gambar pose `badan_pegang`, jadi warna & teksturnya identik saat diminum. */
const TABLE_CUPS = {
  abah: { src: 'saung/cangkir_abah.png', x: 818, y: 858, width: 97.5, height: 77, mouthX: 56 },
  cucu: { src: 'saung/cangkir_cucu.png', x: 1096, y: 858, width: 95.5, height: 73.5, mouthX: 55 },
} as const;
const TABLE_CUP_SCALE = 0.84;

/** Cangkir di meja; (x, y) = titik tengah alas. Tetap terpasang saat disembunyikan agar tidak berkedip. */
const TableCup: React.FC<{
  who: keyof typeof TABLE_CUPS;
  visible: boolean;
  tSec: number;
  onLoad: (name: string) => void;
}> = ({ who, visible, tSec, onLoad }) => {
  const c = TABLE_CUPS[who];
  return (
    <g
      transform={`translate(${c.x}, ${c.y}) scale(${TABLE_CUP_SCALE})`}
      opacity={visible ? 1 : 0}
    >
      <ellipse cx={8} cy={-3} rx={44} ry={9} fill="#1E0F06" opacity={0.38} />
      <image
        href={resolveMediaSrc(c.src)}
        x={-c.mouthX}
        y={-c.height}
        width={c.width}
        height={c.height}
        onLoad={() => onLoad(c.src)}
        onError={() => {
          throw new Error(`Gambar cangkir tidak ditemukan: ${c.src}`);
        }}
      />
      <g transform={`translate(0, ${-c.height + 6})`}>
        <CupSteam tSec={tSec} />
      </g>
    </g>
  );
};

export const SaungTableCups: React.FC<{ tSec: number; abah: boolean; cucu: boolean }> = ({
  tSec,
  abah,
  cucu,
}) => {
  const onLoad = useImageGate(2, 'cangkir meja');
  return (
    <g>
      <TableCup who="abah" visible={abah} tSec={tSec} onLoad={onLoad} />
      <TableCup who="cucu" visible={cucu} tSec={tSec} onLoad={onLoad} />
    </g>
  );
};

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
