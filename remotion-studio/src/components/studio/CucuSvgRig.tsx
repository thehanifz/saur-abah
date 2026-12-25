import React from 'react';
import type { CharacterSvgRigProps } from './AbahSvgRig';
import { HostIllustration } from './HostIllustration';

export const CucuChairRightSvg: React.FC<{ idPrefix?: string }> = ({ idPrefix = 'saung' }) => (
  <g>
    <path
      d="M 1575 760 L 1588 580 C 1592 505, 1390 495, 1370 572 L 1352 760 Z"
      fill={`url(#${idPrefix}-rattanPattern)`}
      stroke="#2B1D12"
      strokeWidth={3}
    />
    <path
      d="M 1575 765 L 1594 580 C 1598 490, 1380 480, 1360 572 L 1342 765"
      fill="none"
      stroke="#C58B47"
      strokeWidth={14}
      strokeLinecap="round"
    />
    <path
      d="M 1575 765 L 1594 580 C 1598 490, 1380 480, 1360 572 L 1342 765"
      fill="none"
      stroke="#2B1D12"
      strokeWidth={3}
      strokeLinecap="round"
    />
  </g>
);

/** CucuSvgRig: kursi rotan vektor + karakter ilustrasi berlapis. */
export const CucuSvgRig: React.FC<CharacterSvgRigProps> = ({
  includeChair = true,
  idPrefix = 'saung',
  ...host
}) => (
  <g>
    {includeChair && <CucuChairRightSvg idPrefix={idPrefix} />}
    <HostIllustration who="cucu" {...host} />
  </g>
);
