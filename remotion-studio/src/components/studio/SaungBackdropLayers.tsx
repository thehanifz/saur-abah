import React from 'react';

export const SaungSvgDefs: React.FC<{ idPrefix?: string }> = ({ idPrefix = 'saung' }) => (
  <defs>
    <linearGradient id={`${idPrefix}-sunsetSkyGrad`} x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#6F93C4" />
      <stop offset="30%" stopColor="#B7A4C4" />
      <stop offset="58%" stopColor="#F2A980" />
      <stop offset="82%" stopColor="#FFCB7E" />
      <stop offset="100%" stopColor="#FFE8A8" />
    </linearGradient>

    <radialGradient id={`${idPrefix}-sunGlowGrad`} cx="50%" cy="62%" r="36%">
      <stop offset="0%" stopColor="#FFE9B0" stopOpacity="0.95" />
      <stop offset="45%" stopColor="#FCD37A" stopOpacity="0.45" />
      <stop offset="100%" stopColor="#F4B860" stopOpacity="0" />
    </radialGradient>

    <linearGradient id={`${idPrefix}-riceFieldGrad`} x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#A9D45A" />
      <stop offset="55%" stopColor="#7DB544" />
      <stop offset="100%" stopColor="#5A9230" />
    </linearGradient>

    <pattern id={`${idPrefix}-bilikWeave`} width="44" height="44" patternUnits="userSpaceOnUse">
      <rect width="44" height="44" fill="#E6C48E" />
      <rect x="2" y="2" width="18" height="8" rx="2" fill="#F0D4A4" opacity="0.6" />
      <rect x="24" y="13" width="18" height="8" rx="2" fill="#CFA064" opacity="0.5" />
      <rect x="2" y="24" width="18" height="8" rx="2" fill="#CFA064" opacity="0.5" />
      <rect x="24" y="35" width="18" height="8" rx="2" fill="#F0D4A4" opacity="0.6" />
      <path d="M0 11 H44 M0 33 H44 M11 0 V44 M33 0 V44" stroke="#A97A44" strokeWidth="1.1" opacity="0.38" />
    </pattern>

    <pattern id={`${idPrefix}-rattanPattern`} width="16" height="16" patternUnits="userSpaceOnUse">
      <rect width="16" height="16" fill="#D59A58" />
      <path d="M0 4 H16 M0 12 H16 M4 0 V16 M12 0 V16" stroke="#8C5826" strokeWidth="1.5" />
    </pattern>

    <linearGradient id={`${idPrefix}-tableWoodGrad`} x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#B27A45" />
      <stop offset="40%" stopColor="#965F32" />
      <stop offset="100%" stopColor="#7A4A26" />
    </linearGradient>

    <linearGradient id={`${idPrefix}-saungFloorGrad`} x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#A87444" />
      <stop offset="100%" stopColor="#8A5B33" />
    </linearGradient>

    <linearGradient id={`${idPrefix}-bambooVGrad`} x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stopColor="#9A6B32" />
      <stop offset="35%" stopColor="#D4A359" />
      <stop offset="75%" stopColor="#BA8740" />
      <stop offset="100%" stopColor="#7D5322" />
    </linearGradient>

    <radialGradient id={`${idPrefix}-vignette`} gradientUnits="userSpaceOnUse" cx="960" cy="520" r="980">
      <stop offset="52%" stopColor="#2B1708" stopOpacity="0" />
      <stop offset="100%" stopColor="#2B1708" stopOpacity="0.40" />
    </radialGradient>

    <linearGradient id={`${idPrefix}-shaftGrad`} x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#FFE3A3" stopOpacity="0.30" />
      <stop offset="100%" stopColor="#FFE3A3" stopOpacity="0" />
    </linearGradient>

    <linearGradient id={`${idPrefix}-bambooHGrad`} x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#D6A65C" />
      <stop offset="55%" stopColor="#B9853E" />
      <stop offset="100%" stopColor="#855824" />
    </linearGradient>
  </defs>
);

