import React from 'react';

const DEC_2026_WEEKS: Array<Array<number | null>> = [
  [null, null, 1, 2, 3, 4, 5],
  [6, 7, 8, 9, 10, 11, 12],
  [13, 14, 15, 16, 17, 18, 19],
  [20, 21, 22, 23, 24, 25, 26],
  [27, 28, 29, 30, 31, null, null],
];
const WEEKDAYS_ID = ['MIN', 'SEN', 'SEL', 'RAB', 'KAM', 'JUM', 'SAB'];

export const CalendarDec2026SVG: React.FC<{
  circleProg?: number;
  highlightDay?: number;
}> = ({ circleProg = 0, highlightDay = 25 }) => {
  let targetRow = 3;
  let targetCol = 5;
  DEC_2026_WEEKS.forEach((wk, ri) => {
    wk.forEach((d, ci) => {
      if (d === highlightDay) {
        targetRow = ri;
        targetCol = ci;
      }
    });
  });

  const cellW = 42;
  const cellH = 34;
  const gridX = 24;
  const gridY = 122;
  const cx = gridX + targetCol * cellW + cellW / 2;
  const cy = gridY + targetRow * cellH + cellH / 2;
  const ringLen = 148;
  const dashOffset = ringLen * (1 - Math.max(0, Math.min(1, circleProg)));

  return (
    <svg viewBox="0 0 340 320" style={{ width: '92%', height: '92%', overflow: 'visible' }}>
      <line x1="170" y1="8" x2="108" y2="34" stroke="#7c563a" strokeWidth="3" />
      <line x1="170" y1="8" x2="232" y2="34" stroke="#7c563a" strokeWidth="3" />
      <circle cx="170" cy="8" r="5" fill="#4f3422" />
      <rect x="20" y="34" width="306" height="276" rx="14" fill="rgba(52,32,18,0.16)" />
      <rect x="14" y="28" width="306" height="276" rx="14" fill="#fff9ed" stroke="#8a5a3c" strokeWidth="3" />
      <rect x="12" y="26" width="310" height="14" rx="6" fill="#6f4329" />
      <rect x="22" y="46" width="290" height="44" rx="8" fill="#b55233" />
      <text x="38" y="75" fill="#fff8ef" fontSize="22" fontWeight="900" fontFamily="sans-serif" letterSpacing="1.5">
        DESEMBER
      </text>
      <text x="296" y="75" textAnchor="end" fill="#ffd9b3" fontSize="20" fontWeight="800" fontFamily="sans-serif">
        2026
      </text>

      {WEEKDAYS_ID.map((dayName, ci) => (
        <text
          key={dayName}
          x={gridX + ci * cellW + cellW / 2}
          y={112}
          textAnchor="middle"
          fontSize="12"
          fontWeight="800"
          fontFamily="sans-serif"
          fill={ci === 0 || ci === 6 ? '#b55233' : '#5e4331'}
        >
          {dayName}
        </text>
      ))}
      <line x1="22" y1="118" x2="312" y2="118" stroke="rgba(138,90,60,0.28)" strokeWidth="1.5" />

      {DEC_2026_WEEKS.map((wk, ri) =>
        wk.map((d, ci) => {
          if (d === null) return null;
          const x = gridX + ci * cellW + cellW / 2;
          const y = gridY + ri * cellH + 22;
          const isTarget = d === highlightDay;
          return (
            <g key={`${ri}-${ci}`}>
              {isTarget && circleProg > 0.05 && (
                <circle cx={x} cy={y - 6} r="16" fill="rgba(201, 42, 42, 0.14)" />
              )}
              <text
                x={x}
                y={y}
                textAnchor="middle"
                fontSize={isTarget && circleProg > 0.1 ? '17' : '15'}
                fontWeight={isTarget ? '900' : '700'}
                fontFamily="sans-serif"
                fill={
                  isTarget && circleProg > 0.1
                    ? '#c92a2a'
                    : ci === 0 || ci === 6
                      ? '#b55233'
                      : '#2b1d14'
                }
              >
                {d}
              </text>
            </g>
          );
        })
      )}

      {circleProg > 0.01 && (
        <g>
          <ellipse
            cx={cx}
            cy={cy - 1}
            rx={21}
            ry={16}
            fill="none"
            stroke="#c92a2a"
            strokeWidth="4.2"
            strokeLinecap="round"
            strokeDasharray={ringLen}
            strokeDashoffset={dashOffset}
            transform={`rotate(-8 ${cx} ${cy - 1})`}
          />
          <g
            transform={`translate(${cx + 22}, ${cy - 18}) rotate(-36)`}
            opacity={Math.min(1, circleProg * 2.2)}
          >
            <rect x="0" y="-6" width="54" height="12" rx="3" fill="#d93829" stroke="#7c1d13" strokeWidth="1.8" />
            <polygon points="0,-6 -12,0 0,6" fill="#f3cfa4" stroke="#7c1d13" strokeWidth="1.5" />
            <polygon points="-7,-2.5 -12,0 -7,2.5" fill="#c92a2a" />
            <rect x="50" y="-6" width="8" height="12" rx="2" fill="#e8b89a" stroke="#7c1d13" strokeWidth="1.5" />
          </g>
        </g>
      )}
    </svg>
  );
};
