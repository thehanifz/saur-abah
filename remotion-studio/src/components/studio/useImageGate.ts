import { useEffect, useState } from 'react';
import { cancelRender, continueRender, delayRender, getRemotionEnvironment } from 'remotion';

/**
 * Tahan render sampai semua `srcs` termuat dan ter-decode.
 *
 * Sengaja tidak memakai onLoad pada <image> SVG: gambar yang selesai dimuat sebelum React
 * memasang komponennya membuat event itu hilang, dan render menunggu sampai timeout.
 */
export function useImageGate(srcs: readonly string[], label: string): void {
  const [handle] = useState(() => delayRender(`Memuat gambar ${label}`));
  const key = srcs.join('\n');

  useEffect(() => {
    let active = true;
    const load = async (src: string) => {
      const img = new Image();
      img.src = src;
      try {
        await img.decode();
      } catch {
        throw new Error(`Gambar ${label} gagal dimuat: ${src}`);
      }
    };

    Promise.all(key.split('\n').map(load))
      .then(() => continueRender(handle))
      .catch((err: Error) => {
        if (!active) return;
        if (getRemotionEnvironment().isRendering) cancelRender(err);
        else console.error(err);
      });

    return () => {
      active = false;
      continueRender(handle);
    };
  }, [handle, key, label]);
}