export const SaungFarSceneryLayer: React.FC<{
  tSec: number;
  idPrefix?: string;
}> = ({ tSec, idPrefix = 'saung' }) => {
  const cloudX = Math.sin(tSec * 0.22) * 32;
  const palmSway1 = Math.sin(tSec * 0.9) * 1.6;
  const palmSway2 = Math.sin(tSec * 0.8 + 1.4) * 1.9;

  return (
    <g>
      <rect x={-260} y={-140} width={2440} height={1360} fill={`url(#${idPrefix}-sunsetSkyGrad)`} />
      <circle cx={960} cy={340} r={460} fill={`url(#${idPrefix}-sunGlowGrad)`} />
      <circle cx={960} cy={345} r={74} fill="#FFE29A" opacity={0.97} />

      <g transform={`translate(${cloudX.toFixed(2)}, 0)`} opacity={0.54}>
        <path
          d="M510 300 Q545 272 585 288 Q625 268 665 292 Q695 295 695 312 L495 312 Q495 298 510 300 Z"
          fill="#FDE1B2"
        />
        <path
          d="M1190 265 Q1230 238 1275 256 Q1315 236 1355 262 Q1385 266 1385 282 L1175 282 Q1175 268 1190 265 Z"
          fill="#FDE1B2"
        />
        <path
          d="M840 225 Q868 208 900 220 Q928 208 955 225 L828 225 Z"
          fill="#FAD29C"
          opacity={0.72}
        />
      </g>

      <path
        d="M180 560 Q430 395 690 485 Q920 365 1170 465 Q1410 385 1740 560 L1740 650 L180 650 Z"
        fill="#8EA6B4"
        opacity={0.7}
      />
      <path
        d="M220 585 Q520 455 810 535 Q1080 440 1390 520 Q1580 475 1720 585 L1720 670 L220 670 Z"
        fill="#6F9A82"
        opacity={0.9}
      />

      <g fill="#4F7A3C">
        <path d="M260 585 Q340 525 440 560 Q530 515 630 565 Q740 530 850 575 L850 630 L260 630 Z" />
        <path d="M1060 575 Q1180 520 1290 558 Q1410 510 1540 560 Q1620 535 1680 585 L1680 630 L1060 630 Z" />
        <g transform={`rotate(${palmSway1.toFixed(2)} 535 555)`}>
        <path d="M535 555 Q544 475 552 415" stroke="#3A5A2C" strokeWidth={8} fill="none" strokeLinecap="round" />
        <path
          d="M552 415 Q510 402 488 426 M552 415 Q518 385 495 395 M552 415 Q585 385 612 402 M552 415 Q592 406 610 432 M552 415 Q552 378 566 372"
          stroke="#3F6A30"
          strokeWidth={6}
          fill="none"
          strokeLinecap="round"
        />
        </g>
        <g transform={`rotate(${palmSway2.toFixed(2)} 1370 550)`}>
        <path d="M1370 550 Q1362 485 1356 435" stroke="#354629" strokeWidth={7} fill="none" strokeLinecap="round" />
        <path
          d="M1356 435 Q1322 422 1304 442 M1356 435 Q1328 408 1308 416 M1356 435 Q1386 410 1408 425 M1356 435 Q1390 428 1406 448"
          stroke="#3F6A30"
          strokeWidth={5.5}
          fill="none"
          strokeLinecap="round"
        />
        </g>
      </g>

      <path
        d="M220 580 Q650 545 980 595 Q1340 550 1720 585 L1720 840 L220 840 Z"
        fill={`url(#${idPrefix}-riceFieldGrad)`}
      />
      <g fill="none" stroke="#466824" strokeWidth={3.5} opacity={0.85}>
        <path d="M280 615 Q620 585 920 630 Q1260 595 1640 622" />
        <path d="M260 655 Q640 620 960 670 Q1290 630 1660 660" />
        <path d="M250 702 Q660 665 980 718 Q1310 675 1670 708" />
      </g>
      <path
        d="M950 592 Q895 635 945 678 Q995 718 925 765 L975 765 Q1040 718 985 675 Q935 635 975 592 Z"
        fill="#E5B97B"
        opacity={0.65}
      />
    </g>
  );
};

