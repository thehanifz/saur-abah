import React, { useId } from 'react';
import { resolveMediaSrc } from '../../media';
import type { SpeakerId, VisemeCode } from '../../types';
import { mouthForViseme, type HostPose } from './hostPose';
import { CAMERA_NECK_HOLE, HOST_PLACEMENT, HOST_SPRITES } from './hostSprites';
import { useImageGate } from './useImageGate';

export interface HostIllustrationProps {
  who: SpeakerId;
  frame: number;
  fps: number;
  viseme: VisemeCode;
  pose: HostPose;
}

const CONFIG = {
  abah: { neck: [655, 305], cup: [741, 372], blinkOffset: 1.2, phase: 0, lean: 1 },
  cucu: { neck: [690, 300], cup: [580, 284], blinkOffset: 0.4, phase: 1, lean: -1 },
} as const;

const BLINK_PERIOD_SEC = 3.7;
const BLINK_SEC = 0.15;

/** Uap tipis di atas cangkir; (0,0) = bibir cangkir. */
export const CupSteam: React.FC<{ tSec: number }> = ({ tSec }) => (
  <g fill="none" stroke="#FFF9EE" strokeWidth={2.6} strokeLinecap="round">
    {[0, 1].map((i) => {
      const phase = (tSec * 0.45 + i * 0.5) % 1;
      const x = i === 0 ? -9 : 9;
      const sway = Math.sin(tSec * 2 + i * 2) * 5;
      const y = -8 - phase * 20;
      return (
        <path
          key={i}
          d={`M ${x} ${y} q ${-7 + sway} -15 0 -30 t ${sway * 0.6} -28`}
          opacity={Math.sin(phase * Math.PI) * 0.6}
        />
      );
    })}
  </g>
);

/**
 * Karakter ilustrasi berlapis: badan utuh per pose + kepala + mulut (4 bukaan) + kedipan.
 * Semua potongan tetap terpasang (yang tidak aktif disembunyikan) dan render ditahan sampai
 * seluruhnya termuat, sehingga pergantian pose tidak pernah berkedip kosong.
 */
export const HostIllustration: React.FC<HostIllustrationProps> = ({
  who,
  frame,
  fps,
  viseme,
  pose,
}) => {
  const sprites = HOST_SPRITES[who];
  useImageGate(
    Object.keys(sprites).map((name) => resolveMediaSrc(`characters/${who}/${name}.png`)),
    `karakter ${who}`
  );

  const cfg = CONFIG[who];
  const place = HOST_PLACEMENT[who];
  const tSec = frame / Math.max(1, fps);
  const sipping = pose.body === 'seruput';
  const laughing = pose.head === 'tawa';
  const facingCamera = pose.head === 'kamera';
  const neckMaskId = `leher-${useId().replace(/:/g, '')}`;

  const breath = 1 + 0.004 * Math.sin(tSec * 1.9 + cfg.phase);
  const nod = 0.8 * Math.sin(tSec * 2.4 + cfg.phase) + 0.4 * Math.sin(tSec * 1.1);
  const lean = sipping ? 0.7 * cfg.lean : 0;
  const blinking =
    !sipping &&
    !laughing &&
    pose.head !== 'kaget' &&
    (pose.eyesClosed || (tSec + cfg.blinkOffset) % BLINK_PERIOD_SEC < BLINK_SEC);

  const mouthSet = facingCamera
    ? 'mulut_kamera_'
    : pose.head === 'keluh' || pose.head === 'kaget'
      ? 'mulut_keluh_'
      : 'mulut_';
  const blinkLayer = facingCamera ? 'kedip_kamera' : 'kedip';
  const activeBody = sipping ? 'seruput' : `badan_${pose.body}`;
  const activeHead = sipping ? '' : `kepala_${pose.head}`;
  const activeMouth = sipping || laughing ? '' : `${mouthSet}${mouthForViseme(viseme)}`;

  const layer = (match: (name: string) => boolean, active: string) =>
    Object.keys(sprites)
      .filter(match)
      .map((name) => {
        const [x, y, width, height] = sprites[name];
        return (
          <image
            key={name}
            href={resolveMediaSrc(`characters/${who}/${name}.png`)}
            x={x}
            y={y}
            width={width}
            height={height}
            opacity={name === active ? 1 : 0}
            onError={() => {
              throw new Error(`Gambar karakter tidak ditemukan: characters/${who}/${name}.png`);
            }}
          />
        );
      });

  return (
    <g transform={`translate(${place.x}, ${place.y}) scale(${place.scale})`}>
      <g
        transform={`translate(0, 756) scale(1, ${breath.toFixed(5)}) translate(0, -756) rotate(${lean.toFixed(3)} 680 640)`}
      >
        {facingCamera && (
          <mask id={neckMaskId} maskUnits="userSpaceOnUse" x={0} y={0} width={1344} height={756}>
            <rect width={1344} height={756} fill="#fff" />
            <polygon
              points={CAMERA_NECK_HOLE[who]}
              fill="#000"
              style={{ filter: 'blur(1.5px)' }}
            />
          </mask>
        )}
        <g mask={facingCamera ? `url(#${neckMaskId})` : undefined}>
          {layer((n) => n.startsWith('badan_') || n === 'seruput', activeBody)}
        </g>
        {layer((n) => n === 'leher_kamera', facingCamera ? 'leher_kamera' : '')}
        <g transform={`rotate(${nod.toFixed(3)} ${cfg.neck[0]} ${cfg.neck[1]})`}>
          {layer((n) => n.startsWith('kepala_'), activeHead)}
          {layer((n) => n.startsWith('mulut_'), activeMouth)}
          {layer((n) => n.startsWith('kedip'), blinking ? blinkLayer : '')}
        </g>
        {pose.body === 'pegang' && (
          <g transform={`translate(${cfg.cup[0]}, ${cfg.cup[1]})`}>
            <CupSteam tSec={tSec} />
          </g>
        )}
      </g>
    </g>
  );
};
