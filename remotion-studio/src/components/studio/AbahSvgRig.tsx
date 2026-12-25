import React from 'react';
import { HostIllustration, type HostIllustrationProps } from './HostIllustration';

export interface CharacterSvgRigProps extends Omit<HostIllustrationProps, 'who'> {
  includeChair?: boolean;
  idPrefix?: string;
}

export const AbahChairLeftSvg: React.FC<{ idPrefix?: string }> = ({ idPrefix = 'saung' }) => (
  <g>
    <path
      d="M 345 760 L 332 580 C 328 505, 530 495, 550 572 L 568 760 Z"
      fill={`url(#${idPrefix}-rattanPattern)`}
      stroke="#2B1D12"
      strokeWidth={3}
    />
    <path
      d="M 345 765 L 326 580 C 322 490, 540 480, 560 572 L 578 765"
      fill="none"
      stroke="#C58B47"
      strokeWidth={14}
      strokeLinecap="round"
    />
    <path
      d="M 345 765 L 326 580 C 322 490, 540 480, 560 572 L 578 765"
      fill="none"
      stroke="#2B1D12"
      strokeWidth={3}
      strokeLinecap="round"
    />
  </g>
);

/** AbahSvgRig: kursi rotan vektor + karakter ilustrasi berlapis. */
export const AbahSvgRig: React.FC<CharacterSvgRigProps> = ({
  includeChair = true,
  idPrefix = 'saung',
  ...host
}) => (
  <g>
    {includeChair && <AbahChairLeftSvg idPrefix={idPrefix} />}
    <HostIllustration who="abah" {...host} />
  </g>
);