export const SaungStructureLayer: React.FC<{
  tSec: number;
  idPrefix?: string;
}> = ({ tSec, idPrefix = 'saung' }) => {
  const lampDeg = Math.sin(tSec * 1.4) * 1.1;

  return (
    <g>
      {/* 1. Lantai Papan Saung */}
      <polygon
        points="-140,985 385,745 1535,745 2060,985"
        fill={`url(#${idPrefix}-saungFloorGrad)`}
        stroke="#2B1D12"
        strokeWidth={3}
        strokeLinejoin="round"
      />
      <g stroke="#361E0E" strokeWidth={2} opacity={0.65}>
        <line x1={575} y1={745} x2={260} y2={985} />
        <line x1={768} y1={745} x2={620} y2={985} />
        <line x1={960} y1={745} x2={960} y2={985} />
        <line x1={1152} y1={745} x2={1300} y2={985} />
        <line x1={1345} y1={745} x2={1660} y2={985} />
        <line x1={255} y1={805} x2={1665} y2={805} />
        <line x1={120} y1={868} x2={1800} y2={868} />
      </g>

      {/* 2. Pagar Balkon Bambu Belakang */}
      <g>
        <g fill={`url(#${idPrefix}-bambooVGrad)`} stroke="#2B1D12" strokeWidth={2.2}>
          {[430, 502, 574, 646, 718, 790, 862, 934, 1006, 1078, 1150, 1222, 1294, 1366, 1438].map((bx) => (
            <rect key={bx} x={bx} y={658} width={16} height={82} />
          ))}
        </g>
        <rect
          x={385}
          y={644}
          width={1150}
          height={20}
          rx={7}
          fill={`url(#${idPrefix}-bambooHGrad)`}
          stroke="#2B1D12"
          strokeWidth={3}
        />
        <rect x={385} y={732} width={1150} height={18} rx={6} fill="#9E6D31" stroke="#2B1D12" strokeWidth={3} />
      </g>

      {/* 3. Dinding Bilik Kiri */}
      <polygon
        points="-140,-45 385,152 385,745 -140,985"
        fill={`url(#${idPrefix}-bilikWeave)`}
        stroke="#2B1D12"
        strokeWidth={3}
        strokeLinejoin="round"
      />
      <polygon
        points="-140,595 385,568 385,745 -140,985"
        fill="#C99A5E"
        stroke="#2B1D12"
        strokeWidth={2.8}
        strokeLinejoin="round"
      />
      <polygon
        points="-140,582 385,558 385,576 -140,606"
        fill="#E0B46E"
        stroke="#2B1D12"
        strokeWidth={2.8}
        strokeLinejoin="round"
      />
      <polygon
        points="-140,956 385,732 385,750 -140,985"
        fill="#A9733D"
        stroke="#2B1D12"
        strokeWidth={2.8}
        strokeLinejoin="round"
      />

      {/* 4. Dinding Bilik Kanan */}
      <polygon
        points="2060,-45 1535,152 1535,745 2060,985"
        fill={`url(#${idPrefix}-bilikWeave)`}
        stroke="#2B1D12"
        strokeWidth={3}
        strokeLinejoin="round"
      />
      <polygon
        points="2060,595 1535,568 1535,745 2060,985"
        fill="#C99A5E"
        stroke="#2B1D12"
        strokeWidth={2.8}
        strokeLinejoin="round"
      />
      <polygon
        points="2060,582 1535,558 1535,576 2060,606"
        fill="#E0B46E"
        stroke="#2B1D12"
        strokeWidth={2.8}
        strokeLinejoin="round"
      />
      <polygon
        points="2060,956 1535,732 1535,750 2060,985"
        fill="#A9733D"
        stroke="#2B1D12"
        strokeWidth={2.8}
        strokeLinejoin="round"
      />

      {/* 5. Atap Plafon Bambu */}
      <polygon
        points="-140,-45 2060,-45 1535,152 385,152"
        fill="#A66F3A"
        stroke="#2B1D12"
        strokeWidth={3}
        strokeLinejoin="round"
      />
      <g stroke="#2B1D12" strokeWidth={2.4} fill="#CF9A52" strokeLinejoin="round">
        <polygon points="150,-45 186,-45 505,152 482,152" />
        <polygon points="475,-45 508,-45 698,152 678,152" />
        <polygon points="942,-45 978,-45 978,152 942,152" />
        <polygon points="1412,-45 1445,-45 1242,152 1222,152" />
        <polygon points="1734,-45 1770,-45 1438,152 1415,152" />
      </g>
      <polygon points="-140,-58 395,142 385,162 -140,-30" fill="#C48F47" stroke="#2B1D12" strokeWidth={3} />
      <polygon points="2060,-58 1525,142 1535,162 2060,-30" fill="#C48F47" stroke="#2B1D12" strokeWidth={3} />

      {/* 6. 4 Tiang Utama Bambu & Siku */}
      <g stroke="#2B1D12" strokeWidth={3} strokeLinejoin="round">
        <rect x={112} y={-30} width={44} height={1030} fill={`url(#${idPrefix}-bambooVGrad)`} />
        <path d="M110 215 Q134 223 158 215 M110 490 Q134 498 158 490 M110 760 Q134 768 158 760" fill="none" />

        <rect x={368} y={136} width={34} height={618} fill={`url(#${idPrefix}-bambooVGrad)`} />
        <path d="M366 335 Q385 342 404 335 M366 545 Q385 552 404 545" fill="none" strokeWidth={2.5} />

        <rect x={1518} y={136} width={34} height={618} fill={`url(#${idPrefix}-bambooVGrad)`} />
        <path d="M1516 335 Q1535 342 1554 335 M1516 545 Q1535 552 1554 545" fill="none" strokeWidth={2.5} />

        <rect x={1764} y={-30} width={44} height={1030} fill={`url(#${idPrefix}-bambooVGrad)`} />
        <path d="M1762 215 Q1786 223 1810 215 M1762 490 Q1786 498 1810 490 M1762 760 Q1786 768 1810 760" fill="none" />

        <rect x={112} y={134} width={1696} height={32} rx={10} fill={`url(#${idPrefix}-bambooHGrad)`} />
        <polygon points="402,250 486,166 514,166 402,278" fill="#B5803D" />
        <polygon points="1518,250 1434,166 1406,166 1518,278" fill="#B5803D" />
      </g>

      {/* Ikatan Tali Ijuk Hitam */}
      <g fill="#2B1D12">
        <rect x={364} y={134} width={42} height={32} rx={5} />
        <rect x={1514} y={134} width={42} height={32} rx={5} />
        <rect x={365} y={642} width={40} height={22} rx={4} />
        <rect x={1515} y={642} width={40} height={22} rx={4} />
        <rect x={365} y={730} width={40} height={22} rx={4} />
        <rect x={1515} y={730} width={40} height={22} rx={4} />
        <path d="M366 144 H404 M366 156 H404 M1516 144 H1554 M1516 156 H1554" stroke="#5C4430" strokeWidth={1.8} />
      </g>

      {/* Dekorasi Dinding Kiri: Caping & Rak Tanaman */}
      <g>
        <ellipse cx={56} cy={340} rx={54} ry={114} transform="rotate(-6 56 340)" fill="#D6A25E" stroke="#2B1D12" strokeWidth={3} />
        <ellipse cx={56} cy={340} rx={39} ry={84} transform="rotate(-6 56 340)" fill="none" stroke="#8C5B27" strokeWidth={1.8} strokeDasharray="6 5" />
        <polygon points="72,334 98,340 72,348" fill="#6E441D" stroke="#2B1D12" strokeWidth={2.2} />
      </g>
      <g>
        <polygon points="215,442 330,436 330,450 215,458" fill="#9E6D31" stroke="#2B1D12" strokeWidth={2.5} />
        <polygon points="232,457 244,456 234,492 224,492" fill="#7D5322" stroke="#2B1D12" strokeWidth={2} />
        <polygon points="306,451 316,450 308,485 298,485" fill="#7D5322" stroke="#2B1D12" strokeWidth={2} />
        <polygon points="248,396 298,394 291,438 255,439" fill="#B85D3B" stroke="#2B1D12" strokeWidth={2.4} />
        <path d="M273 395 Q244 365 236 378 Q250 394 273 395 Z" fill="#4E7A38" stroke="#2B1D12" strokeWidth={2} />
        <path d="M273 395 Q264 350 276 346 Q286 365 273 395 Z" fill="#639647" stroke="#2B1D12" strokeWidth={2} />
        <path d="M273 395 Q304 362 312 376 Q296 392 273 395 Z" fill="#4E7A38" stroke="#2B1D12" strokeWidth={2} />
      </g>

      {/* Dekorasi Dinding Kanan: Tampah & Plakat Ukiran */}
      <g>
        <ellipse cx={1632} cy={360} rx={52} ry={104} transform="rotate(5 1632 360)" fill="#C9934E" stroke="#2B1D12" strokeWidth={3} />
        <ellipse cx={1632} cy={360} rx={41} ry={86} transform="rotate(5 1632 360)" fill="#DFB070" stroke="#7A4F21" strokeWidth={1.8} />
      </g>
      <g>
        <polygon points="1825,250 1935,232 1935,342 1825,355" fill="#7D4E29" stroke="#2B1D12" strokeWidth={2.8} />
        <polygon points="1838,264 1922,250 1922,328 1838,339" fill="none" stroke="#C89355" strokeWidth={1.8} />
        <polygon points="1825,382 1935,372 1935,480 1825,486" fill="#7D4E29" stroke="#2B1D12" strokeWidth={2.8} />
        <polygon points="1838,395 1922,387 1922,466 1838,471" fill="none" stroke="#C89355" strokeWidth={1.8} />
      </g>

      {/* Lentera Dinding */}
      <g>
        <rect x={408} y={330} width={26} height={44} rx={8} fill="#FFE699" stroke="#2B1D12" strokeWidth={2.4} />
        <circle cx={421} cy={352} r={24} fill="#FFD166" opacity={0.26} />
        <rect x={1486} y={330} width={26} height={44} rx={8} fill="#FFE699" stroke="#2B1D12" strokeWidth={2.4} />
        <circle cx={1499} cy={352} r={24} fill="#FFD166" opacity={0.26} />
      </g>

      {/* Lampu Gantung Rotan */}
      <g transform={`rotate(${lampDeg.toFixed(2)} 960 140)`}>
        <line x1={960} y1={140} x2={960} y2={215} stroke="#2B1D12" strokeWidth={3.5} />
        <circle cx={960} cy={285} r={95} fill="#FFD573" opacity={0.2} />
        <path d="M875 278 C885 215, 1035 215, 1045 278 Z" fill="#D49546" stroke="#2B1D12" strokeWidth={3} />
        <ellipse cx={960} cy={278} rx={85} ry={14} fill="#9E6627" stroke="#2B1D12" strokeWidth={2.5} />
        <circle cx={960} cy={278} r={16} fill="#FFF7D6" stroke="#2B1D12" strokeWidth={2} />
      </g>

      {/* Papan Kayu Gantung */}
      <g>
        <line x1={795} y1={162} x2={795} y2={332} stroke="#2B1D12" strokeWidth={3.2} />
        <line x1={1125} y1={162} x2={1125} y2={332} stroke="#2B1D12" strokeWidth={3.2} />
        <rect x={752} y={325} width={416} height={84} rx={12} fill="#3B2618" stroke="#2B1D12" strokeWidth={3.2} />
        <rect x={764} y={335} width={392} height={64} rx={8} fill="none" stroke="#C59158" strokeWidth={1.8} />
        <text
          x={960}
          y={376}
          textAnchor="middle"
          fill="#FAF4EA"
          fontSize={32}
          fontWeight={800}
          letterSpacing={2}
          fontFamily="sans-serif"
        >
          POVCAST MOTION
        </text>
      </g>
    </g>
  );
};

