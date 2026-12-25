import type { SpeakerId } from '../../types';

/** Kotak [x, y, lebar, tinggi] tiap potongan di kanvas gambar asli 1344x756 (public/characters/<speaker>/<nama>.png). */
export const HOST_SPRITES: Record<SpeakerId, Record<string, readonly [number, number, number, number]>> = {
  abah: {
    kepala_netral: [536, 61, 222, 255],
    kepala_tawa: [539, 62, 219, 254],
    badan_diam: [430, 243, 529, 513],
    badan_jelas: [423, 243, 536, 513],
    badan_melambai: [340, 243, 619, 513],
    badan_pegang: [427, 243, 532, 513],
    badan_tawa: [412, 243, 547, 513],
    seruput: [438, 64, 521, 692],
    kedip: [646, 173, 104, 46],
    mulut_tutup: [638, 217, 107, 73],
    mulut_kecil: [638, 217, 107, 73],
    mulut_sedang: [638, 217, 107, 73],
    mulut_lebar: [638, 217, 107, 73],
  },
  cucu: {
    kepala_netral: [583, 59, 203, 254],
    kepala_keluh: [583, 58, 203, 255],
    kepala_kaget: [583, 58, 203, 255],
    kepala_tawa: [584, 58, 203, 255],
    badan_diam: [394, 235, 517, 521],
    badan_jelas: [342, 235, 569, 521],
    badan_melambai: [394, 235, 517, 521],
    badan_pegang: [394, 235, 517, 521],
    badan_tawa: [394, 235, 517, 521],
    seruput: [394, 60, 517, 696],
    kedip: [600, 171, 104, 39],
    mulut_tutup: [614, 229, 85, 61],
    mulut_kecil: [615, 229, 84, 61],
    mulut_sedang: [614, 229, 85, 61],
    mulut_lebar: [614, 229, 85, 61],
    mulut_keluh_tutup: [615, 229, 84, 61],
    mulut_keluh_kecil: [615, 229, 84, 61],
    mulut_keluh_sedang: [614, 229, 85, 61],
    mulut_keluh_lebar: [614, 229, 85, 61],
  },
};

/** Penempatan kanvas gambar di ruang saung 1920x1080. */
export const HOST_PLACEMENT: Record<SpeakerId, { x: number; y: number; scale: number }> = {
  abah: { x: -130, y: 306, scale: 0.9 },
  cucu: { x: 832, y: 297, scale: 0.9 },
};