export const SaungForegroundLayer: React.FC<{
  tSec: number;
  abahMugOpacity?: number;
  cucuMugOpacity?: number;
  idPrefix?: string;
}> = ({ tSec, abahMugOpacity = 1, cucuMugOpacity = 1, idPrefix = 'saung' }) => {
  const steamPhase1 = (tSec * 0.7) % 1;
  const steamPhase2 = (tSec * 0.7 + 0.5) % 1;
  const steamOp1 = Math.sin(steamPhase1 * Math.PI) * 0.7;
  const steamOp2 = Math.sin(steamPhase2 * Math.PI) * 0.55;

  return (
    <g>
      <polygon
        points="160,805 1760,805 1860,915 60,915"
        fill={`url(#${idPrefix}-tableWoodGrad)`}
        stroke="#2B1D12"
        strokeWidth={3}
        strokeLinejoin="round"
      />
      <g stroke="#2B1D12" strokeWidth={1.8} opacity={0.55}>
        <line x1={125} y1={840} x2={1795} y2={840} />
        <line x1={95} y1={876} x2={1825} y2={876} />
        <line x1={640} y1={805} x2={610} y2={915} />
        <line x1={1280} y1={805} x2={1310} y2={915} />
      </g>
      <rect x={60} y={915} width={1800} height={44} rx={6} fill="#6E4223" stroke="#2B1D12" strokeWidth={3} />
      <rect x={130} y={959} width={1660} height={160} fill="#4A2C16" stroke="#2B1D12" strokeWidth={3} />

      {/* BOOM ARM MICROPHONE KIRI */}
      <g>
        <rect x={242} y={818} width={38} height={24} rx={5} fill="#262626" stroke="#111111" strokeWidth={2.8} />
        <line x1={261} y1={818} x2={212} y2={660} stroke="#1F1F1F" strokeWidth={11} strokeLinecap="round" />
        <line x1={269} y1={818} x2={220} y2={660} stroke="#454545" strokeWidth={4} strokeLinecap="round" />
        <circle cx={216} cy={660} r={11} fill="#333333" stroke="#111111" strokeWidth={2.8} />
        <line x1={216} y1={660} x2={386} y2={594} stroke="#1F1F1F" strokeWidth={10} strokeLinecap="round" />
        <g transform="translate(402, 588) rotate(-22)">
          <rect x={-34} y={-17} width={68} height={34} rx={14} fill="#2B2B2B" stroke="#111111" strokeWidth={2.8} />
          <rect x={8} y={-16} width={26} height={32} rx={10} fill="#525252" stroke="#111111" strokeWidth={2.2} />
          <line x1={15} y1={-14} x2={15} y2={14} stroke="#1F1F1F" strokeWidth={1.8} />
          <line x1={23} y1={-14} x2={23} y2={14} stroke="#1F1F1F" strokeWidth={1.8} />
        </g>
      </g>

      {/* BOOM ARM MICROPHONE KANAN */}
      <g>
        <rect x={1640} y={818} width={38} height={24} rx={5} fill="#262626" stroke="#111111" strokeWidth={2.8} />
        <line x1={1659} y1={818} x2={1708} y2={660} stroke="#1F1F1F" strokeWidth={11} strokeLinecap="round" />
        <line x1={1651} y1={818} x2={1700} y2={660} stroke="#454545" strokeWidth={4} strokeLinecap="round" />
        <circle cx={1704} cy={660} r={11} fill="#333333" stroke="#111111" strokeWidth={2.8} />
        <line x1={1704} y1={660} x2={1534} y2={594} stroke="#1F1F1F" strokeWidth={10} strokeLinecap="round" />
        <g transform="translate(1518, 588) rotate(22)">
          <rect x={-34} y={-17} width={68} height={34} rx={14} fill="#2B2B2B" stroke="#111111" strokeWidth={2.8} />
          <rect x={-34} y={-16} width={26} height={32} rx={10} fill="#525252" stroke="#111111" strokeWidth={2.2} />
          <line x1={-15} y1={-14} x2={-15} y2={14} stroke="#1F1F1F" strokeWidth={1.8} />
          <line x1={-23} y1={-14} x2={-23} y2={14} stroke="#1F1F1F" strokeWidth={1.8} />
        </g>
      </g>

      {/* CANGKIR KRIM ABAH */}
      {abahMugOpacity > 0.01 && (
        <g opacity={abahMugOpacity} transform="translate(650, 815)">
          <ellipse cx={0} cy={48} rx={36} ry={9} fill="#2B1D12" opacity={0.35} />
          <path d="M -28 -8 C -48 -8, -48 28, -28 28" fill="none" stroke="#EFE4D2" strokeWidth={8} strokeLinecap="round" />
          <path d="M -28 -8 C -48 -8, -48 28, -28 28" fill="none" stroke="#2B1D12" strokeWidth={2.8} strokeLinecap="round" />
          <path d="M -28 -18 L 28 -18 L 24 42 C 23 48, -23 48, -24 42 Z" fill="#EFE4D2" stroke="#2B1D12" strokeWidth={2.8} />
          <ellipse cx={0} cy={-18} rx={28} ry={7} fill="#4E2A14" stroke="#2B1D12" strokeWidth={2.2} />
          <path
            d="M -8 -30 Q -16 -46 -6 -62 Q 2 -76 -8 -90"
            fill="none"
            stroke="#FFF9EE"
            strokeWidth={2.4}
            strokeLinecap="round"
            transform={`translate(0, ${(-steamPhase1 * 18).toFixed(1)})`}
            opacity={steamOp1}
          />
          <path
            d="M 10 -28 Q 18 -44 8 -60 Q 0 -74 10 -88"
            fill="none"
            stroke="#FFF9EE"
            strokeWidth={2}
            strokeLinecap="round"
            transform={`translate(0, ${(-steamPhase2 * 18).toFixed(1)})`}
            opacity={steamOp2}
          />
        </g>
      )}

      {/* PIRING ANYAMAN & GORENGAN DAUN PISANG */}
      <g transform="translate(960, 845)">
        <ellipse cx={0} cy={18} rx={92} ry={18} fill="#2B1D12" opacity={0.35} />
        <ellipse cx={0} cy={8} rx={88} ry={22} fill="#C9924A" stroke="#2B1D12" strokeWidth={2.8} />
        <ellipse cx={0} cy={5} rx={74} ry={16} fill="#4E7E36" stroke="#2B1D12" strokeWidth={1.8} />
        <ellipse cx={-26} cy={2} rx={24} ry={11} transform="rotate(-12 -26 2)" fill="#E5A336" stroke="#2B1D12" strokeWidth={2.4} />
        <ellipse cx={24} cy={3} rx={24} ry={11} transform="rotate(14 24 3)" fill="#DF982B" stroke="#2B1D12" strokeWidth={2.4} />
        <ellipse cx={0} cy={-6} rx={26} ry={11} transform="rotate(-4 0 -6)" fill="#F0B347" stroke="#2B1D12" strokeWidth={2.4} />
      </g>

      {/* TEKO TANAH LIAT */}
      <g transform="translate(1215, 795)">
        <ellipse cx={0} cy={64} rx={48} ry={11} fill="#2B1D12" opacity={0.35} />
        <path d="M 32 8 C 58 4, 62 44, 34 46" fill="none" stroke="#8F532E" strokeWidth={8} strokeLinecap="round" />
        <path d="M 32 8 C 58 4, 62 44, 34 46" fill="none" stroke="#2B1D12" strokeWidth={2.8} strokeLinecap="round" />
        <path d="M -34 26 Q -56 14 -60 -4 L -48 -6 Q -44 10 -30 14" fill="#9E5E36" stroke="#2B1D12" strokeWidth={2.8} strokeLinejoin="round" />
        <ellipse cx={0} cy={28} rx={42} ry={34} fill="#9E5E36" stroke="#2B1D12" strokeWidth={3} />
        <ellipse cx={0} cy={-4} rx={24} ry={7} fill="#7D4624" stroke="#2B1D12" strokeWidth={2.5} />
        <circle cx={0} cy={-13} r={7} fill="#9E5E36" stroke="#2B1D12" strokeWidth={2.4} />
      </g>

      {/* CANGKIR TERAKOTA CUCU */}
      {cucuMugOpacity > 0.01 && (
        <g opacity={cucuMugOpacity} transform="translate(1325, 825)">
          <ellipse cx={0} cy={40} rx={42} ry={10} fill="#B57B45" stroke="#2B1D12" strokeWidth={2.4} />
          <path d="M 24 -6 C 42 -6, 42 24, 24 24" fill="none" stroke="#A65A34" strokeWidth={7} strokeLinecap="round" />
          <path d="M 24 -6 C 42 -6, 42 24, 24 24" fill="none" stroke="#2B1D12" strokeWidth={2.6} strokeLinecap="round" />
          <path d="M -24 -14 L 24 -14 L 20 34 C 19 39, -19 39, -20 34 Z" fill="#A65A34" stroke="#2B1D12" strokeWidth={2.8} />
          <ellipse cx={0} cy={-14} rx={24} ry={6} fill="#3D2010" stroke="#2B1D12" strokeWidth={2} />
          <path
            d="M -6 -26 Q -14 -42 -4 -58 Q 4 -72 -6 -86"
            fill="none"
            stroke="#FFF9EE"
            strokeWidth={2.4}
            strokeLinecap="round"
            transform={`translate(0, ${(-steamPhase1 * 18).toFixed(1)})`}
            opacity={steamOp1}
          />
        </g>
      )}
    </g>
  );
};

/** Berkas cahaya jendela: digambar di belakang karakter (bagian dari layer struktur). */
export const SaungLightShafts: React.FC<{ tSec: number; idPrefix?: string }> = ({
  tSec,
  idPrefix = 'saung',
}) => {
  const pulse = 0.8 + Math.sin(tSec * 0.7) * 0.2;
  return (
    <g pointerEvents="none" opacity={0.55 * pulse}>
      <polygon points="560,168 690,168 605,745 405,745" fill={`url(#${idPrefix}-shaftGrad)`} />
      <polygon points="1230,168 1360,168 1515,745 1315,745" fill={`url(#${idPrefix}-shaftGrad)`} />
    </g>
  );
};

/** Vignette lembut agar mata fokus ke karakter. */
export const SaungVignette: React.FC<{ idPrefix?: string }> = ({ idPrefix = 'saung' }) => (
  <rect
    x={-260}
    y={-140}
    width={2440}
    height={1360}
    fill={`url(#${idPrefix}-vignette)`}
    pointerEvents="none"
  />
);
